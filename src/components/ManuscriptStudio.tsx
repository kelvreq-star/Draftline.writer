import {
  Archive,
  BookMarked,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  Clock,
  Cloud,
  Compass,
  Copy,
  Download,
  ExternalLink,
  FileText,
  FolderPlus,
  HardDrive,
  History,
  MapPin,
  Maximize2,
  Minimize2,
  Plus,
  RotateCcw,
  Save,
  Trash2,
  X,
} from 'lucide-react';
import { useEffect, useMemo, useRef, useState } from 'react';
import {
  buildDocumentTree,
  getAllowedParentOptions,
  type DocumentTreeNode,
} from '../lib/documentTree';
import {
  applyParagraphFormat,
  getDraftEditorClasses,
  getDraftTitleFontClass,
  loadDraftTypography,
  saveDraftTypography,
  type DraftTypographyStyle,
  type ParagraphBlockAction,
} from '../lib/draftFormatting';
import {
  computeReadingTime,
  countWords,
  formatNumber,
  formatTimestampMs,
  loadReadingSpeedWpm,
  READING_SPEED_PRESETS,
  sanitizeExternalUrl,
  saveReadingSpeedWpm,
} from '../lib/writingUtils';
import { DraftFormatBar } from './DraftFormatBar';
import { GoogleDocsPanel, GoogleMarkIcon } from './GoogleDocsPanel';
import {
  LIMITS,
  type BackupTrigger,
  type DocumentBackup,
  type EthnographyNote,
  type ResourceItem,
  type ResourceKind,
  type UserSettings,
  type WritingDocument,
  type WritingProject,
} from '../types/writing';

interface ManuscriptStudioProps {
  uid: string;
  googleAccessToken: string | null;
  settings: UserSettings;
  projects: WritingProject[];
  documents: WritingDocument[];
  resources: ResourceItem[];
  ethnographies?: EthnographyNote[];
  initialProjectId?: string;
  focusMode?: boolean;
  onToggleFocusMode?: () => void;
  onExitFocusMode?: () => void;
  onOpenProjectModal?: () => void;
  onConnectWorkspace: (forceConsent?: boolean) => Promise<string | null>;
  onClearWorkspaceToken: () => void;
  onCreateDocument: (input: {
    title: string;
    projectId: string;
    content?: string;
    parentId?: string;
    sortOrder?: number;
  }) => Promise<string>;
  onSaveDocument: (
    documentId: string,
    patch: { title: string; projectId: string; content: string },
    options?: { createAutoBackup?: boolean; logDeltaSession?: boolean }
  ) => Promise<{ loggedWords: number; backedUp: boolean }>;
  onMoveDocumentTab?: (
    documentId: string,
    patch: { parentId?: string; sortOrder?: number; projectId?: string }
  ) => Promise<void>;
  onReorderDocumentTab?: (documentId: string, direction: 'prev' | 'next') => Promise<void>;
  onCreateBackup: (
    docItem: WritingDocument,
    trigger?: BackupTrigger,
    summary?: string
  ) => Promise<void>;
  onBackupAll: () => Promise<number>;
  onListBackups: (documentId: string) => Promise<DocumentBackup[]>;
  onRestoreBackup: (docItem: WritingDocument, backup: DocumentBackup) => Promise<void>;
  onDeleteDocument: (documentId: string) => Promise<void>;
  onSaveResource: (input: {
    projectId: string;
    kind: ResourceKind;
    title: string;
    url: string;
    location: string;
    content: string;
    tags: string[];
    pinned: boolean;
  }) => Promise<void>;
}

export function ManuscriptStudio({
  uid,
  googleAccessToken,
  settings,
  projects,
  documents,
  resources,
  ethnographies = [],
  initialProjectId = '',
  focusMode = false,
  onToggleFocusMode,
  onExitFocusMode,
  onOpenProjectModal,
  onConnectWorkspace,
  onClearWorkspaceToken,
  onCreateDocument,
  onSaveDocument,
  onMoveDocumentTab,
  onReorderDocumentTab,
  onCreateBackup,
  onBackupAll,
  onListBackups,
  onRestoreBackup,
  onDeleteDocument,
  onSaveResource,
}: ManuscriptStudioProps) {
  const [selectedDocId, setSelectedDocId] = useState<string>('');
  const [projectFilter, setProjectFilter] = useState<string>(initialProjectId);
  const [draftTitle, setDraftTitle] = useState('');
  const [draftProjectId, setDraftProjectId] = useState('');
  const [draftContent, setDraftContent] = useState('');
  const [logDeltaOnSave, setLogDeltaOnSave] = useState(true);
  const [saving, setSaving] = useState(false);
  const [saveNotice, setSaveNotice] = useState('');
  const [bulkBackingUp, setBulkBackingUp] = useState(false);
  const [confirmDeleteBranch, setConfirmDeleteBranch] = useState(false);

  // Collapsible tree state (defaults expanded when key is undefined)
  const [collapsedNodes, setCollapsedNodes] = useState<Record<string, boolean>>({});

  // Side drawers
  const [rightPanel, setRightPanel] = useState<'none' | 'backups' | 'resources' | 'gdocs'>('none');
  const [notesTab, setNotesTab] = useState<'resources' | 'ethnography'>('resources');
  const [backups, setBackups] = useState<DocumentBackup[]>([]);
  const [backupsLoading, setBackupsLoading] = useState(false);
  const [previewBackup, setPreviewBackup] = useState<DocumentBackup | null>(null);

  const [draftStyle, setDraftStyle] = useState<DraftTypographyStyle>(() => loadDraftTypography());
  const [readingWpm, setReadingWpm] = useState<number>(() => loadReadingSpeedWpm());
  const [readingPanelOpen, setReadingPanelOpen] = useState(false);

  const autosaveTimerRef = useRef<number | null>(null);
  const textareaRef = useRef<HTMLTextAreaElement | null>(null);

  useEffect(() => {
    if (initialProjectId) {
      setProjectFilter(initialProjectId);
    }
  }, [initialProjectId]);

  const handleChangeDraftStyle = (patch: Partial<DraftTypographyStyle>) => {
    setDraftStyle((prev) => {
      const next = { ...prev, ...patch };
      saveDraftTypography(next);
      return next;
    });
  };

  const handleFormatParagraph = (action: ParagraphBlockAction) => {
    const el = textareaRef.current;
    const start = el ? el.selectionStart : draftContent.length;
    const end = el ? el.selectionEnd : draftContent.length;
    const { nextContent, nextCursorStart, nextCursorEnd } = applyParagraphFormat(
      draftContent,
      start,
      end,
      action
    );
    setDraftContent(nextContent);
    window.requestAnimationFrame(() => {
      if (textareaRef.current) {
        textareaRef.current.focus();
        textareaRef.current.setSelectionRange(nextCursorStart, nextCursorEnd);
      }
    });
  };

  const filteredDocs = useMemo(() => {
    if (!projectFilter) return documents;
    return documents.filter((d) => d.projectId === projectFilter);
  }, [documents, projectFilter]);

  const docTree = useMemo(() => buildDocumentTree(filteredDocs), [filteredDocs]);

  const activeDoc = useMemo(
    () =>
      filteredDocs.find((d) => d.id === selectedDocId) ||
      docTree.roots[0]?.doc ||
      filteredDocs[0] ||
      null,
    [filteredDocs, selectedDocId, docTree.roots]
  );

  const activePath = activeDoc ? docTree.pathMap[activeDoc.id] : undefined;
  const activeNode = activeDoc ? docTree.nodeMap[activeDoc.id] : undefined;
  const activeLevel1Node = activePath?.level1 ? docTree.nodeMap[activePath.level1.id] : undefined;
  const activeLevel2Node = activePath?.level2 ? docTree.nodeMap[activePath.level2.id] : undefined;

  const allowedParentOptions = useMemo(() => {
    if (!activeDoc) return [];
    const scopeDocs = activeDoc.projectId
      ? documents.filter((d) => d.projectId === activeDoc.projectId)
      : documents;
    const scopeTree = buildDocumentTree(scopeDocs);
    return getAllowedParentOptions(activeDoc.id, scopeDocs, scopeTree.nodeMap);
  }, [activeDoc, documents]);

  const activeSiblingMetrics = useMemo(() => {
    if (!activeDoc) return { index: 0, count: 0 };
    const parentId = activeDoc.parentId || '';
    let siblings: DocumentTreeNode[] = [];
    if (!parentId || !docTree.nodeMap[parentId]) {
      siblings = docTree.roots;
    } else {
      siblings = docTree.nodeMap[parentId].children;
    }
    return {
      index: siblings.findIndex((n) => n.doc.id === activeDoc.id),
      count: siblings.length,
    };
  }, [activeDoc, docTree]);

  // Sync editor inputs when switching document
  useEffect(() => {
    setConfirmDeleteBranch(false);
    if (activeDoc) {
      setSelectedDocId(activeDoc.id);
      setDraftTitle(activeDoc.title);
      setDraftProjectId(activeDoc.projectId);
      setDraftContent(activeDoc.content);
      setPreviewBackup(null);
    } else {
      setDraftTitle('');
      setDraftProjectId(projectFilter);
      setDraftContent('');
    }
  }, [activeDoc?.id]);

  // Load backups when drawer opens
  useEffect(() => {
    if (rightPanel !== 'backups' || !activeDoc) return;
    let cancelled = false;
    setBackupsLoading(true);
    void onListBackups(activeDoc.id)
      .then((list) => {
        if (!cancelled) setBackups(list);
      })
      .finally(() => {
        if (!cancelled) setBackupsLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [rightPanel, activeDoc?.id, activeDoc?.backupCount, onListBackups]);

  const liveWords = useMemo(() => countWords(draftContent), [draftContent]);
  const readingTime = useMemo(
    () => computeReadingTime(liveWords, readingWpm),
    [liveWords, readingWpm]
  );
  const isDirty = Boolean(
    activeDoc &&
      (draftTitle !== activeDoc.title ||
        draftProjectId !== activeDoc.projectId ||
        draftContent !== activeDoc.content)
  );
  const wordDelta = activeDoc ? liveWords - activeDoc.wordCount : 0;

  // Escape exits Focus Mode; Cmd/Ctrl+Shift+F toggles Focus Mode
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && focusMode) {
        onExitFocusMode?.();
      } else if ((e.metaKey || e.ctrlKey) && e.shiftKey && e.key.toLowerCase() === 'f') {
        if (activeDoc) {
          e.preventDefault();
          onToggleFocusMode?.();
        }
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [focusMode, activeDoc, onExitFocusMode, onToggleFocusMode]);

  // If active document disappears while in Focus Mode, exit cleanly
  useEffect(() => {
    if (focusMode && !activeDoc) {
      onExitFocusMode?.();
    }
  }, [focusMode, activeDoc, onExitFocusMode]);

  const handleSelectReadingSpeed = (wpm: number) => {
    setReadingWpm(wpm);
    saveReadingSpeedWpm(wpm);
  };

  const linkedResources = useMemo(() => {
    if (!activeDoc) return resources.slice(0, 12);
    return resources.filter(
      (r) => !activeDoc.projectId || r.projectId === activeDoc.projectId || r.pinned
    );
  }, [resources, activeDoc]);

  const linkedEthnographies = useMemo(() => {
    if (!activeDoc) return ethnographies.slice(0, 12);
    return ethnographies.filter(
      (e) => !activeDoc.projectId || e.projectId === activeDoc.projectId || e.pinned
    );
  }, [ethnographies, activeDoc]);

  const handleInsertEthnographyExcerpt = (entry: EthnographyNote) => {
    if (!activeDoc) return;
    const headerParts = [entry.studyName, entry.fieldSite, entry.observedDate].filter(Boolean);
    const header =
      headerParts.length > 0
        ? `[Fieldnote: ${entry.title} — ${headerParts.join(' · ')}]`
        : `[Fieldnote: ${entry.title}]`;
    const body = entry.fieldNotes.trim();
    const snippet = `\n\n${header}\n${body ? `> ${body.replace(/\n/g, '\n> ')}` : ''}\n`;
    const el = textareaRef.current;
    const start = el ? el.selectionStart : draftContent.length;
    const end = el ? el.selectionEnd : draftContent.length;
    const nextContent = `${draftContent.slice(0, start)}${snippet}${draftContent.slice(end)}`.slice(
      0,
      LIMITS.DOC_CONTENT_MAX
    );
    setDraftContent(nextContent);
    setSaveNotice(`Inserted "${entry.title}" into draft`);
    window.setTimeout(() => setSaveNotice(''), 3000);
    window.requestAnimationFrame(() => {
      if (textareaRef.current) {
        textareaRef.current.focus();
        const cursor = Math.min(start + snippet.length, nextContent.length);
        textareaRef.current.setSelectionRange(cursor, cursor);
      }
    });
  };

  const projectMap = useMemo(() => {
    const m: Record<string, WritingProject> = {};
    for (const p of projects) m[p.id] = p;
    return m;
  }, [projects]);

  const handleSave = async (manualTrigger = true) => {
    if (!activeDoc || !isDirty) return;
    setSaving(true);
    try {
      const res = await onSaveDocument(
        activeDoc.id,
        {
          title: draftTitle,
          projectId: draftProjectId,
          content: draftContent,
        },
        {
          createAutoBackup: settings.autoBackupEnabled && manualTrigger,
          logDeltaSession: logDeltaOnSave,
        }
      );
      const parts = ['Synced'];
      if (res.loggedWords > 0) parts.push(`+${res.loggedWords} words logged`);
      if (res.backedUp) parts.push('cloud snapshot created');
      setSaveNotice(parts.join(' · '));
      window.setTimeout(() => setSaveNotice(''), 3500);
    } finally {
      setSaving(false);
    }
  };

  const handleSelectDocument = async (targetDocId: string) => {
    if (!targetDocId || targetDocId === activeDoc?.id) return;
    if (autosaveTimerRef.current) {
      window.clearTimeout(autosaveTimerRef.current);
      autosaveTimerRef.current = null;
    }
    if (activeDoc && isDirty) {
      await handleSave(false);
    }
    setSelectedDocId(targetDocId);
  };

  // Debounced auto-save after 2.5 seconds of inactivity (no writes on keystroke)
  useEffect(() => {
    if (!activeDoc || !isDirty) return;
    if (autosaveTimerRef.current) window.clearTimeout(autosaveTimerRef.current);
    autosaveTimerRef.current = window.setTimeout(() => {
      void handleSave(false);
    }, 2500);
    return () => {
      if (autosaveTimerRef.current) window.clearTimeout(autosaveTimerRef.current);
    };
  }, [draftTitle, draftProjectId, draftContent, activeDoc?.id]);

  const handleCreateTab = async (parentId = '', level: 1 | 2 | 3 = 1) => {
    if (autosaveTimerRef.current) {
      window.clearTimeout(autosaveTimerRef.current);
      autosaveTimerRef.current = null;
    }
    if (activeDoc && isDirty) {
      await handleSave(false);
    }

    const parentDoc = parentId ? documents.find((d) => d.id === parentId) : undefined;
    const siblingCount = documents.filter((d) => (d.parentId || '') === parentId).length;
    const defaultTitle =
      level === 1
        ? `Tab ${siblingCount + 1}`
        : level === 2
        ? `Sub-tab ${siblingCount + 1}`
        : `Section ${siblingCount + 1}`;

    const createdId = await onCreateDocument({
      title: defaultTitle,
      projectId: parentDoc?.projectId ?? projectFilter,
      content: '',
      parentId,
    });
    if (createdId) {
      if (parentId) {
        setCollapsedNodes((prev) => ({ ...prev, [parentId]: false }));
      }
      setSelectedDocId(createdId);
      setRightPanel('none');
    }
  };

  const handleChangeParentTab = async (newParentId: string) => {
    if (!activeDoc || !onMoveDocumentTab) return;
    if (isDirty) {
      await handleSave(false);
    }
    await onMoveDocumentTab(activeDoc.id, { parentId: newParentId });
    if (newParentId) {
      setCollapsedNodes((prev) => ({ ...prev, [newParentId]: false }));
    }
    setSaveNotice(newParentId ? 'Moved under parent tab' : 'Promoted to Level 1 tab');
    window.setTimeout(() => setSaveNotice(''), 3000);
  };

  const handleDeleteCurrentDoc = async () => {
    if (!activeDoc) return;
    const descendantCount = activeNode?.descendantCount ?? 0;
    if (descendantCount > 0 && !confirmDeleteBranch) {
      setConfirmDeleteBranch(true);
      return;
    }
    const deletingId = activeDoc.id;
    const fallbackParentId = activeDoc.parentId || '';
    setConfirmDeleteBranch(false);
    await onDeleteDocument(deletingId);
    if (fallbackParentId && documents.some((d) => d.id === fallbackParentId)) {
      setSelectedDocId(fallbackParentId);
    } else {
      setSelectedDocId('');
    }
  };

  const handleManualBackup = async () => {
    if (!activeDoc) return;
    if (isDirty) {
      await handleSave(false);
    }
    await onCreateBackup(
      {
        ...activeDoc,
        title: draftTitle || activeDoc.title,
        content: draftContent,
        wordCount: liveWords,
      },
      'manual'
    );
    const updated = await onListBackups(activeDoc.id);
    setBackups(updated);
    setRightPanel('backups');
    setSaveNotice('Manual cloud snapshot saved');
    window.setTimeout(() => setSaveNotice(''), 3000);
  };

  const handleBackupAll = async () => {
    setBulkBackingUp(true);
    try {
      const count = await onBackupAll();
      setSaveNotice(`Backed up ${count} documents to cloud`);
      window.setTimeout(() => setSaveNotice(''), 3500);
    } finally {
      setBulkBackingUp(false);
    }
  };

  const handleDownloadMarkdown = (title: string, content: string) => {
    const slug = (title || 'manuscript')
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-|-$/g, '');
    const blob = new Blob([`# ${title}\n\n${content}`], {
      type: 'text/markdown;charset=utf-8',
    });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `${slug || 'manuscript'}.md`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const handleRestore = async (backup: DocumentBackup) => {
    if (!activeDoc) return;
    await onRestoreBackup(activeDoc, backup);
    setDraftTitle(backup.title);
    setDraftContent(backup.content);
    setPreviewBackup(null);
    const updated = await onListBackups(activeDoc.id);
    setBackups(updated);
    setSaveNotice(`Restored snapshot from ${formatNumber(backup.wordCount)} words`);
    window.setTimeout(() => setSaveNotice(''), 3500);
  };

  const toggleNodeExpanded = (nodeId: string) => {
    setCollapsedNodes((prev) => ({
      ...prev,
      [nodeId]: !(prev[nodeId] ?? false),
    }));
  };

  const renderTreeNodes = (nodes: DocumentTreeNode[], depth: number) =>
    nodes.map((node) => {
      const selected = activeDoc?.id === node.doc.id;
      const isExpanded = !(collapsedNodes[node.doc.id] ?? false);
      const hasChildren = node.children.length > 0;
      const docReadTime = computeReadingTime(node.doc.wordCount, readingWpm);

      return (
        <div key={node.doc.id} className={depth > 0 ? 'ml-3 pl-2.5 border-l border-zinc-200 dark:border-zinc-800' : ''}>
          <div
            className={`group flex items-start gap-1.5 py-2 px-2 rounded-lg transition-colors ${
              selected
                ? 'bg-blue-50/80 dark:bg-blue-950/40 text-zinc-900 dark:text-zinc-100'
                : 'hover:bg-zinc-50 dark:hover:bg-zinc-900/50 text-zinc-700 dark:text-zinc-300'
            }`}
          >
            {hasChildren ? (
              <button
                type="button"
                onClick={() => toggleNodeExpanded(node.doc.id)}
                title={isExpanded ? 'Collapse sub-tabs' : 'Expand sub-tabs'}
                className="mt-0.5 p-0.5 rounded text-zinc-400 hover:text-zinc-700 dark:hover:text-zinc-200 shrink-0"
              >
                {isExpanded ? (
                  <ChevronDown className="w-3.5 h-3.5" />
                ) : (
                  <ChevronRight className="w-3.5 h-3.5" />
                )}
              </button>
            ) : (
              <span className="w-4.5 shrink-0" />
            )}

            <button
              type="button"
              onClick={() => void handleSelectDocument(node.doc.id)}
              className="flex-1 min-w-0 text-left"
            >
              <div className="flex items-center justify-between gap-2">
                <span
                  className={`truncate ${
                    node.level === 1
                      ? 'text-xs font-semibold'
                      : node.level === 2
                      ? 'text-xs font-medium'
                      : 'text-[11px] font-medium'
                  }`}
                >
                  {node.doc.title}
                </span>
                <span className="font-mono text-[11px] text-zinc-500 dark:text-zinc-400 tabular-nums shrink-0">
                  {formatNumber(node.doc.wordCount)}w
                </span>
              </div>
              <div className="mt-0.5 text-[11px] text-zinc-500 dark:text-zinc-400 truncate tabular-nums">
                <span>L{node.level}</span>
                <span aria-hidden="true"> · </span>
                <span>{docReadTime.compactLabel}</span>
                {node.descendantCount > 0 && (
                  <>
                    <span aria-hidden="true"> · </span>
                    <span>{formatNumber(node.branchWords)}w branch</span>
                  </>
                )}
              </div>
            </button>

            {node.level < 3 && (
              <button
                type="button"
                onClick={() =>
                  void handleCreateTab(node.doc.id, (node.level + 1) as 2 | 3)
                }
                title={`Add Level ${node.level + 1} sub-tab`}
                className="opacity-70 group-hover:opacity-100 p-1 rounded text-zinc-400 hover:text-blue-600 dark:hover:text-blue-400 hover:bg-zinc-200/60 dark:hover:bg-zinc-800 shrink-0 transition-colors"
              >
                <Plus className="w-3 h-3" />
              </button>
            )}
          </div>

          {hasChildren && isExpanded && (
            <div className="mt-0.5 space-y-0.5">{renderTreeNodes(node.children, depth + 1)}</div>
          )}
        </div>
      );
    });

  const isFocused = Boolean(focusMode && activeDoc);

  return (
    <div className={isFocused ? 'w-full' : 'grid grid-cols-1 lg:grid-cols-12 gap-6 items-start'}>
      {/* Left Document Outline Sidebar (hidden in Focus Mode) */}
      {!isFocused && (
        <aside className="lg:col-span-3 border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-[#131720] rounded-xl p-4 space-y-3.5">
          <div className="flex items-center justify-between gap-2">
            <h2 className="font-serif text-base font-semibold text-zinc-900 dark:text-zinc-100">
              Manuscripts
            </h2>
            <span className="font-mono text-[11px] text-zinc-500 dark:text-zinc-400 tabular-nums">
              {filteredDocs.length} {filteredDocs.length === 1 ? 'tab' : 'tabs'}
            </span>
          </div>

          <div className="grid grid-cols-2 gap-2">
            {onOpenProjectModal && (
              <button
                type="button"
                onClick={onOpenProjectModal}
                className="inline-flex items-center justify-center gap-1.5 px-2.5 py-1.5 text-xs font-medium rounded-lg border border-zinc-300 dark:border-zinc-700 text-zinc-700 dark:text-zinc-200 hover:bg-zinc-100 dark:hover:bg-zinc-800 transition-colors whitespace-nowrap"
              >
                <FolderPlus className="w-3.5 h-3.5 shrink-0" />
                <span>New Project</span>
              </button>
            )}
            <button
              type="button"
              onClick={() => void handleCreateTab('', 1)}
              className={`${
                onOpenProjectModal ? '' : 'col-span-2'
              } inline-flex items-center justify-center gap-1.5 px-2.5 py-1.5 text-xs font-medium rounded-lg bg-blue-600 text-white hover:bg-blue-700 transition-colors whitespace-nowrap`}
            >
              <Plus className="w-3.5 h-3.5 shrink-0" />
              <span>New Tab</span>
            </button>
          </div>

          <div>
            <select
              value={projectFilter}
              onChange={(e) => setProjectFilter(e.target.value)}
              className="w-full px-2.5 py-1.5 text-xs rounded-lg border border-zinc-200 dark:border-zinc-700 bg-zinc-50 dark:bg-[#0B0E14] text-zinc-700 dark:text-zinc-200 focus:outline-none focus:ring-2 focus:ring-blue-500"
            >
              <option value="">All Projects ({documents.length})</option>
              {projects.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.title}
                </option>
              ))}
            </select>
          </div>

          {filteredDocs.length === 0 ? (
            <div className="py-8 text-center">
              <p className="text-xs text-zinc-500 dark:text-zinc-400">
                No manuscripts in this view.
              </p>
              <div className="mt-3 flex flex-wrap items-center justify-center gap-2">
                <button
                  type="button"
                  onClick={() => void handleCreateTab('', 1)}
                  className="px-3 py-1.5 text-xs font-medium rounded-lg border border-zinc-300 dark:border-zinc-700 text-zinc-700 dark:text-zinc-200 hover:bg-zinc-100 dark:hover:bg-zinc-800 transition-colors"
                >
                  Create Tab
                </button>
              </div>
            </div>
          ) : (
            <div className="space-y-0.5 max-h-[460px] overflow-y-auto pr-0.5">
              {renderTreeNodes(docTree.roots, 0)}
            </div>
          )}

          {documents.length > 0 && (
            <div className="pt-3 border-t border-zinc-100 dark:border-zinc-800">
              <button
                type="button"
                onClick={handleBackupAll}
                disabled={bulkBackingUp}
                className="w-full inline-flex items-center justify-center gap-2 px-3 py-2 text-xs font-medium rounded-lg border border-zinc-300 dark:border-zinc-700 text-zinc-700 dark:text-zinc-200 hover:bg-zinc-100 dark:hover:bg-zinc-800 disabled:opacity-60 transition-colors"
              >
                <Archive className="w-3.5 h-3.5" />
                <span>{bulkBackingUp ? 'Backing up...' : 'Backup All to Cloud'}</span>
              </button>
            </div>
          )}
        </aside>
      )}

      {/* Center Editor Workspace */}
      <section
        className={`${
          isFocused
            ? 'w-full border border-zinc-200/80 dark:border-zinc-800/80 bg-white dark:bg-[#131720] rounded-2xl shadow-sm flex flex-col min-h-[82vh]'
            : `${
                rightPanel === 'none' ? 'lg:col-span-9' : 'lg:col-span-6'
              } border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-[#131720] rounded-xl flex flex-col overflow-hidden`
        }`}
      >
        {!activeDoc ? (
          <div className="p-12 text-center space-y-3">
            <FileText className="w-8 h-8 text-zinc-400 mx-auto" />
            <h3 className="font-serif text-lg font-semibold text-zinc-900 dark:text-zinc-100">
              Select or create a manuscript
            </h3>
            <p className="text-sm text-zinc-500 dark:text-zinc-400 max-w-md mx-auto">
              Organize manuscripts across three tab levels (Parts, Chapters, and Sections) with
              real-time device sync, cloud snapshots, and Google Docs integration.
            </p>
            <div className="pt-2 flex flex-wrap items-center justify-center gap-3">
              <button
                type="button"
                onClick={() => void handleCreateTab('', 1)}
                className="px-4 py-2 text-sm font-medium rounded-lg bg-blue-600 text-white hover:bg-blue-700 transition-colors"
              >
                Create First Manuscript
              </button>
              {onOpenProjectModal && (
                <button
                  type="button"
                  onClick={onOpenProjectModal}
                  className="inline-flex items-center gap-2 px-4 py-2 text-sm font-medium rounded-lg border border-zinc-300 dark:border-zinc-700 text-zinc-700 dark:text-zinc-200 hover:bg-zinc-100 dark:hover:bg-zinc-800 transition-colors"
                >
                  <FolderPlus className="w-4 h-4" />
                  <span>New Project</span>
                </button>
              )}
              <button
                type="button"
                onClick={() =>
                  setRightPanel((prev) => (prev === 'gdocs' ? 'none' : 'gdocs'))
                }
                className="inline-flex items-center gap-2 px-4 py-2 text-sm font-medium rounded-lg border border-zinc-300 dark:border-zinc-700 text-zinc-700 dark:text-zinc-200 hover:bg-zinc-100 dark:hover:bg-zinc-800 transition-colors"
              >
                <GoogleMarkIcon className="w-4 h-4" />
                <span>Import from Google Docs</span>
              </button>
            </div>
          </div>
        ) : (
          <>
            {isFocused ? (
              /* Distraction-Free Focus Mode Top Bar */
              <div className="px-6 sm:px-10 pt-5 pb-3 flex items-center justify-between gap-3 border-b border-zinc-100/70 dark:border-zinc-800/60">
                <div className="text-xs text-zinc-400 dark:text-zinc-500 truncate">
                  {[
                    draftProjectId && projectMap[draftProjectId]?.title,
                    activePath?.level1?.title,
                    activePath?.level2?.title,
                    activePath?.level3?.title,
                    'Focus Mode',
                  ]
                    .filter(Boolean)
                    .join(' · ')}
                </div>
                <div className="flex items-center gap-2 shrink-0">
                  {isDirty && (
                    <button
                      type="button"
                      onClick={() => void handleSave(true)}
                      disabled={saving}
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-lg bg-blue-600 text-white hover:bg-blue-700 disabled:opacity-50 transition-colors whitespace-nowrap"
                    >
                      <Save className="w-3.5 h-3.5" />
                      <span>{saving ? 'Syncing...' : 'Save'}</span>
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={onExitFocusMode}
                    title="Exit Focus Mode (Esc)"
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-lg border border-zinc-200 dark:border-zinc-700 text-zinc-600 dark:text-zinc-300 hover:bg-zinc-100 dark:hover:bg-zinc-800 transition-colors whitespace-nowrap"
                  >
                    <Minimize2 className="w-3.5 h-3.5" />
                    <span>Exit Focus (Esc)</span>
                  </button>
                </div>
              </div>
            ) : (
              <>
                {/* Three-Level Document Tabs & Sub-Tabs Bar */}
                <div className="border-b border-zinc-200 dark:border-zinc-800">
                  {/* Level 1: Primary Manuscript Tabs */}
                  <div className="px-4 pt-2.5 bg-zinc-50/80 dark:bg-[#0B0E14]/70 border-b border-zinc-200 dark:border-zinc-800 flex items-end gap-1 overflow-x-auto">
                    <span className="pb-2 pr-1.5 text-[11px] font-medium text-zinc-400 dark:text-zinc-500 whitespace-nowrap shrink-0">
                      Tabs
                    </span>
                    {docTree.roots.map((rootNode) => {
                      const isBranchActive = activeLevel1Node?.doc.id === rootNode.doc.id;
                      const isExactActive = activeDoc.id === rootNode.doc.id;
                      return (
                        <button
                          key={rootNode.doc.id}
                          type="button"
                          onClick={() => void handleSelectDocument(rootNode.doc.id)}
                          className={`px-3 py-2 text-xs font-medium rounded-t-lg border border-b-0 transition-colors whitespace-nowrap shrink-0 inline-flex items-center gap-1.5 ${
                            isBranchActive
                              ? `bg-white dark:bg-[#131720] border-zinc-200 dark:border-zinc-800 border-t-2 border-t-blue-600 -mb-px ${
                                  isExactActive
                                    ? 'text-zinc-900 dark:text-zinc-100'
                                    : 'text-blue-700 dark:text-blue-300'
                                }`
                              : 'border-transparent text-zinc-600 dark:text-zinc-400 hover:text-zinc-900 dark:hover:text-zinc-100 hover:bg-zinc-100/80 dark:hover:bg-zinc-800/50'
                          }`}
                        >
                          <span className="max-w-[160px] truncate">{rootNode.doc.title}</span>
                          {rootNode.descendantCount > 0 && (
                            <span className="font-mono text-[10px] text-zinc-400 dark:text-zinc-500 tabular-nums">
                              · {rootNode.descendantCount}
                            </span>
                          )}
                        </button>
                      );
                    })}
                    <button
                      type="button"
                      onClick={() => void handleCreateTab('', 1)}
                      title="Create Level 1 document tab"
                      className="mb-1 ml-1 px-2.5 py-1 text-xs font-medium rounded-md text-zinc-500 dark:text-zinc-400 hover:text-blue-600 dark:hover:text-blue-400 hover:bg-zinc-100 dark:hover:bg-zinc-800 transition-colors whitespace-nowrap shrink-0 inline-flex items-center gap-1"
                    >
                      <Plus className="w-3 h-3" />
                      <span>Tab</span>
                    </button>
                  </div>

                  {/* Level 2: Sub-tabs under the active Level 1 Tab */}
                  {activeLevel1Node && (
                    <div className="px-4 py-1.5 bg-white dark:bg-[#131720] border-b border-zinc-100 dark:border-zinc-800/80 flex items-center gap-1.5 overflow-x-auto">
                      <span className="text-[11px] font-medium text-zinc-400 dark:text-zinc-500 whitespace-nowrap shrink-0 pr-1">
                        Sub-tabs
                      </span>
                      {activeLevel1Node.children.map((subNode) => {
                        const isBranchActive = activeLevel2Node?.doc.id === subNode.doc.id;
                        return (
                          <button
                            key={subNode.doc.id}
                            type="button"
                            onClick={() => void handleSelectDocument(subNode.doc.id)}
                            className={`px-2.5 py-1 text-xs font-medium rounded-md border transition-colors whitespace-nowrap shrink-0 inline-flex items-center gap-1.5 ${
                              isBranchActive
                                ? 'bg-blue-50 dark:bg-blue-950/50 border-blue-200 dark:border-blue-800/70 text-blue-700 dark:text-blue-300'
                                : 'border-transparent text-zinc-600 dark:text-zinc-400 hover:bg-zinc-100 dark:hover:bg-zinc-800/70 hover:text-zinc-900 dark:hover:text-zinc-100'
                            }`}
                          >
                            <span className="max-w-[150px] truncate">{subNode.doc.title}</span>
                            {subNode.children.length > 0 && (
                              <span className="font-mono text-[10px] opacity-70 tabular-nums">
                                · {subNode.children.length}
                              </span>
                            )}
                          </button>
                        );
                      })}
                      <button
                        type="button"
                        onClick={() => void handleCreateTab(activeLevel1Node.doc.id, 2)}
                        title={`Add Level 2 sub-tab under "${activeLevel1Node.doc.title}"`}
                        className="px-2 py-1 text-xs font-medium rounded-md text-zinc-500 dark:text-zinc-400 hover:text-blue-600 dark:hover:text-blue-400 hover:bg-zinc-100 dark:hover:bg-zinc-800 transition-colors whitespace-nowrap shrink-0 inline-flex items-center gap-1"
                      >
                        <Plus className="w-3 h-3" />
                        <span>Sub-tab</span>
                      </button>
                    </div>
                  )}

                  {/* Level 3: Nested Sub-tabs under the active Level 2 Sub-tab */}
                  {activeLevel2Node && (
                    <div className="px-4 py-1.5 bg-zinc-50/50 dark:bg-[#0B0E14]/40 flex items-center gap-1.5 overflow-x-auto">
                      <span className="text-[11px] font-medium text-zinc-400 dark:text-zinc-500 whitespace-nowrap shrink-0 pr-1">
                        Nested
                      </span>
                      {activeLevel2Node.children.map((leafNode) => {
                        const isExactActive = activeDoc.id === leafNode.doc.id;
                        return (
                          <button
                            key={leafNode.doc.id}
                            type="button"
                            onClick={() => void handleSelectDocument(leafNode.doc.id)}
                            className={`px-2.5 py-1 text-[11px] font-medium rounded-md border transition-colors whitespace-nowrap shrink-0 ${
                              isExactActive
                                ? 'bg-white dark:bg-[#131720] border-zinc-300 dark:border-zinc-700 text-zinc-900 dark:text-zinc-100 shadow-2xs'
                                : 'border-transparent text-zinc-600 dark:text-zinc-400 hover:bg-zinc-100 dark:hover:bg-zinc-800/70 hover:text-zinc-900 dark:hover:text-zinc-100'
                            }`}
                          >
                            <span className="max-w-[140px] truncate block">
                              {leafNode.doc.title}
                            </span>
                          </button>
                        );
                      })}
                      <button
                        type="button"
                        onClick={() => void handleCreateTab(activeLevel2Node.doc.id, 3)}
                        title={`Add Level 3 nested sub-tab under "${activeLevel2Node.doc.title}"`}
                        className="px-2 py-1 text-[11px] font-medium rounded-md text-zinc-500 dark:text-zinc-400 hover:text-blue-600 dark:hover:text-blue-400 hover:bg-zinc-100 dark:hover:bg-zinc-800 transition-colors whitespace-nowrap shrink-0 inline-flex items-center gap-1"
                      >
                        <Plus className="w-3 h-3" />
                        <span>Nested Sub-tab</span>
                      </button>
                    </div>
                  )}
                </div>

                {/* Editor Toolbar */}
                <div className="px-6 py-3.5 border-b border-zinc-100 dark:border-zinc-800 flex flex-wrap items-center justify-between gap-3">
                  <div className="flex flex-wrap items-center gap-2.5">
                    <select
                      value={draftProjectId}
                      onChange={(e) => setDraftProjectId(e.target.value)}
                      title="Assign manuscript project"
                      className="px-2.5 py-1.5 text-xs rounded-lg border border-zinc-200 dark:border-zinc-700 bg-zinc-50 dark:bg-[#0B0E14] text-zinc-700 dark:text-zinc-200 focus:outline-none focus:ring-2 focus:ring-blue-500"
                    >
                      <option value="">Standalone Draft</option>
                      {projects.map((p) => (
                        <option key={p.id} value={p.id}>
                          {p.title}
                        </option>
                      ))}
                    </select>

                    {onMoveDocumentTab && (
                      <select
                        value={activeDoc.parentId || ''}
                        onChange={(e) => void handleChangeParentTab(e.target.value)}
                        title="Choose tab hierarchy level (up to 3 levels)"
                        className="max-w-[190px] px-2.5 py-1.5 text-xs rounded-lg border border-zinc-200 dark:border-zinc-700 bg-zinc-50 dark:bg-[#0B0E14] text-zinc-700 dark:text-zinc-200 focus:outline-none focus:ring-2 focus:ring-blue-500"
                      >
                        <option value="">Level 1 (Top-level tab)</option>
                        {allowedParentOptions.map((opt) => (
                          <option key={opt.id} value={opt.id}>
                            Under: {opt.label}
                          </option>
                        ))}
                      </select>
                    )}

                    {onReorderDocumentTab && activeSiblingMetrics.count > 1 && (
                      <div className="inline-flex items-center rounded-lg border border-zinc-200 dark:border-zinc-700 overflow-hidden">
                        <button
                          type="button"
                          onClick={() => void onReorderDocumentTab(activeDoc.id, 'prev')}
                          disabled={activeSiblingMetrics.index <= 0}
                          title="Move tab earlier"
                          className="p-1.5 text-zinc-600 dark:text-zinc-300 hover:bg-zinc-100 dark:hover:bg-zinc-800 disabled:opacity-35 transition-colors"
                        >
                          <ChevronLeft className="w-3.5 h-3.5" />
                        </button>
                        <button
                          type="button"
                          onClick={() => void onReorderDocumentTab(activeDoc.id, 'next')}
                          disabled={
                            activeSiblingMetrics.index < 0 ||
                            activeSiblingMetrics.index >= activeSiblingMetrics.count - 1
                          }
                          title="Move tab later"
                          className="p-1.5 border-l border-zinc-200 dark:border-zinc-700 text-zinc-600 dark:text-zinc-300 hover:bg-zinc-100 dark:hover:bg-zinc-800 disabled:opacity-35 transition-colors"
                        >
                          <ChevronRight className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    )}

                    <label className="inline-flex items-center gap-1.5 text-xs text-zinc-600 dark:text-zinc-400 cursor-pointer select-none">
                      <input
                        type="checkbox"
                        checked={logDeltaOnSave}
                        onChange={(e) => setLogDeltaOnSave(e.target.checked)}
                        className="rounded border-zinc-300 text-blue-600 focus:ring-blue-500"
                      />
                      <span>Count new words toward daily goal</span>
                    </label>
                  </div>

                  <div className="flex flex-wrap items-center gap-2">
                    <button
                      type="button"
                      onClick={onToggleFocusMode}
                      title="Enter distraction-free Focus Mode (Ctrl/Cmd+Shift+F)"
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-lg border border-zinc-200 dark:border-zinc-700 text-zinc-700 dark:text-zinc-200 hover:bg-zinc-100 dark:hover:bg-zinc-800 transition-colors whitespace-nowrap"
                    >
                      <Maximize2 className="w-3.5 h-3.5" />
                      <span>Focus Mode</span>
                    </button>

                    <button
                      type="button"
                      onClick={() =>
                        setRightPanel((prev) => (prev === 'gdocs' ? 'none' : 'gdocs'))
                      }
                      className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-lg border transition-colors whitespace-nowrap ${
                        rightPanel === 'gdocs'
                          ? 'border-blue-600 bg-blue-50 dark:bg-blue-950/50 text-blue-700 dark:text-blue-300'
                          : 'border-zinc-200 dark:border-zinc-700 text-zinc-700 dark:text-zinc-200 hover:bg-zinc-100 dark:hover:bg-zinc-800'
                      }`}
                    >
                      <GoogleMarkIcon className="w-3.5 h-3.5" />
                      <span>Google Docs</span>
                    </button>

                    <button
                      type="button"
                      onClick={() =>
                        setRightPanel((prev) => (prev === 'resources' ? 'none' : 'resources'))
                      }
                      className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-lg border transition-colors whitespace-nowrap ${
                        rightPanel === 'resources'
                          ? 'border-blue-600 bg-blue-50 dark:bg-blue-950/50 text-blue-700 dark:text-blue-300'
                          : 'border-zinc-200 dark:border-zinc-700 text-zinc-700 dark:text-zinc-200 hover:bg-zinc-100 dark:hover:bg-zinc-800'
                      }`}
                    >
                      <BookMarked className="w-3.5 h-3.5" />
                      <span className="tabular-nums">
                        Notes ({linkedResources.length + linkedEthnographies.length})
                      </span>
                    </button>

                    <button
                      type="button"
                      onClick={() =>
                        setRightPanel((prev) => (prev === 'backups' ? 'none' : 'backups'))
                      }
                      className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-lg border transition-colors whitespace-nowrap ${
                        rightPanel === 'backups'
                          ? 'border-blue-600 bg-blue-50 dark:bg-blue-950/50 text-blue-700 dark:text-blue-300'
                          : 'border-zinc-200 dark:border-zinc-700 text-zinc-700 dark:text-zinc-200 hover:bg-zinc-100 dark:hover:bg-zinc-800'
                      }`}
                    >
                      <History className="w-3.5 h-3.5" />
                      <span className="tabular-nums">Backups ({activeDoc.backupCount})</span>
                    </button>

                    <button
                      type="button"
                      onClick={handleManualBackup}
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-lg border border-zinc-200 dark:border-zinc-700 text-zinc-700 dark:text-zinc-200 hover:bg-zinc-100 dark:hover:bg-zinc-800 transition-colors whitespace-nowrap"
                    >
                      <Cloud className="w-3.5 h-3.5" />
                      <span>Backup Now</span>
                    </button>

                    <button
                      type="button"
                      onClick={() => handleDownloadMarkdown(draftTitle, draftContent)}
                      className="p-1.5 rounded-lg border border-zinc-200 dark:border-zinc-700 text-zinc-600 dark:text-zinc-300 hover:bg-zinc-100 dark:hover:bg-zinc-800 transition-colors"
                      title="Download Markdown (.md)"
                    >
                      <Download className="w-3.5 h-3.5" />
                    </button>

                    <button
                      type="button"
                      onClick={() => void handleSave(true)}
                      disabled={saving || !isDirty}
                      className="inline-flex items-center gap-1.5 px-3.5 py-1.5 text-xs font-medium rounded-lg bg-blue-600 text-white hover:bg-blue-700 disabled:opacity-50 transition-colors whitespace-nowrap"
                    >
                      <Save className="w-3.5 h-3.5" />
                      <span>{saving ? 'Syncing...' : isDirty ? 'Save & Sync' : 'Synced'}</span>
                    </button>

                    {confirmDeleteBranch ? (
                      <div className="inline-flex items-center gap-1.5 pl-1">
                        <button
                          type="button"
                          onClick={() => void handleDeleteCurrentDoc()}
                          className="px-2.5 py-1 text-xs font-medium rounded-md bg-red-600 text-white hover:bg-red-700 transition-colors whitespace-nowrap"
                        >
                          Delete +{activeNode?.descendantCount ?? 0} sub-tabs
                        </button>
                        <button
                          type="button"
                          onClick={() => setConfirmDeleteBranch(false)}
                          className="px-2 py-1 text-xs text-zinc-500 hover:text-zinc-800 dark:hover:text-zinc-200"
                        >
                          Cancel
                        </button>
                      </div>
                    ) : (
                      <button
                        type="button"
                        onClick={() => void handleDeleteCurrentDoc()}
                        className="p-1.5 rounded-lg text-zinc-400 hover:text-red-600 dark:hover:text-red-400 hover:bg-zinc-100 dark:hover:bg-zinc-800 transition-colors"
                        title="Delete manuscript tab"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    )}
                  </div>
                </div>

                {/* Draft Typography & Paragraph Formatting Toolbar */}
                <DraftFormatBar
                  styleState={draftStyle}
                  onChangeStyle={handleChangeDraftStyle}
                  onFormatParagraph={handleFormatParagraph}
                  allowParagraphEdits
                />
              </>
            )}

            {/* Writing Surface */}
            <div className={isFocused ? 'flex-1 p-6 sm:p-12 space-y-6' : 'p-6 sm:p-8 space-y-4'}>
              <div
                className={
                  draftStyle.paragraphSpacing || isFocused
                    ? 'max-w-[65ch] mx-auto space-y-4'
                    : 'space-y-4'
                }
              >
                {!isFocused && activePath && (
                  <div className="flex flex-wrap items-center gap-1.5 text-xs text-zinc-500 dark:text-zinc-400 tabular-nums">
                    <span>Level {activePath.level}</span>
                    {activePath.level1 && (
                      <>
                        <span aria-hidden="true">·</span>
                        <button
                          type="button"
                          onClick={() => void handleSelectDocument(activePath.level1!.id)}
                          className={`hover:text-zinc-900 dark:hover:text-zinc-100 transition-colors ${
                            activePath.level === 1
                              ? 'text-zinc-800 dark:text-zinc-200 font-medium'
                              : ''
                          }`}
                        >
                          {activePath.level1.title}
                        </button>
                      </>
                    )}
                    {activePath.level2 && (
                      <>
                        <span aria-hidden="true">/</span>
                        <button
                          type="button"
                          onClick={() => void handleSelectDocument(activePath.level2!.id)}
                          className={`hover:text-zinc-900 dark:hover:text-zinc-100 transition-colors ${
                            activePath.level === 2
                              ? 'text-zinc-800 dark:text-zinc-200 font-medium'
                              : ''
                          }`}
                        >
                          {activePath.level2.title}
                        </button>
                      </>
                    )}
                    {activePath.level3 && (
                      <>
                        <span aria-hidden="true">/</span>
                        <span className="text-zinc-800 dark:text-zinc-200 font-medium">
                          {activePath.level3.title}
                        </span>
                      </>
                    )}
                    {activeNode && activeNode.descendantCount > 0 && (
                      <>
                        <span aria-hidden="true">·</span>
                        <span>
                          {formatNumber(activeNode.branchWords)} branch words
                        </span>
                      </>
                    )}
                  </div>
                )}

                <input
                  type="text"
                  maxLength={LIMITS.DOC_TITLE_MAX}
                  value={draftTitle}
                  onChange={(e) => setDraftTitle(e.target.value)}
                  placeholder="Manuscript title..."
                  className={`w-full text-2xl sm:text-3xl font-semibold bg-transparent text-zinc-900 dark:text-zinc-50 placeholder:text-zinc-400 focus:outline-none ${getDraftTitleFontClass(
                    draftStyle.fontId
                  )}`}
                />

                <textarea
                  ref={textareaRef}
                  value={draftContent}
                  onChange={(e) => setDraftContent(e.target.value)}
                  maxLength={LIMITS.DOC_CONTENT_MAX}
                  rows={isFocused ? 22 : 18}
                  placeholder="Begin drafting here. Live word counts sync across devices and can automatically log to your daily progress..."
                  className={`w-full block resize-y bg-transparent text-zinc-800 dark:text-zinc-200 placeholder:text-zinc-400 focus:outline-none ${
                    isFocused ? 'min-h-[58vh]' : ''
                  } ${getDraftEditorClasses(draftStyle)}`}
                />
              </div>
            </div>

            {/* Editor Status Footer with Interactive Reading Time Details */}
            <div className="relative px-6 py-3.5 border-t border-zinc-100 dark:border-zinc-800 flex flex-wrap items-center justify-between gap-3 text-xs text-zinc-500 dark:text-zinc-400">
              <div className="flex flex-wrap items-center gap-3 font-mono tabular-nums">
                <span>{formatNumber(liveWords)} words</span>
                <span aria-hidden="true">·</span>
                <button
                  type="button"
                  onClick={() => setReadingPanelOpen((prev) => !prev)}
                  title="Configure reading speed and view reading & pacing details"
                  className="inline-flex items-center gap-1.5 text-zinc-600 dark:text-zinc-300 hover:text-blue-600 dark:hover:text-blue-400 transition-colors"
                >
                  <Clock className="w-3.5 h-3.5" />
                  <span>{readingTime.compactLabel}</span>
                </button>
                {wordDelta !== 0 && (
                  <>
                    <span aria-hidden="true">·</span>
                    <span className={wordDelta > 0 ? 'text-emerald-600 dark:text-emerald-400' : ''}>
                      {wordDelta > 0 ? `+${wordDelta}` : wordDelta} unsaved delta
                    </span>
                  </>
                )}
              </div>
              <div className="text-xs">
                {saveNotice ? (
                  <span className="text-emerald-600 dark:text-emerald-400 font-medium">
                    {saveNotice}
                  </span>
                ) : isFocused ? (
                  <span>{saving ? 'Syncing...' : isDirty ? 'Unsaved changes' : 'Synced'}</span>
                ) : (
                  <span>Last backup: {formatTimestampMs(activeDoc.lastBackupAtMs)}</span>
                )}
              </div>

              {readingPanelOpen && (
                <div className="absolute left-6 bottom-12 z-30 w-80 max-w-[calc(100vw-3rem)] rounded-xl border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-[#131720] shadow-lg p-4 space-y-3 text-xs">
                  <div className="flex items-center justify-between pb-2 border-b border-zinc-100 dark:border-zinc-800">
                    <span className="font-serif text-sm font-semibold text-zinc-900 dark:text-zinc-100">
                      Reading Time &amp; Pacing
                    </span>
                    <button
                      type="button"
                      onClick={() => setReadingPanelOpen(false)}
                      className="p-1 rounded text-zinc-400 hover:text-zinc-700 dark:hover:text-zinc-200"
                    >
                      <X className="w-3.5 h-3.5" />
                    </button>
                  </div>

                  <div className="grid grid-cols-2 gap-2.5 font-mono tabular-nums">
                    <div>
                      <p className="text-[11px] font-sans text-zinc-500 dark:text-zinc-400">
                        Silent Read ({readingTime.wpm} wpm)
                      </p>
                      <p className="text-sm font-semibold text-zinc-900 dark:text-zinc-100">
                        {readingTime.detailedLabel}
                      </p>
                    </div>
                    <div>
                      <p className="text-[11px] font-sans text-zinc-500 dark:text-zinc-400">
                        Read Aloud (135 wpm)
                      </p>
                      <p className="text-sm font-semibold text-zinc-900 dark:text-zinc-100">
                        {readingTime.spokenLabel}
                      </p>
                    </div>
                    <div>
                      <p className="text-[11px] font-sans text-zinc-500 dark:text-zinc-400">
                        Est. Print Pages
                      </p>
                      <p className="text-sm font-semibold text-zinc-900 dark:text-zinc-100">
                        {formatNumber(readingTime.estimatedPages)}{' '}
                        {readingTime.estimatedPages === 1 ? 'page' : 'pages'}
                      </p>
                    </div>
                    <div>
                      <p className="text-[11px] font-sans text-zinc-500 dark:text-zinc-400">
                        Characters
                      </p>
                      <p className="text-sm font-semibold text-zinc-900 dark:text-zinc-100">
                        {formatNumber(draftContent.length)}
                      </p>
                    </div>
                  </div>

                  <div className="pt-2 border-t border-zinc-100 dark:border-zinc-800 space-y-1.5">
                    <p className="text-[11px] font-medium text-zinc-600 dark:text-zinc-400">
                      Reading Speed Preset
                    </p>
                    <div className="grid grid-cols-3 gap-1.5">
                      {READING_SPEED_PRESETS.map((preset) => {
                        const active = readingWpm === preset.wpm;
                        return (
                          <button
                            key={preset.id}
                            type="button"
                            onClick={() => handleSelectReadingSpeed(preset.wpm)}
                            className={`px-2 py-1.5 text-[11px] font-medium rounded-md border transition-colors ${
                              active
                                ? 'border-blue-600 bg-blue-50 dark:bg-blue-950/50 text-blue-700 dark:text-blue-300'
                                : 'border-zinc-200 dark:border-zinc-700 text-zinc-600 dark:text-zinc-300 hover:bg-zinc-50 dark:hover:bg-zinc-800'
                            }`}
                          >
                            {preset.wpm} wpm
                          </button>
                        );
                      })}
                    </div>
                  </div>
                </div>
              )}
            </div>
          </>
        )}
      </section>

      {/* Right Context Drawer: Cloud Backups OR Linked Resources OR Google Docs (hidden in Focus Mode) */}
      {!isFocused && rightPanel !== 'none' && (activeDoc || rightPanel === 'gdocs') && (
        <aside className="lg:col-span-3 border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-[#131720] rounded-xl p-5 space-y-4">
          <div className="flex items-center justify-between pb-3 border-b border-zinc-100 dark:border-zinc-800">
            <h3 className="font-serif text-base font-semibold text-zinc-900 dark:text-zinc-100">
              {rightPanel === 'backups'
                ? 'Cloud Backups'
                : rightPanel === 'gdocs'
                ? 'Google Docs'
                : 'Notes & Fieldwork'}
            </h3>
            <button
              type="button"
              onClick={() => setRightPanel('none')}
              className="p-1 rounded-md text-zinc-500 hover:bg-zinc-100 dark:hover:bg-zinc-800 transition-colors"
            >
              <X className="w-4 h-4" />
            </button>
          </div>

          {rightPanel === 'gdocs' ? (
            <GoogleDocsPanel
              uid={uid}
              googleAccessToken={googleAccessToken}
              activeDoc={activeDoc}
              draftTitle={draftTitle}
              draftProjectId={draftProjectId}
              draftContent={draftContent}
              liveWords={liveWords}
              onConnectWorkspace={onConnectWorkspace}
              onClearWorkspaceToken={onClearWorkspaceToken}
              onCreateDocument={onCreateDocument}
              onApplyGoogleDocToActiveDraft={async (newTitle, newContent) => {
                if (!activeDoc) return;
                setDraftTitle(newTitle);
                setDraftContent(newContent);
                await onSaveDocument(
                  activeDoc.id,
                  {
                    title: newTitle,
                    projectId: draftProjectId,
                    content: newContent,
                  },
                  {
                    createAutoBackup: true,
                    logDeltaSession: logDeltaOnSave,
                  }
                );
              }}
              onSelectDocument={(id) => setSelectedDocId(id)}
              onSaveResource={onSaveResource}
              onNotify={(msg) => {
                setSaveNotice(msg);
                window.setTimeout(() => setSaveNotice(''), 4000);
              }}
            />
          ) : rightPanel === 'backups' && activeDoc ? (
            <div className="space-y-3">
              <button
                type="button"
                onClick={handleManualBackup}
                className="w-full inline-flex items-center justify-center gap-1.5 px-3 py-2 text-xs font-medium rounded-lg bg-blue-600 text-white hover:bg-blue-700 transition-colors"
              >
                <Cloud className="w-3.5 h-3.5" />
                <span>Create Cloud Snapshot</span>
              </button>

              {backupsLoading ? (
                <p className="text-xs text-zinc-500 dark:text-zinc-400 py-4 text-center">
                  Loading snapshots...
                </p>
              ) : backups.length === 0 ? (
                <p className="text-xs text-zinc-500 dark:text-zinc-400 py-4 text-center">
                  No cloud snapshots yet. Click above to archive the current version.
                </p>
              ) : (
                <div className="divide-y divide-zinc-100 dark:divide-zinc-800 max-h-[420px] overflow-y-auto">
                  {backups.map((b) => {
                    const createdLabel = b.createdAt?.toDate
                      ? b.createdAt.toDate().toLocaleString('en-US', {
                          month: 'short',
                          day: 'numeric',
                          hour: 'numeric',
                          minute: '2-digit',
                        })
                      : 'Just now';

                    return (
                      <div key={b.id} className="py-3 space-y-2">
                        <div className="flex items-start justify-between gap-2">
                          <div className="min-w-0">
                            <p className="text-xs font-medium text-zinc-900 dark:text-zinc-100 truncate">
                              {b.title}
                            </p>
                            <p className="text-[11px] text-zinc-500 dark:text-zinc-400 tabular-nums">
                              {createdLabel} · {formatNumber(b.wordCount)} words · {b.trigger}
                            </p>
                          </div>
                        </div>

                        <div className="flex items-center gap-2">
                          <button
                            type="button"
                            onClick={() =>
                              setPreviewBackup((prev) => (prev?.id === b.id ? null : b))
                            }
                            className="text-xs font-medium text-blue-600 dark:text-blue-400 hover:underline"
                          >
                            {previewBackup?.id === b.id ? 'Hide Preview' : 'Preview'}
                          </button>
                          <span aria-hidden="true" className="text-zinc-300 dark:text-zinc-700">
                            ·
                          </span>
                          <button
                            type="button"
                            onClick={() => void handleRestore(b)}
                            className="inline-flex items-center gap-1 text-xs font-medium text-zinc-700 dark:text-zinc-300 hover:text-zinc-900 dark:hover:text-white"
                          >
                            <RotateCcw className="w-3 h-3" />
                            <span>Restore</span>
                          </button>
                          <span aria-hidden="true" className="text-zinc-300 dark:text-zinc-700">
                            ·
                          </span>
                          <button
                            type="button"
                            onClick={() => handleDownloadMarkdown(b.title, b.content)}
                            className="text-xs font-medium text-zinc-500 hover:text-zinc-900 dark:hover:text-zinc-100"
                          >
                            .md
                          </button>
                        </div>

                        {previewBackup?.id === b.id && (
                          <div className="mt-2 p-2.5 rounded-lg border border-zinc-200 dark:border-zinc-800 bg-zinc-50 dark:bg-[#0B0E14] text-xs text-zinc-700 dark:text-zinc-300 max-h-36 overflow-y-auto whitespace-pre-wrap">
                            {b.content || '(Empty document)'}
                          </div>
                        )}
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          ) : (
            <div className="space-y-3">
              <div className="grid grid-cols-2 gap-1 p-1 rounded-lg bg-zinc-100 dark:bg-[#0B0E14] border border-zinc-200 dark:border-zinc-800">
                <button
                  type="button"
                  onClick={() => setNotesTab('resources')}
                  className={`px-2.5 py-1.5 text-xs font-medium rounded-md transition-colors tabular-nums ${
                    notesTab === 'resources'
                      ? 'bg-white dark:bg-[#131720] text-zinc-900 dark:text-zinc-100 shadow-xs'
                      : 'text-zinc-500 dark:text-zinc-400 hover:text-zinc-900 dark:hover:text-zinc-200'
                  }`}
                >
                  Resources ({linkedResources.length})
                </button>
                <button
                  type="button"
                  onClick={() => setNotesTab('ethnography')}
                  className={`px-2.5 py-1.5 text-xs font-medium rounded-md transition-colors tabular-nums ${
                    notesTab === 'ethnography'
                      ? 'bg-white dark:bg-[#131720] text-zinc-900 dark:text-zinc-100 shadow-xs'
                      : 'text-zinc-500 dark:text-zinc-400 hover:text-zinc-900 dark:hover:text-zinc-200'
                  }`}
                >
                  Ethnography ({linkedEthnographies.length})
                </button>
              </div>

              {notesTab === 'resources' ? (
                <div className="divide-y divide-zinc-100 dark:divide-zinc-800 max-h-[440px] overflow-y-auto">
                  {linkedResources.length === 0 ? (
                    <p className="text-xs text-zinc-500 dark:text-zinc-400 py-4 text-center">
                      No resources or notes saved yet. Add links and offline references in the
                      Resources tab.
                    </p>
                  ) : (
                    linkedResources.map((item) => {
                      const safeUrl = sanitizeExternalUrl(item.url);
                      return (
                        <div key={item.id} className="py-3 space-y-1.5">
                          <div className="flex items-start justify-between gap-2">
                            <p className="text-xs font-semibold text-zinc-900 dark:text-zinc-100">
                              {item.title}
                            </p>
                            <span className="text-[10px] uppercase tracking-wide text-zinc-500 dark:text-zinc-400 shrink-0">
                              {item.kind}
                            </span>
                          </div>
                          {item.kind === 'online' && safeUrl && (
                            <a
                              href={safeUrl}
                              target="_blank"
                              rel="noopener noreferrer"
                              className="inline-flex items-center gap-1 text-xs text-blue-600 dark:text-blue-400 hover:underline break-all"
                            >
                              <ExternalLink className="w-3 h-3 shrink-0" />
                              <span>Open Link</span>
                            </a>
                          )}
                          {item.kind === 'offline' && item.location && (
                            <p className="inline-flex items-start gap-1 text-[11px] font-mono text-zinc-600 dark:text-zinc-400">
                              <HardDrive className="w-3 h-3 mt-0.5 shrink-0" />
                              <span>{item.location}</span>
                            </p>
                          )}
                          {item.content && (
                            <p className="text-xs text-zinc-600 dark:text-zinc-400 line-clamp-3 whitespace-pre-wrap">
                              {item.content}
                            </p>
                          )}
                        </div>
                      );
                    })
                  )}
                </div>
              ) : (
                <div className="divide-y divide-zinc-100 dark:divide-zinc-800 max-h-[440px] overflow-y-auto">
                  {linkedEthnographies.length === 0 ? (
                    <p className="text-xs text-zinc-500 dark:text-zinc-400 py-4 text-center">
                      No ethnographic fieldnotes linked yet. Record observations, interviews, and
                      memos in the Ethnography tab.
                    </p>
                  ) : (
                    linkedEthnographies.map((entry) => (
                      <div key={entry.id} className="py-3 space-y-1.5">
                        <div className="flex items-start justify-between gap-2">
                          <p className="text-xs font-semibold text-zinc-900 dark:text-zinc-100">
                            {entry.title}
                          </p>
                          <span className="text-[10px] uppercase tracking-wide text-zinc-500 dark:text-zinc-400 shrink-0">
                            {entry.method}
                          </span>
                        </div>
                        <p className="text-[11px] text-zinc-500 dark:text-zinc-400 tabular-nums">
                          <span className="inline-flex items-center gap-1">
                            <Compass className="w-3 h-3 shrink-0" />
                            <span>{entry.studyName}</span>
                          </span>
                          {entry.observedDate && (
                            <>
                              <span aria-hidden="true"> · </span>
                              <span>{entry.observedDate}</span>
                            </>
                          )}
                        </p>
                        {entry.fieldSite && (
                          <p className="inline-flex items-center gap-1 text-[11px] text-zinc-600 dark:text-zinc-400">
                            <MapPin className="w-3 h-3 shrink-0" />
                            <span>{entry.fieldSite}</span>
                          </p>
                        )}
                        {entry.fieldNotes && (
                          <p className="text-xs text-zinc-600 dark:text-zinc-400 line-clamp-3 whitespace-pre-wrap">
                            {entry.fieldNotes}
                          </p>
                        )}
                        <div className="pt-1 flex items-center gap-2">
                          <button
                            type="button"
                            onClick={() => handleInsertEthnographyExcerpt(entry)}
                            className="inline-flex items-center gap-1 text-xs font-medium text-blue-600 dark:text-blue-400 hover:underline"
                          >
                            <Copy className="w-3 h-3" />
                            <span>Insert into draft</span>
                          </button>
                        </div>
                      </div>
                    ))
                  )}
                </div>
              )}
            </div>
          )}
        </aside>
      )}
    </div>
  );
}
