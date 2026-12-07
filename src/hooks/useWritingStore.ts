import { onAuthStateChanged, type User } from 'firebase/auth';
import {
  collection,
  deleteDoc,
  doc,
  getDocs,
  limit,
  onSnapshot,
  orderBy,
  query,
  serverTimestamp,
  setDoc,
  updateDoc,
  where,
  writeBatch,
} from 'firebase/firestore';
import { useCallback, useEffect, useState } from 'react';
import {
  auth,
  clearGoogleAccessToken,
  db,
  getGoogleAccessToken,
  handleFirestoreError,
  OperationType,
  signInWithGoogleWorkspace,
  signOut,
} from '../lib/firebase';
import { getDescendantDocumentIds } from '../lib/documentTree';
import { countWords, getLocalDateKey, shiftDateKey } from '../lib/writingUtils';
import {
  LIMITS,
  type BackupTrigger,
  type DocumentBackup,
  type EthnographyConsentStatus,
  type EthnographyMethod,
  type EthnographyNote,
  type ProjectStatus,
  type ResourceItem,
  type ResourceKind,
  type SessionSource,
  type ThemePreference,
  type UserSettings,
  type WritingDocument,
  type WritingProject,
  type WritingSession,
} from '../types/writing';

function makeId(prefix: string): string {
  const rand =
    typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function'
      ? crypto.randomUUID().replace(/-/g, '').slice(0, 16)
      : Math.random().toString(36).slice(2, 14);
  return `${prefix}_${Date.now().toString(36)}_${rand}`;
}

function clampString(val: string, maxLen: number): string {
  return val.slice(0, maxLen);
}

function clampNumber(val: number, min: number, max: number): number {
  if (!Number.isFinite(val)) return min;
  return Math.min(max, Math.max(min, Math.round(val)));
}

export function useWritingStore() {
  const [authReady, setAuthReady] = useState(false);
  const [user, setUser] = useState<User | null>(null);
  const [authError, setAuthError] = useState<string | null>(null);
  const [googleAccessToken, setGoogleAccessTokenState] = useState<string | null>(() =>
    getGoogleAccessToken()
  );
  const [dataLoading, setDataLoading] = useState(false);
  const [syncPulseAt, setSyncPulseAt] = useState<number>(0);

  const [settings, setSettings] = useState<UserSettings | null>(null);
  const [projects, setProjects] = useState<WritingProject[]>([]);
  const [sessions, setSessions] = useState<WritingSession[]>([]);
  const [documents, setDocuments] = useState<WritingDocument[]>([]);
  const [resources, setResources] = useState<ResourceItem[]>([]);
  const [ethnographies, setEthnographies] = useState<EthnographyNote[]>([]);

  // 1. Auth listener
  useEffect(() => {
    const unsub = onAuthStateChanged(auth, (firebaseUser) => {
      setUser(firebaseUser);
      setAuthReady(true);
      if (!firebaseUser) {
        clearGoogleAccessToken();
        setGoogleAccessTokenState(null);
        setSettings(null);
        setProjects([]);
        setSessions([]);
        setDocuments([]);
        setResources([]);
        setEthnographies([]);
        setDataLoading(false);
      }
    });
    return unsub;
  }, []);

  // 2. Real-time Firestore sync across devices when authenticated
  const uid = user?.uid ?? null;
  useEffect(() => {
    if (!authReady || !uid) return;
    setDataLoading(true);

    let loadedCount = 0;
    const markLoaded = () => {
      loadedCount += 1;
      setSyncPulseAt(Date.now());
      if (loadedCount >= 6) {
        setDataLoading(false);
      }
    };

    // Profile & Goals doc
    const userDocRef = doc(db, 'users', uid);
    const unsubSettings = onSnapshot(
      userDocRef,
      async (snap) => {
        if (snap.exists()) {
          const data = snap.data() as Omit<UserSettings, 'id'>;
          setSettings({ id: snap.id, ...data });
          markLoaded();
        } else {
          // Initialize user settings once on first sign-in
          const initialPayload = {
            ownerId: uid,
            displayName: clampString(user?.displayName || 'Writer', LIMITS.DISPLAY_NAME_MAX),
            email: clampString(user?.email || '', LIMITS.EMAIL_MAX),
            dailyWordGoal: 750,
            weeklyWordGoal: 4500,
            activeDays: [1, 2, 3, 4, 5, 6],
            autoBackupEnabled: true,
            themePreference: 'light' as ThemePreference,
            createdAt: serverTimestamp(),
            updatedAt: serverTimestamp(),
          };
          try {
            await setDoc(userDocRef, initialPayload);
          } catch (err) {
            handleFirestoreError(err, OperationType.CREATE, `users/${uid}`);
          }
          markLoaded();
        }
      },
      (err) => handleFirestoreError(err, OperationType.GET, `users/${uid}`)
    );

    // Projects
    const projectsQ = query(
      collection(db, 'projects'),
      where('ownerId', '==', uid),
      limit(50)
    );
    const unsubProjects = onSnapshot(
      projectsQ,
      (snap) => {
        const items: WritingProject[] = snap.docs.map((d) => ({
          id: d.id,
          ...(d.data() as Omit<WritingProject, 'id'>),
        }));
        items.sort((a, b) => (b.updatedAt?.toMillis?.() ?? 0) - (a.updatedAt?.toMillis?.() ?? 0));
        setProjects(items);
        markLoaded();
      },
      (err) => handleFirestoreError(err, OperationType.LIST, 'projects')
    );

    // Sessions (bounded to 400 recent entries)
    const sessionsQ = query(
      collection(db, 'sessions'),
      where('ownerId', '==', uid),
      limit(400)
    );
    const unsubSessions = onSnapshot(
      sessionsQ,
      (snap) => {
        const items: WritingSession[] = snap.docs.map((d) => ({
          id: d.id,
          ...(d.data() as Omit<WritingSession, 'id'>),
        }));
        items.sort((a, b) => {
          if (a.dateKey !== b.dateKey) return b.dateKey.localeCompare(a.dateKey);
          return (b.createdAt?.toMillis?.() ?? 0) - (a.createdAt?.toMillis?.() ?? 0);
        });
        setSessions(items);
        markLoaded();
      },
      (err) => handleFirestoreError(err, OperationType.LIST, 'sessions')
    );

    // Written documents
    const docsQ = query(
      collection(db, 'documents'),
      where('ownerId', '==', uid),
      limit(100)
    );
    const unsubDocs = onSnapshot(
      docsQ,
      (snap) => {
        const items: WritingDocument[] = snap.docs.map((d) => ({
          id: d.id,
          ...(d.data() as Omit<WritingDocument, 'id'>),
        }));
        items.sort((a, b) => (b.updatedAt?.toMillis?.() ?? 0) - (a.updatedAt?.toMillis?.() ?? 0));
        setDocuments(items);
        markLoaded();
      },
      (err) => handleFirestoreError(err, OperationType.LIST, 'documents')
    );

    // Online/offline resources & notes
    const resourcesQ = query(
      collection(db, 'resources'),
      where('ownerId', '==', uid),
      limit(200)
    );
    const unsubResources = onSnapshot(
      resourcesQ,
      (snap) => {
        const items: ResourceItem[] = snap.docs.map((d) => ({
          id: d.id,
          ...(d.data() as Omit<ResourceItem, 'id'>),
        }));
        items.sort((a, b) => {
          if (a.pinned !== b.pinned) return a.pinned ? -1 : 1;
          return (b.updatedAt?.toMillis?.() ?? 0) - (a.updatedAt?.toMillis?.() ?? 0);
        });
        setResources(items);
        markLoaded();
      },
      (err) => handleFirestoreError(err, OperationType.LIST, 'resources')
    );

    // Ethnographic fieldnotes & studies
    const ethnoQ = query(
      collection(db, 'ethnographies'),
      where('ownerId', '==', uid),
      limit(200)
    );
    const unsubEthno = onSnapshot(
      ethnoQ,
      (snap) => {
        const items: EthnographyNote[] = snap.docs.map((d) => ({
          id: d.id,
          ...(d.data() as Omit<EthnographyNote, 'id'>),
        }));
        items.sort((a, b) => {
          if (a.pinned !== b.pinned) return a.pinned ? -1 : 1;
          if (a.observedDate !== b.observedDate) {
            return b.observedDate.localeCompare(a.observedDate);
          }
          return (b.updatedAt?.toMillis?.() ?? 0) - (a.updatedAt?.toMillis?.() ?? 0);
        });
        setEthnographies(items);
        markLoaded();
      },
      (err) => handleFirestoreError(err, OperationType.LIST, 'ethnographies')
    );

    return () => {
      unsubSettings();
      unsubProjects();
      unsubSessions();
      unsubDocs();
      unsubResources();
      unsubEthno();
    };
  }, [authReady, uid, user?.displayName, user?.email]);

  const signInWithGoogle = useCallback(async () => {
    setAuthError(null);
    try {
      const token = await signInWithGoogleWorkspace(false);
      setGoogleAccessTokenState(token);
    } catch (err) {
      const message = err instanceof Error ? err.message : 'Unable to complete Google sign-in.';
      setAuthError(message);
    }
  }, []);

  const connectGoogleWorkspace = useCallback(async (forceConsent = false) => {
    setAuthError(null);
    try {
      const token = await signInWithGoogleWorkspace(forceConsent);
      setGoogleAccessTokenState(token);
      return token;
    } catch (err) {
      const message =
        err instanceof Error ? err.message : 'Unable to authorize Google Docs access.';
      setAuthError(message);
      throw err;
    }
  }, []);

  const clearGoogleWorkspaceToken = useCallback(() => {
    clearGoogleAccessToken();
    setGoogleAccessTokenState(null);
  }, []);

  const signOutUser = useCallback(async () => {
    clearGoogleAccessToken();
    setGoogleAccessTokenState(null);
    await signOut(auth);
  }, []);

  const updateSettings = useCallback(
    async (patch: {
      displayName?: string;
      dailyWordGoal?: number;
      weeklyWordGoal?: number;
      activeDays?: number[];
      autoBackupEnabled?: boolean;
      themePreference?: ThemePreference;
    }) => {
      if (!uid || !settings) return;
      const cleanDays = (patch.activeDays ?? settings.activeDays)
        .filter((d) => Number.isInteger(d) && d >= 0 && d <= 6)
        .slice(0, 7);

      const payload = {
        displayName: clampString(
          patch.displayName ?? settings.displayName,
          LIMITS.DISPLAY_NAME_MAX
        ),
        email: clampString(user?.email || settings.email, LIMITS.EMAIL_MAX),
        dailyWordGoal: clampNumber(
          patch.dailyWordGoal ?? settings.dailyWordGoal,
          LIMITS.DAILY_GOAL_MIN,
          LIMITS.DAILY_GOAL_MAX
        ),
        weeklyWordGoal: clampNumber(
          patch.weeklyWordGoal ?? settings.weeklyWordGoal,
          LIMITS.WEEKLY_GOAL_MIN,
          LIMITS.WEEKLY_GOAL_MAX
        ),
        activeDays: Array.from(new Set(cleanDays)).sort((a, b) => a - b),
        autoBackupEnabled: patch.autoBackupEnabled ?? settings.autoBackupEnabled,
        themePreference: patch.themePreference ?? settings.themePreference,
        updatedAt: serverTimestamp(),
      };

      try {
        await updateDoc(doc(db, 'users', uid), payload);
      } catch (err) {
        handleFirestoreError(err, OperationType.UPDATE, `users/${uid}`);
      }
    },
    [uid, settings, user?.email]
  );

  const createProject = useCallback(
    async (input: {
      title: string;
      genre: string;
      description: string;
      targetWords: number;
      currentWords?: number;
      deadline?: string;
    }) => {
      if (!uid) return '';
      const id = makeId('proj');
      const title = clampString(input.title.trim() || 'Untitled Project', LIMITS.PROJECT_TITLE_MAX);
      const payload = {
        ownerId: uid,
        title,
        genre: clampString(input.genre.trim(), LIMITS.PROJECT_GENRE_MAX),
        description: clampString(input.description.trim(), LIMITS.PROJECT_DESC_MAX),
        targetWords: clampNumber(
          input.targetWords,
          LIMITS.PROJECT_TARGET_MIN,
          LIMITS.PROJECT_TARGET_MAX
        ),
        currentWords: clampNumber(input.currentWords ?? 0, 0, LIMITS.PROJECT_CURRENT_MAX),
        deadline: clampString((input.deadline || '').trim(), LIMITS.DEADLINE_MAX),
        status: 'active' as ProjectStatus,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      };
      try {
        await setDoc(doc(db, 'projects', id), payload);
        return id;
      } catch (err) {
        handleFirestoreError(err, OperationType.CREATE, `projects/${id}`);
      }
    },
    [uid]
  );

  const updateProject = useCallback(
    async (
      projectId: string,
      patch: {
        title?: string;
        genre?: string;
        description?: string;
        targetWords?: number;
        currentWords?: number;
        deadline?: string;
        status?: ProjectStatus;
      }
    ) => {
      if (!uid) return;
      const existing = projects.find((p) => p.id === projectId);
      if (!existing || existing.status === 'completed') return;

      const payload = {
        title: clampString(
          (patch.title ?? existing.title).trim() || 'Untitled Project',
          LIMITS.PROJECT_TITLE_MAX
        ),
        genre: clampString((patch.genre ?? existing.genre).trim(), LIMITS.PROJECT_GENRE_MAX),
        description: clampString(
          (patch.description ?? existing.description).trim(),
          LIMITS.PROJECT_DESC_MAX
        ),
        targetWords: clampNumber(
          patch.targetWords ?? existing.targetWords,
          LIMITS.PROJECT_TARGET_MIN,
          LIMITS.PROJECT_TARGET_MAX
        ),
        currentWords: clampNumber(
          patch.currentWords ?? existing.currentWords,
          0,
          LIMITS.PROJECT_CURRENT_MAX
        ),
        deadline: clampString(
          (patch.deadline ?? existing.deadline).trim(),
          LIMITS.DEADLINE_MAX
        ),
        status: patch.status ?? existing.status,
        updatedAt: serverTimestamp(),
      };
      try {
        await updateDoc(doc(db, 'projects', projectId), payload);
      } catch (err) {
        handleFirestoreError(err, OperationType.UPDATE, `projects/${projectId}`);
      }
    },
    [uid, projects]
  );

  const deleteProject = useCallback(
    async (projectId: string) => {
      if (!uid) return;
      try {
        // Detach dependent items first so no orphaned project references remain
        const batch = writeBatch(db);
        for (const s of sessions) {
          if (s.projectId === projectId) {
            batch.update(doc(db, 'sessions', s.id), {
              projectId: '',
              updatedAt: serverTimestamp(),
            });
          }
        }
        for (const d of documents) {
          if (d.projectId === projectId) {
            batch.update(doc(db, 'documents', d.id), {
              projectId: '',
              updatedAt: serverTimestamp(),
            });
          }
        }
        for (const r of resources) {
          if (r.projectId === projectId) {
            batch.update(doc(db, 'resources', r.id), {
              projectId: '',
              updatedAt: serverTimestamp(),
            });
          }
        }
        for (const e of ethnographies) {
          if (e.projectId === projectId) {
            batch.update(doc(db, 'ethnographies', e.id), {
              projectId: '',
              updatedAt: serverTimestamp(),
            });
          }
        }
        batch.delete(doc(db, 'projects', projectId));
        await batch.commit();
      } catch (err) {
        handleFirestoreError(err, OperationType.DELETE, `projects/${projectId}`);
      }
    },
    [uid, sessions, documents, resources, ethnographies]
  );

  const logWritingSession = useCallback(
    async (input: {
      projectId: string;
      dateKey: string;
      wordCount: number;
      durationMinutes: number;
      note: string;
      source?: SessionSource;
    }) => {
      if (!uid) return;
      const id = makeId('sess');
      const words = clampNumber(
        input.wordCount,
        LIMITS.SESSION_WORDS_MIN,
        LIMITS.SESSION_WORDS_MAX
      );
      const validProj =
        input.projectId && projects.some((p) => p.id === input.projectId)
          ? input.projectId
          : '';
      const dateKey = /^\d{4}-\d{2}-\d{2}$/.test(input.dateKey)
        ? input.dateKey
        : getLocalDateKey();

      try {
        const batch = writeBatch(db);
        batch.set(doc(db, 'sessions', id), {
          ownerId: uid,
          projectId: validProj,
          dateKey,
          wordCount: words,
          durationMinutes: clampNumber(input.durationMinutes, 0, LIMITS.SESSION_DURATION_MAX),
          note: clampString(input.note.trim(), LIMITS.SESSION_NOTE_MAX),
          source: input.source ?? 'manual',
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });

        // Update project cumulative count if active
        if (validProj) {
          const targetProject = projects.find((p) => p.id === validProj);
          if (targetProject && targetProject.status !== 'completed') {
            batch.update(doc(db, 'projects', validProj), {
              currentWords: clampNumber(
                targetProject.currentWords + words,
                0,
                LIMITS.PROJECT_CURRENT_MAX
              ),
              updatedAt: serverTimestamp(),
            });
          }
        }

        await batch.commit();
      } catch (err) {
        handleFirestoreError(err, OperationType.CREATE, `sessions/${id}`);
      }
    },
    [uid, projects]
  );

  const deleteWritingSession = useCallback(
    async (session: WritingSession) => {
      if (!uid) return;
      try {
        const batch = writeBatch(db);
        batch.delete(doc(db, 'sessions', session.id));
        if (session.projectId) {
          const targetProject = projects.find((p) => p.id === session.projectId);
          if (targetProject && targetProject.status !== 'completed') {
            batch.update(doc(db, 'projects', session.projectId), {
              currentWords: clampNumber(
                targetProject.currentWords - session.wordCount,
                0,
                LIMITS.PROJECT_CURRENT_MAX
              ),
              updatedAt: serverTimestamp(),
            });
          }
        }
        await batch.commit();
      } catch (err) {
        handleFirestoreError(err, OperationType.DELETE, `sessions/${session.id}`);
      }
    },
    [uid, projects]
  );

  const createDocument = useCallback(
    async (input: {
      title: string;
      projectId: string;
      content?: string;
      parentId?: string;
      sortOrder?: number;
    }) => {
      if (!uid) return '';
      const id = makeId('doc');
      const content = clampString(input.content ?? '', LIMITS.DOC_CONTENT_MAX);
      const wordCount = clampNumber(countWords(content), 0, LIMITS.DOC_WORDS_MAX);

      // Resolve valid parent (clamped so hierarchy never exceeds 3 levels)
      let validParentId = '';
      if (input.parentId) {
        const parentDoc = documents.find((d) => d.id === input.parentId);
        if (parentDoc) {
          const grandParent = parentDoc.parentId
            ? documents.find((d) => d.id === parentDoc.parentId)
            : undefined;
          if (grandParent && grandParent.parentId) {
            // parentDoc is already Level 3; attach as sibling under Level 2
            validParentId = grandParent.id;
          } else {
            validParentId = parentDoc.id;
          }
        }
      }

      const parentRecord = validParentId
        ? documents.find((d) => d.id === validParentId)
        : undefined;
      const requestedProject = input.projectId || parentRecord?.projectId || '';
      const validProj =
        requestedProject && projects.some((p) => p.id === requestedProject)
          ? requestedProject
          : '';

      const siblingOrders = documents
        .filter((d) => (d.parentId || '') === validParentId)
        .map((d) => (typeof d.sortOrder === 'number' ? d.sortOrder : 0));
      const nextSortOrder =
        typeof input.sortOrder === 'number'
          ? clampNumber(input.sortOrder, 0, LIMITS.DOC_SORT_MAX)
          : clampNumber(
              (siblingOrders.length > 0 ? Math.max(...siblingOrders) + 1 : 0),
              0,
              LIMITS.DOC_SORT_MAX
            );

      try {
        await setDoc(doc(db, 'documents', id), {
          ownerId: uid,
          projectId: validProj,
          parentId: validParentId,
          sortOrder: nextSortOrder,
          title: clampString(input.title.trim() || 'Untitled Draft', LIMITS.DOC_TITLE_MAX),
          content,
          wordCount,
          backupCount: 0,
          lastBackupWordCount: 0,
          lastBackupAtMs: 0,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
        return id;
      } catch (err) {
        handleFirestoreError(err, OperationType.CREATE, `documents/${id}`);
      }
    },
    [uid, projects, documents]
  );

  const saveDocumentContent = useCallback(
    async (
      documentId: string,
      patch: { title: string; projectId: string; content: string },
      options?: { createAutoBackup?: boolean; logDeltaSession?: boolean }
    ) => {
      if (!uid) return { loggedWords: 0, backedUp: false };
      const existing = documents.find((d) => d.id === documentId);
      if (!existing) return { loggedWords: 0, backedUp: false };

      const content = clampString(patch.content, LIMITS.DOC_CONTENT_MAX);
      const title = clampString(patch.title.trim() || 'Untitled Draft', LIMITS.DOC_TITLE_MAX);
      const newWords = clampNumber(countWords(content), 0, LIMITS.DOC_WORDS_MAX);
      const validProj =
        patch.projectId && projects.some((p) => p.id === patch.projectId)
          ? patch.projectId
          : '';

      const wordDelta = newWords - existing.wordCount;
      const shouldAutoBackup =
        Boolean(options?.createAutoBackup) &&
        (existing.backupCount === 0 ||
          Math.abs(newWords - existing.lastBackupWordCount) >= 50 ||
          content !== existing.content);

      try {
        const batch = writeBatch(db);
        const nowMs = Date.now();

        if (shouldAutoBackup) {
          const backupId = makeId('bkp');
          batch.set(doc(db, 'documents', documentId, 'backups', backupId), {
            ownerId: uid,
            documentId,
            title,
            content,
            wordCount: newWords,
            trigger: 'auto' as BackupTrigger,
            summary: clampString(
              `Auto-snapshot at ${newWords.toLocaleString()} words`,
              LIMITS.BACKUP_SUMMARY_MAX
            ),
            createdAt: serverTimestamp(),
          });
          batch.update(doc(db, 'documents', documentId), {
            projectId: validProj,
            title,
            content,
            wordCount: newWords,
            backupCount: existing.backupCount + 1,
            lastBackupWordCount: newWords,
            lastBackupAtMs: nowMs,
            updatedAt: serverTimestamp(),
          });
        } else {
          batch.update(doc(db, 'documents', documentId), {
            projectId: validProj,
            title,
            content,
            wordCount: newWords,
            updatedAt: serverTimestamp(),
          });
        }

        let loggedWords = 0;
        if (options?.logDeltaSession && wordDelta > 0) {
          loggedWords = clampNumber(
            wordDelta,
            LIMITS.SESSION_WORDS_MIN,
            LIMITS.SESSION_WORDS_MAX
          );
          const sessId = makeId('sess');
          batch.set(doc(db, 'sessions', sessId), {
            ownerId: uid,
            projectId: validProj,
            dateKey: getLocalDateKey(),
            wordCount: loggedWords,
            durationMinutes: 0,
            note: clampString(`Drafted in "${title}"`, LIMITS.SESSION_NOTE_MAX),
            source: 'editor' as SessionSource,
            createdAt: serverTimestamp(),
            updatedAt: serverTimestamp(),
          });
          if (validProj) {
            const targetProject = projects.find((p) => p.id === validProj);
            if (targetProject && targetProject.status !== 'completed') {
              batch.update(doc(db, 'projects', validProj), {
                currentWords: clampNumber(
                  targetProject.currentWords + loggedWords,
                  0,
                  LIMITS.PROJECT_CURRENT_MAX
                ),
                updatedAt: serverTimestamp(),
              });
            }
          }
        }

        if (validProj !== existing.projectId) {
          const descendantIds = getDescendantDocumentIds(documentId, documents);
          for (const descId of descendantIds) {
            batch.update(doc(db, 'documents', descId), {
              projectId: validProj,
              updatedAt: serverTimestamp(),
            });
          }
        }

        await batch.commit();
        return { loggedWords, backedUp: shouldAutoBackup };
      } catch (err) {
        handleFirestoreError(err, OperationType.UPDATE, `documents/${documentId}`);
      }
    },
    [uid, documents, projects]
  );

  const moveDocumentTab = useCallback(
    async (
      documentId: string,
      patch: { parentId?: string; sortOrder?: number; projectId?: string }
    ) => {
      if (!uid) return;
      const existing = documents.find((d) => d.id === documentId);
      if (!existing) return;

      const descendants = new Set(getDescendantDocumentIds(documentId, documents));
      let nextParentId =
        patch.parentId !== undefined ? patch.parentId : (existing.parentId ?? '');
      if (nextParentId === documentId || descendants.has(nextParentId)) {
        nextParentId = existing.parentId ?? '';
      }
      if (nextParentId && !documents.some((d) => d.id === nextParentId)) {
        nextParentId = '';
      }

      const parentDoc = nextParentId
        ? documents.find((d) => d.id === nextParentId)
        : undefined;
      const rawProjectId =
        patch.projectId !== undefined
          ? patch.projectId
          : parentDoc
          ? parentDoc.projectId
          : existing.projectId;
      const validProj =
        rawProjectId && projects.some((p) => p.id === rawProjectId) ? rawProjectId : '';

      const siblingOrders = documents
        .filter((d) => d.id !== documentId && (d.parentId || '') === nextParentId)
        .map((d) => (typeof d.sortOrder === 'number' ? d.sortOrder : 0));
      const nextSortOrder =
        patch.sortOrder !== undefined
          ? clampNumber(patch.sortOrder, 0, LIMITS.DOC_SORT_MAX)
          : patch.parentId !== undefined && patch.parentId !== (existing.parentId ?? '')
          ? clampNumber(
              siblingOrders.length > 0 ? Math.max(...siblingOrders) + 1 : 0,
              0,
              LIMITS.DOC_SORT_MAX
            )
          : clampNumber(existing.sortOrder ?? 0, 0, LIMITS.DOC_SORT_MAX);

      try {
        const batch = writeBatch(db);
        batch.update(doc(db, 'documents', documentId), {
          parentId: nextParentId,
          sortOrder: nextSortOrder,
          projectId: validProj,
          updatedAt: serverTimestamp(),
        });
        if (validProj !== existing.projectId) {
          for (const descId of descendants) {
            batch.update(doc(db, 'documents', descId), {
              projectId: validProj,
              updatedAt: serverTimestamp(),
            });
          }
        }
        await batch.commit();
      } catch (err) {
        handleFirestoreError(err, OperationType.UPDATE, `documents/${documentId}`);
      }
    },
    [uid, documents, projects]
  );

  const reorderDocumentTab = useCallback(
    async (documentId: string, direction: 'prev' | 'next') => {
      if (!uid) return;
      const target = documents.find((d) => d.id === documentId);
      if (!target) return;
      const parentId = target.parentId || '';
      const siblings = documents
        .filter(
          (d) => (d.parentId || '') === parentId && d.projectId === target.projectId
        )
        .sort((a, b) => {
          const oa = typeof a.sortOrder === 'number' ? a.sortOrder : 0;
          const ob = typeof b.sortOrder === 'number' ? b.sortOrder : 0;
          if (oa !== ob) return oa - ob;
          const ca = a.createdAt?.toMillis?.() ?? 0;
          const cb = b.createdAt?.toMillis?.() ?? 0;
          if (ca !== cb) return ca - cb;
          return a.title.localeCompare(b.title);
        });

      const idx = siblings.findIndex((s) => s.id === documentId);
      const swapIdx = direction === 'prev' ? idx - 1 : idx + 1;
      if (idx === -1 || swapIdx < 0 || swapIdx >= siblings.length) return;

      const reordered = [...siblings];
      const [moved] = reordered.splice(idx, 1);
      reordered.splice(swapIdx, 0, moved);

      try {
        const batch = writeBatch(db);
        reordered.forEach((item, index) => {
          batch.update(doc(db, 'documents', item.id), {
            parentId: item.parentId ?? '',
            sortOrder: clampNumber(index, 0, LIMITS.DOC_SORT_MAX),
            projectId: item.projectId,
            updatedAt: serverTimestamp(),
          });
        });
        await batch.commit();
      } catch (err) {
        handleFirestoreError(err, OperationType.UPDATE, `documents/${documentId}`);
      }
    },
    [uid, documents]
  );

  const createCloudBackup = useCallback(
    async (
      docItem: WritingDocument,
      trigger: BackupTrigger = 'manual',
      summary?: string
    ) => {
      if (!uid) return;
      const backupId = makeId('bkp');
      const nowMs = Date.now();
      try {
        const batch = writeBatch(db);
        batch.set(doc(db, 'documents', docItem.id, 'backups', backupId), {
          ownerId: uid,
          documentId: docItem.id,
          title: clampString(docItem.title, LIMITS.DOC_TITLE_MAX),
          content: clampString(docItem.content, LIMITS.DOC_CONTENT_MAX),
          wordCount: clampNumber(docItem.wordCount, 0, LIMITS.DOC_WORDS_MAX),
          trigger,
          summary: clampString(
            summary || `${trigger === 'bulk' ? 'Full cloud backup' : 'Manual cloud snapshot'} · ${docItem.wordCount.toLocaleString()} words`,
            LIMITS.BACKUP_SUMMARY_MAX
          ),
          createdAt: serverTimestamp(),
        });
        batch.update(doc(db, 'documents', docItem.id), {
          backupCount: docItem.backupCount + 1,
          lastBackupWordCount: docItem.wordCount,
          lastBackupAtMs: nowMs,
          updatedAt: serverTimestamp(),
        });
        await batch.commit();
      } catch (err) {
        handleFirestoreError(err, OperationType.CREATE, `documents/${docItem.id}/backups/${backupId}`);
      }
    },
    [uid]
  );

  const backupAllDocuments = useCallback(async () => {
    if (!uid || documents.length === 0) return 0;
    const nowMs = Date.now();
    try {
      const batch = writeBatch(db);
      for (const docItem of documents) {
        const backupId = makeId('bkp');
        batch.set(doc(db, 'documents', docItem.id, 'backups', backupId), {
          ownerId: uid,
          documentId: docItem.id,
          title: clampString(docItem.title, LIMITS.DOC_TITLE_MAX),
          content: clampString(docItem.content, LIMITS.DOC_CONTENT_MAX),
          wordCount: clampNumber(docItem.wordCount, 0, LIMITS.DOC_WORDS_MAX),
          trigger: 'bulk' as BackupTrigger,
          summary: clampString(
            `Workspace backup · ${docItem.wordCount.toLocaleString()} words`,
            LIMITS.BACKUP_SUMMARY_MAX
          ),
          createdAt: serverTimestamp(),
        });
        batch.update(doc(db, 'documents', docItem.id), {
          backupCount: docItem.backupCount + 1,
          lastBackupWordCount: docItem.wordCount,
          lastBackupAtMs: nowMs,
          updatedAt: serverTimestamp(),
        });
      }
      await batch.commit();
      return documents.length;
    } catch (err) {
      handleFirestoreError(err, OperationType.WRITE, 'documents/*/backups');
    }
  }, [uid, documents]);

  const listBackupsForDocument = useCallback(
    async (documentId: string): Promise<DocumentBackup[]> => {
      if (!uid) return [];
      const path = `documents/${documentId}/backups`;
      try {
        const q = query(
          collection(db, 'documents', documentId, 'backups'),
          where('ownerId', '==', uid),
          orderBy('createdAt', 'desc'),
          limit(30)
        );
        const snap = await getDocs(q);
        return snap.docs.map((d) => ({
          id: d.id,
          ...(d.data() as Omit<DocumentBackup, 'id'>),
        }));
      } catch (err) {
        handleFirestoreError(err, OperationType.LIST, path);
      }
    },
    [uid]
  );

  const restoreDocumentBackup = useCallback(
    async (docItem: WritingDocument, backup: DocumentBackup) => {
      if (!uid) return;
      const preRestoreId = makeId('bkp');
      const nowMs = Date.now();
      try {
        const batch = writeBatch(db);
        // Save current state as pre-restore snapshot so nothing is ever lost
        batch.set(doc(db, 'documents', docItem.id, 'backups', preRestoreId), {
          ownerId: uid,
          documentId: docItem.id,
          title: clampString(docItem.title, LIMITS.DOC_TITLE_MAX),
          content: clampString(docItem.content, LIMITS.DOC_CONTENT_MAX),
          wordCount: clampNumber(docItem.wordCount, 0, LIMITS.DOC_WORDS_MAX),
          trigger: 'pre-restore' as BackupTrigger,
          summary: clampString(
            `Safety snapshot before restoring "${backup.title}"`,
            LIMITS.BACKUP_SUMMARY_MAX
          ),
          createdAt: serverTimestamp(),
        });

        batch.update(doc(db, 'documents', docItem.id), {
          title: clampString(backup.title, LIMITS.DOC_TITLE_MAX),
          content: clampString(backup.content, LIMITS.DOC_CONTENT_MAX),
          wordCount: clampNumber(backup.wordCount, 0, LIMITS.DOC_WORDS_MAX),
          backupCount: docItem.backupCount + 1,
          lastBackupWordCount: backup.wordCount,
          lastBackupAtMs: nowMs,
          updatedAt: serverTimestamp(),
        });
        await batch.commit();
      } catch (err) {
        handleFirestoreError(err, OperationType.UPDATE, `documents/${docItem.id}`);
      }
    },
    [uid]
  );

  const deleteDocument = useCallback(
    async (documentId: string) => {
      if (!uid) return;
      try {
        const descendantIds = getDescendantDocumentIds(documentId, documents);
        const targetIds = [documentId, ...descendantIds];
        const batch = writeBatch(db);
        for (const targetId of targetIds) {
          const backupsSnap = await getDocs(
            query(
              collection(db, 'documents', targetId, 'backups'),
              where('ownerId', '==', uid),
              limit(50)
            )
          );
          for (const b of backupsSnap.docs) {
            batch.delete(b.ref);
          }
          batch.delete(doc(db, 'documents', targetId));
        }
        await batch.commit();
      } catch (err) {
        handleFirestoreError(err, OperationType.DELETE, `documents/${documentId}`);
      }
    },
    [uid, documents]
  );

  const saveResource = useCallback(
    async (input: {
      id?: string;
      projectId: string;
      kind: ResourceKind;
      title: string;
      url: string;
      location: string;
      content: string;
      tags: string[];
      pinned: boolean;
    }) => {
      if (!uid) return;
      const id = input.id || makeId('res');
      const validProj =
        input.projectId && projects.some((p) => p.id === input.projectId)
          ? input.projectId
          : '';
      const cleanTags = input.tags
        .map((t) => clampString(t.trim(), LIMITS.RESOURCE_TAG_LEN_MAX))
        .filter(Boolean)
        .slice(0, LIMITS.RESOURCE_TAGS_MAX);

      const base = {
        projectId: validProj,
        kind: input.kind,
        title: clampString(input.title.trim() || 'Untitled Resource', LIMITS.RESOURCE_TITLE_MAX),
        url: clampString(input.url.trim(), LIMITS.RESOURCE_URL_MAX),
        location: clampString(input.location.trim(), LIMITS.RESOURCE_LOCATION_MAX),
        content: clampString(input.content, LIMITS.RESOURCE_CONTENT_MAX),
        tags: cleanTags,
        pinned: Boolean(input.pinned),
        updatedAt: serverTimestamp(),
      };

      try {
        if (input.id) {
          await updateDoc(doc(db, 'resources', id), base);
        } else {
          await setDoc(doc(db, 'resources', id), {
            ...base,
            ownerId: uid,
            createdAt: serverTimestamp(),
          });
        }
      } catch (err) {
        handleFirestoreError(
          err,
          input.id ? OperationType.UPDATE : OperationType.CREATE,
          `resources/${id}`
        );
      }
    },
    [uid, projects]
  );

  const toggleResourcePin = useCallback(
    async (item: ResourceItem) => {
      if (!uid) return;
      try {
        await updateDoc(doc(db, 'resources', item.id), {
          pinned: !item.pinned,
          updatedAt: serverTimestamp(),
        });
      } catch (err) {
        handleFirestoreError(err, OperationType.UPDATE, `resources/${item.id}`);
      }
    },
    [uid]
  );

  const deleteResource = useCallback(
    async (resourceId: string) => {
      if (!uid) return;
      try {
        await deleteDoc(doc(db, 'resources', resourceId));
      } catch (err) {
        handleFirestoreError(err, OperationType.DELETE, `resources/${resourceId}`);
      }
    },
    [uid]
  );

  const saveEthnographyNote = useCallback(
    async (input: {
      id?: string;
      projectId: string;
      studyName: string;
      title: string;
      method: EthnographyMethod;
      fieldSite: string;
      participants: string;
      observedDate: string;
      fieldNotes: string;
      analysis: string;
      themes: string[];
      consentStatus: EthnographyConsentStatus;
      pinned: boolean;
    }): Promise<string> => {
      if (!uid) return '';
      const id = input.id || makeId('eth');
      const validProj =
        input.projectId && projects.some((p) => p.id === input.projectId)
          ? input.projectId
          : '';
      const cleanThemes = input.themes
        .map((t) => clampString(t.trim(), LIMITS.ETHNO_THEME_LEN_MAX))
        .filter(Boolean)
        .slice(0, LIMITS.ETHNO_THEMES_MAX);
      const observedDate = /^\d{4}-\d{2}-\d{2}$/.test(input.observedDate)
        ? input.observedDate
        : getLocalDateKey();

      const base = {
        projectId: validProj,
        studyName: clampString(
          input.studyName.trim() || 'General Field Study',
          LIMITS.ETHNO_STUDY_MAX
        ),
        title: clampString(
          input.title.trim() || 'Untitled Field Observation',
          LIMITS.ETHNO_TITLE_MAX
        ),
        method: input.method,
        fieldSite: clampString(input.fieldSite.trim(), LIMITS.ETHNO_SITE_MAX),
        participants: clampString(input.participants.trim(), LIMITS.ETHNO_PARTICIPANTS_MAX),
        observedDate,
        fieldNotes: clampString(input.fieldNotes, LIMITS.ETHNO_FIELDNOTES_MAX),
        analysis: clampString(input.analysis, LIMITS.ETHNO_ANALYSIS_MAX),
        themes: cleanThemes,
        consentStatus: input.consentStatus,
        pinned: Boolean(input.pinned),
        updatedAt: serverTimestamp(),
      };

      try {
        if (input.id) {
          await updateDoc(doc(db, 'ethnographies', id), base);
        } else {
          await setDoc(doc(db, 'ethnographies', id), {
            ...base,
            ownerId: uid,
            createdAt: serverTimestamp(),
          });
        }
        return id;
      } catch (err) {
        handleFirestoreError(
          err,
          input.id ? OperationType.UPDATE : OperationType.CREATE,
          `ethnographies/${id}`
        );
      }
    },
    [uid, projects]
  );

  const toggleEthnographyPin = useCallback(
    async (item: EthnographyNote) => {
      if (!uid) return;
      try {
        await updateDoc(doc(db, 'ethnographies', item.id), {
          pinned: !item.pinned,
          updatedAt: serverTimestamp(),
        });
      } catch (err) {
        handleFirestoreError(err, OperationType.UPDATE, `ethnographies/${item.id}`);
      }
    },
    [uid]
  );

  const deleteEthnographyNote = useCallback(
    async (ethnographyId: string) => {
      if (!uid) return;
      try {
        await deleteDoc(doc(db, 'ethnographies', ethnographyId));
      } catch (err) {
        handleFirestoreError(err, OperationType.DELETE, `ethnographies/${ethnographyId}`);
      }
    },
    [uid]
  );

  // Explicit user-triggered sample workspace loader (never auto-run on mount)
  const loadSampleWorkspace = useCallback(async () => {
    if (!uid) return;
    const projId = makeId('proj');
    const doc1Id = makeId('doc');
    const today = getLocalDateKey();

    try {
      const batch = writeBatch(db);
      batch.set(doc(db, 'projects', projId), {
        ownerId: uid,
        title: 'The Quiet Cartographer',
        genre: 'Literary Fiction',
        description: 'A three-part novel tracing coastal hydrographers in the 1920s North Atlantic.',
        targetWords: 65000,
        currentWords: 8420,
        deadline: shiftDateKey(today, 75),
        status: 'active',
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });

      const sampleHistory = [
        { offset: -6, words: 820, mins: 42, note: 'Chapter 1 harbor arrival scene' },
        { offset: -5, words: 940, mins: 50, note: 'Dialogue between Henrik and Clara' },
        { offset: -4, words: 610, mins: 35, note: 'Archive sounding ledger notes' },
        { offset: -3, words: 1120, mins: 60, note: 'Storm crossing draft' },
        { offset: -2, words: 780, mins: 40, note: 'Lighthouse keeper interview' },
        { offset: -1, words: 890, mins: 45, note: 'Revision of Chapter 2 opening' },
        { offset: 0, words: 520, mins: 28, note: 'Morning sprint before edits' },
      ];

      for (const h of sampleHistory) {
        const sId = makeId('sess');
        batch.set(doc(db, 'sessions', sId), {
          ownerId: uid,
          projectId: projId,
          dateKey: shiftDateKey(today, h.offset),
          wordCount: h.words,
          durationMinutes: h.mins,
          note: h.note,
          source: 'manual',
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
      }

      const sampleText = `Part I: North Atlantic Surveys\n\nThis section tracks Henrik's winter hydrographic commission along the outer shoals before the spring thaw.`;
      const docWords = countWords(sampleText);

      const doc2Id = makeId('doc');
      const doc2Text = `Chapter One: Soundings at Low Water\n\nBy five in the morning, the tide had retreated past the black pilings of Pier Four, leaving a ribbon of wet slate and kelp along the breakwater. Henrik carried the brass lead line coiled over his left shoulder, the hemp stiff with dried salt from Tuesday's survey.`;
      const doc2Words = countWords(doc2Text);

      const doc3Id = makeId('doc');
      const doc3Text = `In the wheelhouse, three charts lay weighted beneath copper dividers. Every depth sounded along the outer shoal had shifted by half a fathom since the autumn gale, and the harbor master wanted corrected ink before the mail packet cleared the headland.`;
      const doc3Words = countWords(doc3Text);

      batch.set(doc(db, 'documents', doc1Id), {
        ownerId: uid,
        projectId: projId,
        parentId: '',
        sortOrder: 0,
        title: 'Part I — North Atlantic Surveys',
        content: sampleText,
        wordCount: docWords,
        backupCount: 1,
        lastBackupWordCount: docWords,
        lastBackupAtMs: Date.now(),
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });

      batch.set(doc(db, 'documents', doc2Id), {
        ownerId: uid,
        projectId: projId,
        parentId: doc1Id,
        sortOrder: 0,
        title: 'Chapter 1 — Soundings at Low Water',
        content: doc2Text,
        wordCount: doc2Words,
        backupCount: 0,
        lastBackupWordCount: 0,
        lastBackupAtMs: 0,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });

      batch.set(doc(db, 'documents', doc3Id), {
        ownerId: uid,
        projectId: projId,
        parentId: doc2Id,
        sortOrder: 0,
        title: 'Scene A — Wheelhouse Charts',
        content: doc3Text,
        wordCount: doc3Words,
        backupCount: 0,
        lastBackupWordCount: 0,
        lastBackupAtMs: 0,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });

      batch.set(doc(db, 'documents', doc1Id, 'backups', makeId('bkp')), {
        ownerId: uid,
        documentId: doc1Id,
        title: 'Part I — North Atlantic Surveys',
        content: sampleText,
        wordCount: docWords,
        trigger: 'manual',
        summary: `Initial cloud snapshot · ${docWords} words`,
        createdAt: serverTimestamp(),
      });

      batch.set(doc(db, 'resources', makeId('res')), {
        ownerId: uid,
        projectId: projId,
        kind: 'online',
        title: 'NOAA Historical Nautical Charts Archive',
        url: 'https://historicalcharts.noaa.gov/',
        location: '',
        content: 'Reference collection for 1920s bathymetric symbols, fathom markings, and coastal beacon notation.',
        tags: ['maps', '1920s', 'primary-source'],
        pinned: true,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });

      batch.set(doc(db, 'resources', makeId('res')), {
        ownerId: uid,
        projectId: projId,
        kind: 'offline',
        title: 'Bowditch American Practical Navigator (1925 Reprint)',
        url: '',
        location: 'Study Shelf B · Row 2 · pp. 114–138 (Local scan: ~/Writing/Refs/bowditch_1925.pdf)',
        content: 'Detailed tables for lead-line corrections, compass deviation logs, and coastal dead reckoning.',
        tags: ['navigation', 'print-book'],
        pinned: true,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });

      batch.set(doc(db, 'resources', makeId('res')), {
        ownerId: uid,
        projectId: projId,
        kind: 'note',
        title: 'Character Timeline & Weather Continuity',
        url: '',
        location: '',
        content: 'Oct 14: Autumn gale shifts outer shoal.\nOct 18: Henrik arrives at Pier Four.\nOct 21: Mail packet schedule moves to 06:30.',
        tags: ['continuity', 'outline'],
        pinned: false,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });

      await batch.commit();
    } catch (err) {
      handleFirestoreError(err, OperationType.WRITE, 'sample-workspace');
    }
  }, [uid]);

  return {
    authReady,
    user,
    authError,
    googleAccessToken,
    dataLoading,
    syncPulseAt,
    settings,
    projects,
    sessions,
    documents,
    resources,
    ethnographies,
    signInWithGoogle,
    connectGoogleWorkspace,
    clearGoogleWorkspaceToken,
    signOutUser,
    updateSettings,
    createProject,
    updateProject,
    deleteProject,
    logWritingSession,
    deleteWritingSession,
    createDocument,
    saveDocumentContent,
    moveDocumentTab,
    reorderDocumentTab,
    createCloudBackup,
    backupAllDocuments,
    listBackupsForDocument,
    restoreDocumentBackup,
    deleteDocument,
    saveResource,
    toggleResourcePin,
    deleteResource,
    saveEthnographyNote,
    toggleEthnographyPin,
    deleteEthnographyNote,
    loadSampleWorkspace,
  };
}
