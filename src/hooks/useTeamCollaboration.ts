import {
  collection,
  deleteDoc,
  doc,
  getDoc,
  limit,
  onSnapshot,
  orderBy,
  query,
  serverTimestamp,
  setDoc,
  updateDoc,
  writeBatch,
} from 'firebase/firestore';
import { useCallback, useEffect, useMemo, useState } from 'react';
import { db, handleFirestoreError, OperationType } from '../lib/firebase';
import { countWords } from '../lib/writingUtils';
import {
  LIMITS,
  type InviteDefaultRole,
  type ResourceKind,
  type TeamComment,
  type TeamDocument,
  type TeamInvite,
  type TeamMember,
  type TeamResource,
  type UserTeamMembership,
  type WritingTeam,
} from '../types/writing';

function makeId(prefix: string): string {
  const rand =
    typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function'
      ? crypto.randomUUID().replace(/-/g, '').slice(0, 14)
      : Math.random().toString(36).slice(2, 12);
  return `${prefix}_${Date.now().toString(36)}_${rand}`;
}

function makeInviteCode(): string {
  const alphabet = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  let out = 'DL-';
  for (let i = 0; i < 6; i++) {
    out += alphabet[Math.floor(Math.random() * alphabet.length)];
  }
  return out;
}

function clampString(val: string, maxLen: number): string {
  return val.slice(0, maxLen);
}

function clampNumber(val: number, min: number, max: number): number {
  if (!Number.isFinite(val)) return min;
  return Math.min(max, Math.max(min, Math.round(val)));
}

export function useTeamCollaboration(
  authReady: boolean,
  uid: string | null,
  displayName: string
) {
  const [memberships, setMemberships] = useState<UserTeamMembership[]>([]);
  const [activeTeamId, setActiveTeamId] = useState<string>('');
  const [activeTeam, setActiveTeam] = useState<WritingTeam | null>(null);
  const [teamMembers, setTeamMembers] = useState<TeamMember[]>([]);
  const [teamDocuments, setTeamDocuments] = useState<TeamDocument[]>([]);
  const [teamResources, setTeamResources] = useState<TeamResource[]>([]);
  const [selectedTeamDocId, setSelectedTeamDocId] = useState<string>('');
  const [teamComments, setTeamComments] = useState<TeamComment[]>([]);
  const [teamLoading, setTeamLoading] = useState(false);

  // 1. Subscribe to current user's team memberships index
  useEffect(() => {
    if (!authReady || !uid) {
      setMemberships([]);
      setActiveTeamId('');
      setActiveTeam(null);
      setTeamMembers([]);
      setTeamDocuments([]);
      setTeamResources([]);
      setTeamComments([]);
      return;
    }

    const path = `users/${uid}/teamMemberships`;
    const q = query(collection(db, 'users', uid, 'teamMemberships'), limit(25));
    const unsub = onSnapshot(
      q,
      (snap) => {
        const list: UserTeamMembership[] = snap.docs.map((d) => ({
          id: d.id,
          ...(d.data() as Omit<UserTeamMembership, 'id'>),
        }));
        list.sort((a, b) => (b.joinedAt?.toMillis?.() ?? 0) - (a.joinedAt?.toMillis?.() ?? 0));
        setMemberships(list);
        setActiveTeamId((prev) => {
          if (prev && list.some((m) => m.teamId === prev)) return prev;
          return list[0]?.teamId ?? '';
        });
      },
      (err) => handleFirestoreError(err, OperationType.LIST, path)
    );
    return unsub;
  }, [authReady, uid]);

  // 2. Subscribe to active team & its collaborative subcollections in real time
  useEffect(() => {
    if (!authReady || !uid || !activeTeamId) {
      setActiveTeam(null);
      setTeamMembers([]);
      setTeamDocuments([]);
      setTeamResources([]);
      setTeamLoading(false);
      return;
    }

    setTeamLoading(true);
    let settled = 0;
    const markSettled = () => {
      settled += 1;
      if (settled >= 4) setTeamLoading(false);
    };

    const unsubTeam = onSnapshot(
      doc(db, 'teams', activeTeamId),
      (snap) => {
        if (snap.exists()) {
          setActiveTeam({ id: snap.id, ...(snap.data() as Omit<WritingTeam, 'id'>) });
        } else {
          setActiveTeam(null);
        }
        markSettled();
      },
      (err) => handleFirestoreError(err, OperationType.GET, `teams/${activeTeamId}`)
    );

    const unsubMembers = onSnapshot(
      query(collection(db, 'teams', activeTeamId, 'members'), limit(50)),
      (snap) => {
        const list: TeamMember[] = snap.docs.map((d) => ({
          id: d.id,
          ...(d.data() as Omit<TeamMember, 'id'>),
        }));
        list.sort((a, b) => b.wordsContributed - a.wordsContributed);
        setTeamMembers(list);
        markSettled();
      },
      (err) => handleFirestoreError(err, OperationType.LIST, `teams/${activeTeamId}/members`)
    );

    const unsubDocs = onSnapshot(
      query(collection(db, 'teams', activeTeamId, 'documents'), limit(50)),
      (snap) => {
        const list: TeamDocument[] = snap.docs.map((d) => ({
          id: d.id,
          ...(d.data() as Omit<TeamDocument, 'id'>),
        }));
        list.sort((a, b) => (b.updatedAt?.toMillis?.() ?? 0) - (a.updatedAt?.toMillis?.() ?? 0));
        setTeamDocuments(list);
        setSelectedTeamDocId((prev) => {
          if (prev && list.some((d) => d.id === prev)) return prev;
          return list[0]?.id ?? '';
        });
        markSettled();
      },
      (err) => handleFirestoreError(err, OperationType.LIST, `teams/${activeTeamId}/documents`)
    );

    const unsubResources = onSnapshot(
      query(collection(db, 'teams', activeTeamId, 'resources'), limit(100)),
      (snap) => {
        const list: TeamResource[] = snap.docs.map((d) => ({
          id: d.id,
          ...(d.data() as Omit<TeamResource, 'id'>),
        }));
        list.sort((a, b) => (b.updatedAt?.toMillis?.() ?? 0) - (a.updatedAt?.toMillis?.() ?? 0));
        setTeamResources(list);
        markSettled();
      },
      (err) => handleFirestoreError(err, OperationType.LIST, `teams/${activeTeamId}/resources`)
    );

    return () => {
      unsubTeam();
      unsubMembers();
      unsubDocs();
      unsubResources();
    };
  }, [authReady, uid, activeTeamId]);

  // 3. Subscribe to review comments on the currently selected shared document
  useEffect(() => {
    if (!authReady || !uid || !activeTeamId || !selectedTeamDocId) {
      setTeamComments([]);
      return;
    }

    const path = `teams/${activeTeamId}/documents/${selectedTeamDocId}/comments`;
    const q = query(
      collection(db, 'teams', activeTeamId, 'documents', selectedTeamDocId, 'comments'),
      orderBy('createdAt', 'asc'),
      limit(100)
    );
    const unsub = onSnapshot(
      q,
      (snap) => {
        setTeamComments(
          snap.docs.map((d) => ({
            id: d.id,
            ...(d.data() as Omit<TeamComment, 'id'>),
          }))
        );
      },
      (err) => handleFirestoreError(err, OperationType.LIST, path)
    );
    return unsub;
  }, [authReady, uid, activeTeamId, selectedTeamDocId]);

  const currentMember = useMemo(
    () => teamMembers.find((m) => m.uid === uid) ?? null,
    [teamMembers, uid]
  );

  const safeDisplayName = clampString(displayName.trim() || 'Writer', LIMITS.DISPLAY_NAME_MAX);

  const createTeam = useCallback(
    async (input: {
      name: string;
      description: string;
      sprintGoalWords: number;
      defaultInviteRole: InviteDefaultRole;
    }) => {
      if (!uid) return '';
      const teamId = makeId('team');
      const inviteCode = makeInviteCode();
      const name = clampString(input.name.trim() || 'Editorial Team', LIMITS.TEAM_NAME_MAX);

      try {
        const batch = writeBatch(db);
        batch.set(doc(db, 'teams', teamId), {
          ownerId: uid,
          name,
          description: clampString(input.description.trim(), LIMITS.TEAM_DESC_MAX),
          sprintGoalWords: clampNumber(
            input.sprintGoalWords,
            LIMITS.TEAM_GOAL_MIN,
            LIMITS.TEAM_GOAL_MAX
          ),
          inviteCode,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
        batch.set(doc(db, 'teams', teamId, 'members', uid), {
          uid,
          displayName: safeDisplayName,
          role: 'owner',
          inviteCode: '',
          wordsContributed: 0,
          joinedAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
        batch.set(doc(db, 'teamInvites', inviteCode), {
          teamId,
          teamName: name,
          createdByUid: uid,
          defaultRole: input.defaultInviteRole,
          createdAt: serverTimestamp(),
        });
        batch.set(doc(db, 'users', uid, 'teamMemberships', teamId), {
          ownerId: uid,
          teamId,
          teamName: name,
          joinedAt: serverTimestamp(),
        });
        await batch.commit();
        setActiveTeamId(teamId);
        return teamId;
      } catch (err) {
        handleFirestoreError(err, OperationType.CREATE, `teams/${teamId}`);
      }
    },
    [uid, safeDisplayName]
  );

  const joinTeamByCode = useCallback(
    async (rawCode: string): Promise<{ ok: boolean; message: string }> => {
      if (!uid) return { ok: false, message: 'Sign in required.' };
      const code = rawCode.trim().toUpperCase();
      if (!/^[a-zA-Z0-9_-]{4,32}$/.test(code)) {
        return { ok: false, message: 'Enter a valid invite code (e.g. DL-AB12CD).' };
      }

      try {
        const inviteSnap = await getDoc(doc(db, 'teamInvites', code));
        if (!inviteSnap.exists()) {
          return { ok: false, message: 'Invite code not found or expired.' };
        }
        const invite = inviteSnap.data() as Omit<TeamInvite, 'id'>;

        // Idempotency guard: if already a member, just switch to that team
        const existingMemberSnap = await getDoc(
          doc(db, 'teams', invite.teamId, 'members', uid)
        );
        if (existingMemberSnap.exists()) {
          const membershipSnap = await getDoc(
            doc(db, 'users', uid, 'teamMemberships', invite.teamId)
          );
          if (!membershipSnap.exists()) {
            await setDoc(doc(db, 'users', uid, 'teamMemberships', invite.teamId), {
              ownerId: uid,
              teamId: invite.teamId,
              teamName: invite.teamName,
              joinedAt: serverTimestamp(),
            });
          }
          setActiveTeamId(invite.teamId);
          return { ok: true, message: `Opened "${invite.teamName}".` };
        }

        const batch = writeBatch(db);
        batch.set(doc(db, 'teams', invite.teamId, 'members', uid), {
          uid,
          displayName: safeDisplayName,
          role: invite.defaultRole,
          inviteCode: code,
          wordsContributed: 0,
          joinedAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
        batch.set(doc(db, 'users', uid, 'teamMemberships', invite.teamId), {
          ownerId: uid,
          teamId: invite.teamId,
          teamName: invite.teamName,
          joinedAt: serverTimestamp(),
        });
        await batch.commit();
        setActiveTeamId(invite.teamId);
        return { ok: true, message: `Joined "${invite.teamName}" as ${invite.defaultRole}.` };
      } catch (err) {
        handleFirestoreError(err, OperationType.WRITE, `teamInvites/${code}`);
      }
    },
    [uid, safeDisplayName]
  );

  const regenerateInviteCode = useCallback(
    async (team: WritingTeam, defaultRole: InviteDefaultRole) => {
      if (!uid || team.ownerId !== uid) return;
      const newCode = makeInviteCode();
      try {
        const batch = writeBatch(db);
        if (team.inviteCode) {
          batch.delete(doc(db, 'teamInvites', team.inviteCode));
        }
        batch.set(doc(db, 'teamInvites', newCode), {
          teamId: team.id,
          teamName: team.name,
          createdByUid: uid,
          defaultRole,
          createdAt: serverTimestamp(),
        });
        batch.update(doc(db, 'teams', team.id), {
          inviteCode: newCode,
          updatedAt: serverTimestamp(),
        });
        await batch.commit();
      } catch (err) {
        handleFirestoreError(err, OperationType.UPDATE, `teams/${team.id}`);
      }
    },
    [uid]
  );

  const updateTeamSettings = useCallback(
    async (
      teamId: string,
      patch: { name: string; description: string; sprintGoalWords: number }
    ) => {
      if (!uid) return;
      try {
        await updateDoc(doc(db, 'teams', teamId), {
          name: clampString(patch.name.trim() || 'Editorial Team', LIMITS.TEAM_NAME_MAX),
          description: clampString(patch.description.trim(), LIMITS.TEAM_DESC_MAX),
          sprintGoalWords: clampNumber(
            patch.sprintGoalWords,
            LIMITS.TEAM_GOAL_MIN,
            LIMITS.TEAM_GOAL_MAX
          ),
          updatedAt: serverTimestamp(),
        });
      } catch (err) {
        handleFirestoreError(err, OperationType.UPDATE, `teams/${teamId}`);
      }
    },
    [uid]
  );

  const updateMemberRole = useCallback(
    async (teamId: string, memberUid: string, role: InviteDefaultRole) => {
      if (!uid) return;
      try {
        await updateDoc(doc(db, 'teams', teamId, 'members', memberUid), {
          role,
          updatedAt: serverTimestamp(),
        });
      } catch (err) {
        handleFirestoreError(
          err,
          OperationType.UPDATE,
          `teams/${teamId}/members/${memberUid}`
        );
      }
    },
    [uid]
  );

  const removeOrLeaveTeam = useCallback(
    async (teamId: string, memberUid: string) => {
      if (!uid) return;
      try {
        const batch = writeBatch(db);
        batch.delete(doc(db, 'users', memberUid, 'teamMemberships', teamId));
        batch.delete(doc(db, 'teams', teamId, 'members', memberUid));
        await batch.commit();
      } catch (err) {
        handleFirestoreError(
          err,
          OperationType.DELETE,
          `teams/${teamId}/members/${memberUid}`
        );
      }
    },
    [uid]
  );

  const logTeamWords = useCallback(
    async (teamId: string, addedWords: number) => {
      if (!uid || !currentMember) return;
      const delta = clampNumber(addedWords, 1, LIMITS.SESSION_WORDS_MAX);
      try {
        await updateDoc(doc(db, 'teams', teamId, 'members', uid), {
          displayName: safeDisplayName,
          wordsContributed: clampNumber(
            currentMember.wordsContributed + delta,
            0,
            10000000
          ),
          updatedAt: serverTimestamp(),
        });
      } catch (err) {
        handleFirestoreError(err, OperationType.UPDATE, `teams/${teamId}/members/${uid}`);
      }
    },
    [uid, currentMember, safeDisplayName]
  );

  const createTeamDocument = useCallback(
    async (teamId: string, input: { title: string; content?: string }) => {
      if (!uid) return '';
      const docId = makeId('tdoc');
      const content = clampString(input.content ?? '', LIMITS.DOC_CONTENT_MAX);
      const wordCount = clampNumber(countWords(content), 0, LIMITS.DOC_WORDS_MAX);

      try {
        await setDoc(doc(db, 'teams', teamId, 'documents', docId), {
          teamId,
          title: clampString(input.title.trim() || 'Shared Manuscript', LIMITS.DOC_TITLE_MAX),
          content,
          wordCount,
          lastEditedByUid: uid,
          lastEditedByName: safeDisplayName,
          createdByUid: uid,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
        setSelectedTeamDocId(docId);
        return docId;
      } catch (err) {
        handleFirestoreError(
          err,
          OperationType.CREATE,
          `teams/${teamId}/documents/${docId}`
        );
      }
    },
    [uid, safeDisplayName]
  );

  const saveTeamDocument = useCallback(
    async (
      teamId: string,
      docItem: TeamDocument,
      patch: { title: string; content: string }
    ) => {
      if (!uid) return 0;
      const content = clampString(patch.content, LIMITS.DOC_CONTENT_MAX);
      const title = clampString(patch.title.trim() || 'Shared Manuscript', LIMITS.DOC_TITLE_MAX);
      const newWords = clampNumber(countWords(content), 0, LIMITS.DOC_WORDS_MAX);
      const wordDelta = Math.max(0, newWords - docItem.wordCount);

      try {
        const batch = writeBatch(db);
        batch.update(doc(db, 'teams', teamId, 'documents', docItem.id), {
          title,
          content,
          wordCount: newWords,
          lastEditedByUid: uid,
          lastEditedByName: safeDisplayName,
          updatedAt: serverTimestamp(),
        });

        if (wordDelta > 0 && currentMember) {
          batch.update(doc(db, 'teams', teamId, 'members', uid), {
            displayName: safeDisplayName,
            wordsContributed: clampNumber(
              currentMember.wordsContributed + wordDelta,
              0,
              10000000
            ),
            updatedAt: serverTimestamp(),
          });
        }
        await batch.commit();
        return wordDelta;
      } catch (err) {
        handleFirestoreError(
          err,
          OperationType.UPDATE,
          `teams/${teamId}/documents/${docItem.id}`
        );
      }
    },
    [uid, safeDisplayName, currentMember]
  );

  const deleteTeamDocument = useCallback(
    async (teamId: string, docId: string) => {
      if (!uid) return;
      try {
        await deleteDoc(doc(db, 'teams', teamId, 'documents', docId));
      } catch (err) {
        handleFirestoreError(
          err,
          OperationType.DELETE,
          `teams/${teamId}/documents/${docId}`
        );
      }
    },
    [uid]
  );

  const postTeamComment = useCallback(
    async (teamId: string, documentId: string, body: string) => {
      if (!uid || !body.trim()) return;
      const commentId = makeId('cmt');
      try {
        await setDoc(
          doc(db, 'teams', teamId, 'documents', documentId, 'comments', commentId),
          {
            teamId,
            documentId,
            authorUid: uid,
            authorName: safeDisplayName,
            body: clampString(body.trim(), LIMITS.TEAM_COMMENT_MAX),
            resolved: false,
            createdAt: serverTimestamp(),
            updatedAt: serverTimestamp(),
          }
        );
      } catch (err) {
        handleFirestoreError(
          err,
          OperationType.CREATE,
          `teams/${teamId}/documents/${documentId}/comments/${commentId}`
        );
      }
    },
    [uid, safeDisplayName]
  );

  const toggleResolveComment = useCallback(
    async (teamId: string, documentId: string, comment: TeamComment) => {
      if (!uid) return;
      try {
        await updateDoc(
          doc(db, 'teams', teamId, 'documents', documentId, 'comments', comment.id),
          {
            resolved: !comment.resolved,
            updatedAt: serverTimestamp(),
          }
        );
      } catch (err) {
        handleFirestoreError(
          err,
          OperationType.UPDATE,
          `teams/${teamId}/documents/${documentId}/comments/${comment.id}`
        );
      }
    },
    [uid]
  );

  const deleteTeamComment = useCallback(
    async (teamId: string, documentId: string, commentId: string) => {
      if (!uid) return;
      try {
        await deleteDoc(
          doc(db, 'teams', teamId, 'documents', documentId, 'comments', commentId)
        );
      } catch (err) {
        handleFirestoreError(
          err,
          OperationType.DELETE,
          `teams/${teamId}/documents/${documentId}/comments/${commentId}`
        );
      }
    },
    [uid]
  );

  const saveTeamResource = useCallback(
    async (
      teamId: string,
      input: {
        id?: string;
        kind: ResourceKind;
        title: string;
        url: string;
        location: string;
        content: string;
      }
    ) => {
      if (!uid) return;
      const id = input.id || makeId('tres');
      const base = {
        kind: input.kind,
        title: clampString(input.title.trim() || 'Shared Resource', LIMITS.RESOURCE_TITLE_MAX),
        url: clampString(input.url.trim(), LIMITS.RESOURCE_URL_MAX),
        location: clampString(input.location.trim(), LIMITS.RESOURCE_LOCATION_MAX),
        content: clampString(input.content, LIMITS.RESOURCE_CONTENT_MAX),
        updatedAt: serverTimestamp(),
      };
      try {
        if (input.id) {
          await updateDoc(doc(db, 'teams', teamId, 'resources', id), base);
        } else {
          await setDoc(doc(db, 'teams', teamId, 'resources', id), {
            ...base,
            teamId,
            authorUid: uid,
            authorName: safeDisplayName,
            createdAt: serverTimestamp(),
          });
        }
      } catch (err) {
        handleFirestoreError(
          err,
          input.id ? OperationType.UPDATE : OperationType.CREATE,
          `teams/${teamId}/resources/${id}`
        );
      }
    },
    [uid, safeDisplayName]
  );

  const deleteTeamResource = useCallback(
    async (teamId: string, resourceId: string) => {
      if (!uid) return;
      try {
        await deleteDoc(doc(db, 'teams', teamId, 'resources', resourceId));
      } catch (err) {
        handleFirestoreError(
          err,
          OperationType.DELETE,
          `teams/${teamId}/resources/${resourceId}`
        );
      }
    },
    [uid]
  );

  return {
    memberships,
    activeTeamId,
    setActiveTeamId,
    activeTeam,
    teamMembers,
    currentMember,
    teamDocuments,
    selectedTeamDocId,
    setSelectedTeamDocId,
    teamComments,
    teamResources,
    teamLoading,
    createTeam,
    joinTeamByCode,
    regenerateInviteCode,
    updateTeamSettings,
    updateMemberRole,
    removeOrLeaveTeam,
    logTeamWords,
    createTeamDocument,
    saveTeamDocument,
    deleteTeamDocument,
    postTeamComment,
    toggleResolveComment,
    deleteTeamComment,
    saveTeamResource,
    deleteTeamResource,
  };
}
