import {
  AlertTriangle,
  BookmarkPlus,
  Download,
  ExternalLink,
  FilePlus2,
  Link2,
  RefreshCw,
  Search,
  Trash2,
  Unlink,
  Upload,
} from 'lucide-react';
import { useCallback, useEffect, useState } from 'react';
import {
  createGoogleDocFromDraft,
  GoogleWorkspaceAuthError,
  listGoogleDocs,
  readGoogleDoc,
  trashGoogleDoc,
  updateExistingGoogleDoc,
  type GoogleDocSummary,
} from '../lib/googleDocs';
import { formatNumber, formatTimestampMs } from '../lib/writingUtils';
import type { ResourceKind, WritingDocument } from '../types/writing';

export interface LinkedGoogleDocMeta {
  googleDocId: string;
  googleDocTitle: string;
  webViewLink: string;
  lastSyncedAtMs: number;
}

const LINK_STORAGE_PREFIX = 'draftline_gdoc_links_';

export function loadLinkedGoogleDocsMap(uid: string): Record<string, LinkedGoogleDocMeta> {
  if (!uid || typeof window === 'undefined') return {};
  try {
    const raw = window.localStorage.getItem(`${LINK_STORAGE_PREFIX}${uid}`);
    if (!raw) return {};
    return JSON.parse(raw) as Record<string, LinkedGoogleDocMeta>;
  } catch {
    return {};
  }
}

function saveLinkedGoogleDocsMap(uid: string, map: Record<string, LinkedGoogleDocMeta>): void {
  if (!uid || typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(`${LINK_STORAGE_PREFIX}${uid}`, JSON.stringify(map));
  } catch {
    // Ignore storage quota errors
  }
}

export function GoogleMarkIcon({ className = 'w-4 h-4' }: { className?: string }) {
  return (
    <svg aria-hidden="true" viewBox="0 0 24 24" className={`${className} shrink-0`}>
      <path
        fill="#4285F4"
        d="M23.49 12.27c0-.79-.07-1.54-.19-2.27H12v4.51h6.47a5.54 5.54 0 0 1-2.4 3.63v3.01h3.88c2.27-2.09 3.54-5.17 3.54-8.88Z"
      />
      <path
        fill="#34A853"
        d="M12 24c3.24 0 5.95-1.07 7.93-2.91l-3.88-3.01c-1.07.72-2.45 1.15-4.05 1.15-3.11 0-5.75-2.1-6.69-4.93H1.3v3.1A12 12 0 0 0 12 24Z"
      />
      <path
        fill="#FBBC05"
        d="M5.31 14.3a7.2 7.2 0 0 1 0-4.6V6.6H1.3a12 12 0 0 0 0 10.8l4.01-3.1Z"
      />
      <path
        fill="#EA4335"
        d="M12 4.77c1.76 0 3.34.61 4.58 1.8l3.44-3.44C17.95 1.19 15.24 0 12 0A12 12 0 0 0 1.3 6.6l4.01 3.1C6.25 6.87 8.89 4.77 12 4.77Z"
      />
    </svg>
  );
}

type PendingWorkspaceConfirm =
  | {
      kind: 'create_doc';
      title: string;
      wordCount: number;
    }
  | {
      kind: 'overwrite_doc';
      googleDocId: string;
      googleDocTitle: string;
      draftTitle: string;
      wordCount: number;
    }
  | {
      kind: 'pull_into_draft';
      googleDocId: string;
      googleDocTitle: string;
    }
  | {
      kind: 'trash_doc';
      googleDocId: string;
      googleDocTitle: string;
    };

interface GoogleDocsPanelProps {
  uid: string;
  googleAccessToken: string | null;
  activeDoc: WritingDocument | null;
  draftTitle: string;
  draftProjectId: string;
  draftContent: string;
  liveWords: number;
  onConnectWorkspace: (forceConsent?: boolean) => Promise<string | null>;
  onClearWorkspaceToken: () => void;
  onCreateDocument: (input: {
    title: string;
    projectId: string;
    content?: string;
  }) => Promise<string>;
  onApplyGoogleDocToActiveDraft: (title: string, content: string) => Promise<void>;
  onSelectDocument: (docId: string) => void;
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
  onNotify: (msg: string) => void;
}

export function GoogleDocsPanel({
  uid,
  googleAccessToken,
  activeDoc,
  draftTitle,
  draftProjectId,
  draftContent,
  liveWords,
  onConnectWorkspace,
  onClearWorkspaceToken,
  onCreateDocument,
  onApplyGoogleDocToActiveDraft,
  onSelectDocument,
  onSaveResource,
  onNotify,
}: GoogleDocsPanelProps) {
  const [searchQuery, setSearchQuery] = useState('');
  const [docsList, setDocsList] = useState<GoogleDocSummary[]>([]);
  const [loadingList, setLoadingList] = useState(false);
  const [busyAction, setBusyAction] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [linksMap, setLinksMap] = useState<Record<string, LinkedGoogleDocMeta>>(() =>
    loadLinkedGoogleDocsMap(uid)
  );
  const [pendingConfirm, setPendingConfirm] = useState<PendingWorkspaceConfirm | null>(null);

  useEffect(() => {
    setLinksMap(loadLinkedGoogleDocsMap(uid));
  }, [uid]);

  const activeLink = activeDoc ? linksMap[activeDoc.id] || null : null;

  const setActiveLink = (meta: LinkedGoogleDocMeta | null) => {
    if (!activeDoc) return;
    setLinksMap((prev) => {
      const next = { ...prev };
      if (meta) {
        next[activeDoc.id] = meta;
      } else {
        delete next[activeDoc.id];
      }
      saveLinkedGoogleDocsMap(uid, next);
      return next;
    });
  };

  const handleApiError = useCallback(
    (err: unknown) => {
      if (err instanceof GoogleWorkspaceAuthError) {
        onClearWorkspaceToken();
        setErrorMsg(err.message);
        return;
      }
      setErrorMsg(err instanceof Error ? err.message : 'Google Docs request failed.');
    },
    [onClearWorkspaceToken]
  );

  const fetchDocs = useCallback(
    async (queryText = searchQuery) => {
      if (!googleAccessToken) return;
      setLoadingList(true);
      setErrorMsg(null);
      try {
        const files = await listGoogleDocs(googleAccessToken, queryText);
        setDocsList(files);
      } catch (err) {
        handleApiError(err);
      } finally {
        setLoadingList(false);
      }
    },
    [googleAccessToken, searchQuery, handleApiError]
  );

  useEffect(() => {
    if (googleAccessToken) {
      void fetchDocs('');
    } else {
      setDocsList([]);
    }
  }, [googleAccessToken]);

  const handleConnect = async (forceConsent = false) => {
    setErrorMsg(null);
    setBusyAction('connect');
    try {
      const token = await onConnectWorkspace(forceConsent);
      if (!token) {
        setErrorMsg('Authorization succeeded without a Workspace token. Please try again.');
      }
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Could not connect Google Docs.');
    } finally {
      setBusyAction(null);
    }
  };

  const handleImportAsNewDraft = async (gdoc: GoogleDocSummary) => {
    if (!googleAccessToken) return;
    setBusyAction(`import:${gdoc.id}`);
    setErrorMsg(null);
    try {
      const parsed = await readGoogleDoc(googleAccessToken, gdoc.id);
      const newDocId = await onCreateDocument({
        title: parsed.title,
        projectId: draftProjectId,
        content: parsed.content,
      });
      if (newDocId) {
        setLinksMap((prev) => {
          const next = {
            ...prev,
            [newDocId]: {
              googleDocId: parsed.documentId,
              googleDocTitle: parsed.title,
              webViewLink: parsed.webViewLink,
              lastSyncedAtMs: Date.now(),
            },
          };
          saveLinkedGoogleDocsMap(uid, next);
          return next;
        });
        onSelectDocument(newDocId);
        onNotify(`Imported "${parsed.title}" (${formatNumber(parsed.wordCount)} words)`);
      }
    } catch (err) {
      handleApiError(err);
    } finally {
      setBusyAction(null);
    }
  };

  const handleSaveDocAsResource = async (gdoc: GoogleDocSummary) => {
    if (!googleAccessToken) return;
    setBusyAction(`resource:${gdoc.id}`);
    setErrorMsg(null);
    try {
      const parsed = await readGoogleDoc(googleAccessToken, gdoc.id);
      const excerpt = parsed.content.slice(0, 280).trim();
      await onSaveResource({
        projectId: draftProjectId,
        kind: 'online',
        title: parsed.title,
        url: parsed.webViewLink,
        location: '',
        content: excerpt
          ? `Google Doc (${formatNumber(parsed.wordCount)} words):\n${excerpt}${
              parsed.content.length > 280 ? '...' : ''
            }`
          : `Google Doc linked from Drive.`,
        tags: ['google-doc'],
        pinned: true,
      });
      onNotify(`Saved "${parsed.title}" to Resources & Notes`);
    } catch (err) {
      handleApiError(err);
    } finally {
      setBusyAction(null);
    }
  };

  const executeConfirmedAction = async () => {
    if (!pendingConfirm || !googleAccessToken) return;
    const action = pendingConfirm;
    setPendingConfirm(null);
    setErrorMsg(null);

    if (action.kind === 'create_doc') {
      setBusyAction('create_doc');
      try {
        const created = await createGoogleDocFromDraft(
          googleAccessToken,
          action.title,
          draftContent
        );
        setActiveLink({
          googleDocId: created.documentId,
          googleDocTitle: created.title,
          webViewLink: created.webViewLink,
          lastSyncedAtMs: Date.now(),
        });
        onNotify(`Created Google Doc "${created.title}"`);
        await fetchDocs(searchQuery);
      } catch (err) {
        handleApiError(err);
      } finally {
        setBusyAction(null);
      }
      return;
    }

    if (action.kind === 'overwrite_doc') {
      setBusyAction('overwrite_doc');
      try {
        const updated = await updateExistingGoogleDoc(
          googleAccessToken,
          action.googleDocId,
          action.draftTitle,
          draftContent
        );
        setActiveLink({
          googleDocId: updated.documentId,
          googleDocTitle: updated.title,
          webViewLink: updated.webViewLink,
          lastSyncedAtMs: Date.now(),
        });
        onNotify(`Synced "${updated.title}" to Google Docs`);
        await fetchDocs(searchQuery);
      } catch (err) {
        handleApiError(err);
      } finally {
        setBusyAction(null);
      }
      return;
    }

    if (action.kind === 'pull_into_draft') {
      setBusyAction(`pull:${action.googleDocId}`);
      try {
        const parsed = await readGoogleDoc(googleAccessToken, action.googleDocId);
        await onApplyGoogleDocToActiveDraft(parsed.title, parsed.content);
        setActiveLink({
          googleDocId: parsed.documentId,
          googleDocTitle: parsed.title,
          webViewLink: parsed.webViewLink,
          lastSyncedAtMs: Date.now(),
        });
        onNotify(`Pulled "${parsed.title}" (${formatNumber(parsed.wordCount)} words)`);
      } catch (err) {
        handleApiError(err);
      } finally {
        setBusyAction(null);
      }
      return;
    }

    if (action.kind === 'trash_doc') {
      setBusyAction(`trash:${action.googleDocId}`);
      try {
        await trashGoogleDoc(googleAccessToken, action.googleDocId);
        if (activeLink?.googleDocId === action.googleDocId) {
          setActiveLink(null);
        }
        setDocsList((prev) => prev.filter((d) => d.id !== action.googleDocId));
        onNotify(`Moved "${action.googleDocTitle}" to Google Drive Trash`);
      } catch (err) {
        handleApiError(err);
      } finally {
        setBusyAction(null);
      }
    }
  };

  if (!googleAccessToken) {
    return (
      <div className="space-y-4">
        <p className="text-xs text-zinc-600 dark:text-zinc-400 leading-relaxed">
          Connect your Google account to browse Google Docs, import chapters into Draftline, export
          manuscripts to Drive, or sync edits back to an existing Google Doc.
        </p>

        {errorMsg && (
          <p className="text-xs text-red-600 dark:text-red-400 leading-relaxed">{errorMsg}</p>
        )}

        <button
          type="button"
          onClick={() => void handleConnect(false)}
          disabled={busyAction === 'connect'}
          className="w-full inline-flex items-center justify-center gap-2.5 px-3.5 py-2.5 text-xs font-medium rounded-lg border border-zinc-300 dark:border-zinc-700 bg-white dark:bg-[#0B0E14] text-zinc-900 dark:text-zinc-100 hover:bg-zinc-50 dark:hover:bg-zinc-800 disabled:opacity-60 transition-colors"
        >
          <GoogleMarkIcon className="w-4 h-4" />
          <span>{busyAction === 'connect' ? 'Authorizing...' : 'Connect Google Docs'}</span>
        </button>

        <p className="text-[11px] text-zinc-500 dark:text-zinc-400 leading-relaxed">
          Access tokens stay strictly in memory for this session and are cleared when you sign out.
        </p>
      </div>
    );
  }

  return (
    <div className="space-y-4">
      {errorMsg && (
        <div className="p-2.5 rounded-lg border border-red-200 dark:border-red-900/60 bg-red-50/70 dark:bg-red-950/30 text-xs text-red-700 dark:text-red-300 space-y-2">
          <p>{errorMsg}</p>
          <button
            type="button"
            onClick={() => void handleConnect(true)}
            className="text-xs font-medium underline"
          >
            Re-authorize Google Docs
          </button>
        </div>
      )}

      {/* Linked Google Doc Section */}
      {activeDoc && (
        <div className="p-3 rounded-lg border border-zinc-200 dark:border-zinc-800 bg-zinc-50 dark:bg-[#0B0E14] space-y-2.5">
          {activeLink ? (
            <>
              <div className="flex items-start justify-between gap-2">
                <div className="min-w-0">
                  <p className="text-[11px] font-medium uppercase tracking-wide text-zinc-500 dark:text-zinc-400">
                    Linked Google Doc
                  </p>
                  <p className="text-xs font-semibold text-zinc-900 dark:text-zinc-100 truncate mt-0.5">
                    {activeLink.googleDocTitle}
                  </p>
                  <p className="text-[11px] text-zinc-500 dark:text-zinc-400 mt-0.5">
                    Last synced: {formatTimestampMs(activeLink.lastSyncedAtMs)}
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => setActiveLink(null)}
                  title="Unlink Google Doc from this draft"
                  className="p-1 rounded text-zinc-400 hover:text-zinc-700 dark:hover:text-zinc-200"
                >
                  <Unlink className="w-3.5 h-3.5" />
                </button>
              </div>

              <div className="flex flex-wrap items-center gap-2 pt-1">
                <button
                  type="button"
                  disabled={busyAction !== null}
                  onClick={() =>
                    setPendingConfirm({
                      kind: 'overwrite_doc',
                      googleDocId: activeLink.googleDocId,
                      googleDocTitle: activeLink.googleDocTitle,
                      draftTitle: draftTitle || activeDoc.title,
                      wordCount: liveWords,
                    })
                  }
                  className="inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-medium rounded-lg bg-blue-600 text-white hover:bg-blue-700 disabled:opacity-60 transition-colors"
                >
                  <Upload className="w-3 h-3" />
                  <span>{busyAction === 'overwrite_doc' ? 'Syncing...' : 'Push to Google Doc'}</span>
                </button>

                <button
                  type="button"
                  disabled={busyAction !== null}
                  onClick={() =>
                    setPendingConfirm({
                      kind: 'pull_into_draft',
                      googleDocId: activeLink.googleDocId,
                      googleDocTitle: activeLink.googleDocTitle,
                    })
                  }
                  className="inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-medium rounded-lg border border-zinc-300 dark:border-zinc-700 text-zinc-700 dark:text-zinc-200 hover:bg-zinc-100 dark:hover:bg-zinc-800 disabled:opacity-60 transition-colors"
                >
                  <Download className="w-3 h-3" />
                  <span>Pull</span>
                </button>

                <a
                  href={activeLink.webViewLink}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-1 text-xs font-medium text-blue-600 dark:text-blue-400 hover:underline ml-auto"
                >
                  <span>Open</span>
                  <ExternalLink className="w-3 h-3" />
                </a>
              </div>
            </>
          ) : (
            <div className="space-y-2">
              <p className="text-xs text-zinc-600 dark:text-zinc-400">
                Export this draft to a new Google Doc or link one from your Drive below.
              </p>
              <button
                type="button"
                disabled={busyAction !== null}
                onClick={() =>
                  setPendingConfirm({
                    kind: 'create_doc',
                    title: draftTitle || activeDoc.title || 'Untitled Draft',
                    wordCount: liveWords,
                  })
                }
                className="w-full inline-flex items-center justify-center gap-1.5 px-3 py-2 text-xs font-medium rounded-lg bg-blue-600 text-white hover:bg-blue-700 disabled:opacity-60 transition-colors"
              >
                <FilePlus2 className="w-3.5 h-3.5" />
                <span>
                  {busyAction === 'create_doc' ? 'Creating...' : 'Export Draft as New Google Doc'}
                </span>
              </button>
            </div>
          )}
        </div>
      )}

      {/* Browse Google Drive Docs */}
      <div className="space-y-2.5">
        <div className="flex items-center justify-between gap-2">
          <span className="text-xs font-semibold text-zinc-900 dark:text-zinc-100">
            Your Google Docs
          </span>
          <button
            type="button"
            onClick={() => void fetchDocs(searchQuery)}
            disabled={loadingList}
            className="inline-flex items-center gap-1 text-[11px] font-medium text-zinc-500 hover:text-zinc-900 dark:hover:text-zinc-100"
          >
            <RefreshCw className={`w-3 h-3 ${loadingList ? 'animate-spin' : ''}`} />
            <span>Refresh</span>
          </button>
        </div>

        <form
          onSubmit={(e) => {
            e.preventDefault();
            void fetchDocs(searchQuery);
          }}
          className="relative"
        >
          <Search className="w-3.5 h-3.5 text-zinc-400 absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none" />
          <input
            type="search"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder="Search Google Docs..."
            className="w-full pl-8 pr-3 py-1.5 text-xs rounded-lg border border-zinc-200 dark:border-zinc-700 bg-zinc-50 dark:bg-[#0B0E14] text-zinc-900 dark:text-zinc-100 placeholder:text-zinc-400 focus:outline-none focus:ring-2 focus:ring-blue-500"
          />
        </form>

        {loadingList ? (
          <p className="text-xs text-zinc-500 dark:text-zinc-400 py-4 text-center">
            Loading Google Docs...
          </p>
        ) : docsList.length === 0 ? (
          <p className="text-xs text-zinc-500 dark:text-zinc-400 py-4 text-center">
            No matching Google Docs found.
          </p>
        ) : (
          <div className="divide-y divide-zinc-100 dark:divide-zinc-800 max-h-[340px] overflow-y-auto">
            {docsList.map((gdoc) => {
              const modLabel = gdoc.modifiedTime
                ? new Date(gdoc.modifiedTime).toLocaleDateString('en-US', {
                    month: 'short',
                    day: 'numeric',
                  })
                : '';

              return (
                <div key={gdoc.id} className="py-2.5 space-y-1.5">
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <p className="text-xs font-medium text-zinc-900 dark:text-zinc-100 truncate">
                        {gdoc.name}
                      </p>
                      <p className="text-[11px] text-zinc-500 dark:text-zinc-400 truncate">
                        {gdoc.ownerName}
                        {modLabel ? ` · Edited ${modLabel}` : ''}
                      </p>
                    </div>
                    <a
                      href={gdoc.webViewLink}
                      target="_blank"
                      rel="noopener noreferrer"
                      title="Open in Google Docs"
                      className="p-1 text-zinc-400 hover:text-blue-600 dark:hover:text-blue-400 shrink-0"
                    >
                      <ExternalLink className="w-3.5 h-3.5" />
                    </a>
                  </div>

                  <div className="flex flex-wrap items-center gap-2 text-[11px]">
                    <button
                      type="button"
                      disabled={busyAction !== null}
                      onClick={() => void handleImportAsNewDraft(gdoc)}
                      className="font-medium text-blue-600 dark:text-blue-400 hover:underline disabled:opacity-50"
                    >
                      {busyAction === `import:${gdoc.id}` ? 'Importing...' : 'Import New Draft'}
                    </button>
                    {activeDoc && (
                      <>
                        <span aria-hidden="true" className="text-zinc-300 dark:text-zinc-700">
                          ·
                        </span>
                        <button
                          type="button"
                          disabled={busyAction !== null}
                          onClick={() =>
                            setPendingConfirm({
                              kind: 'pull_into_draft',
                              googleDocId: gdoc.id,
                              googleDocTitle: gdoc.name,
                            })
                          }
                          className="inline-flex items-center gap-1 font-medium text-zinc-700 dark:text-zinc-300 hover:text-zinc-900 dark:hover:text-white disabled:opacity-50"
                        >
                          <Link2 className="w-3 h-3" />
                          <span>Link &amp; Pull</span>
                        </button>
                        <span aria-hidden="true" className="text-zinc-300 dark:text-zinc-700">
                          ·
                        </span>
                        <button
                          type="button"
                          disabled={busyAction !== null}
                          onClick={() =>
                            setPendingConfirm({
                              kind: 'overwrite_doc',
                              googleDocId: gdoc.id,
                              googleDocTitle: gdoc.name,
                              draftTitle: draftTitle || activeDoc.title,
                              wordCount: liveWords,
                            })
                          }
                          className="font-medium text-zinc-600 dark:text-zinc-400 hover:text-zinc-900 dark:hover:text-zinc-100 disabled:opacity-50"
                        >
                          Push Here
                        </button>
                      </>
                    )}
                    <span aria-hidden="true" className="text-zinc-300 dark:text-zinc-700">
                      ·
                    </span>
                    <button
                      type="button"
                      disabled={busyAction !== null}
                      onClick={() => void handleSaveDocAsResource(gdoc)}
                      title="Save link to Resources"
                      className="inline-flex items-center gap-0.5 font-medium text-zinc-500 hover:text-zinc-900 dark:hover:text-zinc-100 disabled:opacity-50"
                    >
                      <BookmarkPlus className="w-3 h-3" />
                      <span>Ref</span>
                    </button>
                    <button
                      type="button"
                      disabled={busyAction !== null}
                      onClick={() =>
                        setPendingConfirm({
                          kind: 'trash_doc',
                          googleDocId: gdoc.id,
                          googleDocTitle: gdoc.name,
                        })
                      }
                      title="Move Google Doc to Trash"
                      className="ml-auto p-1 text-zinc-400 hover:text-red-600 dark:hover:text-red-400 disabled:opacity-50"
                    >
                      <Trash2 className="w-3 h-3" />
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>

      {/* Explicit Confirmation Modal for Mutating / Overwriting / Deleting Workspace Calls */}
      {pendingConfirm && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 backdrop-blur-xs p-4">
          <div className="w-full max-w-md rounded-xl border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-[#131720] p-6 space-y-4">
            <div className="flex items-start gap-3">
              <div className="p-2 rounded-lg bg-amber-50 dark:bg-amber-950/50 text-amber-600 dark:text-amber-400 shrink-0">
                <AlertTriangle className="w-4 h-4" />
              </div>
              <div className="space-y-1.5">
                <h3 className="font-serif text-base font-semibold text-zinc-900 dark:text-zinc-100">
                  {pendingConfirm.kind === 'create_doc'
                    ? 'Create Google Doc in Drive?'
                    : pendingConfirm.kind === 'overwrite_doc'
                    ? 'Overwrite Google Doc content?'
                    : pendingConfirm.kind === 'pull_into_draft'
                    ? 'Replace current draft with Google Doc?'
                    : 'Move Google Doc to Trash?'}
                </h3>
                <p className="text-xs text-zinc-600 dark:text-zinc-400 leading-relaxed">
                  {pendingConfirm.kind === 'create_doc' &&
                    `This will create a new Google Doc titled "${pendingConfirm.title}" in your Google Drive with ${formatNumber(
                      pendingConfirm.wordCount
                    )} words from your current draft.`}
                  {pendingConfirm.kind === 'overwrite_doc' &&
                    `This will replace the contents of "${pendingConfirm.googleDocTitle}" in Google Docs with your current Draftline manuscript (${formatNumber(
                      pendingConfirm.wordCount
                    )} words) and update its title to "${pendingConfirm.draftTitle}".`}
                  {pendingConfirm.kind === 'pull_into_draft' &&
                    `This will replace the title and text in your currently open Draftline manuscript with the live contents of "${pendingConfirm.googleDocTitle}" and link the two documents.`}
                  {pendingConfirm.kind === 'trash_doc' &&
                    `This will move "${pendingConfirm.googleDocTitle}" to your Google Drive Trash. You can restore it from Google Drive Trash if needed.`}
                </p>
              </div>
            </div>

            <div className="flex items-center justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setPendingConfirm(null)}
                className="px-3.5 py-2 text-xs font-medium rounded-lg border border-zinc-300 dark:border-zinc-700 text-zinc-700 dark:text-zinc-300 hover:bg-zinc-100 dark:hover:bg-zinc-800 transition-colors"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={() => void executeConfirmedAction()}
                className={`px-3.5 py-2 text-xs font-medium rounded-lg text-white transition-colors ${
                  pendingConfirm.kind === 'trash_doc'
                    ? 'bg-red-600 hover:bg-red-700'
                    : 'bg-blue-600 hover:bg-blue-700'
                }`}
              >
                {pendingConfirm.kind === 'create_doc'
                  ? 'Create Google Doc'
                  : pendingConfirm.kind === 'overwrite_doc'
                  ? 'Confirm & Overwrite'
                  : pendingConfirm.kind === 'pull_into_draft'
                  ? 'Confirm & Replace Draft'
                  : 'Move to Trash'}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
