import {
  Copy,
  ExternalLink,
  FileText,
  Globe,
  HardDrive,
  Pencil,
  Pin,
  Plus,
  Search,
  Trash2,
  X,
} from 'lucide-react';
import { useEffect, useMemo, useState } from 'react';
import {
  GoogleWorkspaceAuthError,
  listGoogleDocs,
  readGoogleDoc,
  type GoogleDocSummary,
} from '../lib/googleDocs';
import { extractDomain, formatNumber, sanitizeExternalUrl } from '../lib/writingUtils';
import { GoogleMarkIcon } from './GoogleDocsPanel';
import {
  LIMITS,
  type ResourceItem,
  type ResourceKind,
  type WritingProject,
} from '../types/writing';

interface ResourcesHubProps {
  googleAccessToken: string | null;
  projects: WritingProject[];
  resources: ResourceItem[];
  onConnectWorkspace: (forceConsent?: boolean) => Promise<string | null>;
  onClearWorkspaceToken: () => void;
  onSaveResource: (input: {
    id?: string;
    projectId: string;
    kind: ResourceKind;
    title: string;
    url: string;
    location: string;
    content: string;
    tags: string[];
    pinned: boolean;
  }) => Promise<void>;
  onTogglePin: (item: ResourceItem) => Promise<void>;
  onDeleteResource: (resourceId: string) => Promise<void>;
}

export function ResourcesHub({
  googleAccessToken,
  projects,
  resources,
  onConnectWorkspace,
  onClearWorkspaceToken,
  onSaveResource,
  onTogglePin,
  onDeleteResource,
}: ResourcesHubProps) {
  const [kindFilter, setKindFilter] = useState<'all' | ResourceKind>('all');
  const [projectFilter, setProjectFilter] = useState<string>('');
  const [searchQuery, setSearchQuery] = useState('');
  const [copiedId, setCopiedId] = useState<string | null>(null);

  // Modal state
  const [modalOpen, setModalOpen] = useState(false);
  const [editingId, setEditingId] = useState<string | undefined>(undefined);
  const [formKind, setFormKind] = useState<ResourceKind>('online');
  const [formProjectId, setFormProjectId] = useState('');
  const [formTitle, setFormTitle] = useState('');
  const [formUrl, setFormUrl] = useState('');
  const [formLocation, setFormLocation] = useState('');
  const [formContent, setFormContent] = useState('');
  const [formTags, setFormTags] = useState('');
  const [formPinned, setFormPinned] = useState(false);
  const [saving, setSaving] = useState(false);

  // Google Docs import modal state
  const [gdocModalOpen, setGdocModalOpen] = useState(false);
  const [gdocSearch, setGdocSearch] = useState('');
  const [gdocList, setGdocList] = useState<GoogleDocSummary[]>([]);
  const [gdocLoading, setGdocLoading] = useState(false);
  const [gdocError, setGdocError] = useState<string | null>(null);
  const [gdocImportingId, setGdocImportingId] = useState<string | null>(null);

  useEffect(() => {
    if (!gdocModalOpen || !googleAccessToken) return;
    let cancelled = false;
    setGdocLoading(true);
    setGdocError(null);
    void listGoogleDocs(googleAccessToken, gdocSearch)
      .then((files) => {
        if (!cancelled) setGdocList(files);
      })
      .catch((err) => {
        if (cancelled) return;
        if (err instanceof GoogleWorkspaceAuthError) {
          onClearWorkspaceToken();
        }
        setGdocError(err instanceof Error ? err.message : 'Could not load Google Docs.');
      })
      .finally(() => {
        if (!cancelled) setGdocLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [gdocModalOpen, googleAccessToken, onClearWorkspaceToken]);

  const projectMap = useMemo(() => {
    const map: Record<string, WritingProject> = {};
    for (const p of projects) map[p.id] = p;
    return map;
  }, [projects]);

  const counts = useMemo(() => {
    return {
      all: resources.length,
      online: resources.filter((r) => r.kind === 'online').length,
      offline: resources.filter((r) => r.kind === 'offline').length,
      note: resources.filter((r) => r.kind === 'note').length,
    };
  }, [resources]);

  const filtered = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return resources.filter((item) => {
      if (kindFilter !== 'all' && item.kind !== kindFilter) return false;
      if (projectFilter && item.projectId !== projectFilter) return false;
      if (!q) return true;
      return (
        item.title.toLowerCase().includes(q) ||
        item.url.toLowerCase().includes(q) ||
        item.location.toLowerCase().includes(q) ||
        item.content.toLowerCase().includes(q) ||
        item.tags.some((t) => t.toLowerCase().includes(q))
      );
    });
  }, [resources, kindFilter, projectFilter, searchQuery]);

  const openCreateModal = (defaultKind: ResourceKind = 'online') => {
    setEditingId(undefined);
    setFormKind(defaultKind);
    setFormProjectId(projectFilter);
    setFormTitle('');
    setFormUrl('');
    setFormLocation('');
    setFormContent('');
    setFormTags('');
    setFormPinned(false);
    setModalOpen(true);
  };

  const openEditModal = (item: ResourceItem) => {
    setEditingId(item.id);
    setFormKind(item.kind);
    setFormProjectId(item.projectId);
    setFormTitle(item.title);
    setFormUrl(item.url);
    setFormLocation(item.location);
    setFormContent(item.content);
    setFormTags(item.tags.join(', '));
    setFormPinned(item.pinned);
    setModalOpen(true);
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!formTitle.trim()) return;
    setSaving(true);
    try {
      const tags = formTags
        .split(',')
        .map((t) => t.trim())
        .filter(Boolean)
        .slice(0, LIMITS.RESOURCE_TAGS_MAX);
      await onSaveResource({
        id: editingId,
        projectId: formProjectId,
        kind: formKind,
        title: formTitle,
        url: formKind === 'online' ? sanitizeExternalUrl(formUrl) || formUrl.trim() : '',
        location: formKind === 'offline' ? formLocation : '',
        content: formContent,
        tags,
        pinned: formPinned,
      });
      setModalOpen(false);
    } finally {
      setSaving(false);
    }
  };

  const handleCopyLocation = async (item: ResourceItem) => {
    const text = item.kind === 'online' ? sanitizeExternalUrl(item.url) || item.url : item.location;
    if (!text) return;
    try {
      await navigator.clipboard.writeText(text);
      setCopiedId(item.id);
      window.setTimeout(() => setCopiedId(null), 2000);
    } catch {
      // Clipboard fallback omitted intentionally
    }
  };

  return (
    <div className="space-y-6">
      {/* Header & Filter Toolbar */}
      <section className="border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-[#131720] rounded-xl p-6 space-y-5">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div>
            <h2 className="font-serif text-xl font-semibold text-zinc-900 dark:text-zinc-100">
              Resources &amp; Research Notes
            </h2>
            <p className="text-xs text-zinc-500 dark:text-zinc-400 mt-1">
              Keep every web link, physical book reference, local file path, and research note
              synced across all devices.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={() => setGdocModalOpen(true)}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium rounded-lg border border-zinc-300 dark:border-zinc-700 text-zinc-700 dark:text-zinc-200 hover:bg-zinc-100 dark:hover:bg-zinc-800 transition-colors whitespace-nowrap"
            >
              <GoogleMarkIcon className="w-3.5 h-3.5" />
              <span>Attach Google Doc</span>
            </button>
            <button
              type="button"
              onClick={() => openCreateModal('online')}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium rounded-lg bg-blue-600 text-white hover:bg-blue-700 transition-colors whitespace-nowrap"
            >
              <Plus className="w-3.5 h-3.5" />
              <span>Add Resource / Note</span>
            </button>
          </div>
        </div>

        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4 pt-2 border-t border-zinc-100 dark:border-zinc-800">
          {/* Interactive Segmented Tabs */}
          <div className="flex flex-wrap items-center gap-1 p-1 bg-zinc-100 dark:bg-zinc-900 rounded-lg border border-zinc-200 dark:border-zinc-800 w-fit">
            {(
              [
                { key: 'all', label: `All (${counts.all})` },
                { key: 'online', label: `Online Links (${counts.online})` },
                { key: 'offline', label: `Offline Sources (${counts.offline})` },
                { key: 'note', label: `Notes (${counts.note})` },
              ] as const
            ).map((tab) => (
              <button
                key={tab.key}
                type="button"
                onClick={() => setKindFilter(tab.key)}
                className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 tabular-nums ${
                  kindFilter === tab.key
                    ? 'bg-white dark:bg-zinc-800 text-zinc-900 dark:text-zinc-100 shadow-xs'
                    : 'text-zinc-600 dark:text-zinc-400 hover:text-zinc-900 dark:hover:text-zinc-100'
                }`}
              >
                {tab.label}
              </button>
            ))}
          </div>

          <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-3">
            <select
              value={projectFilter}
              onChange={(e) => setProjectFilter(e.target.value)}
              className="px-3 py-1.5 text-xs rounded-lg border border-zinc-200 dark:border-zinc-700 bg-zinc-50 dark:bg-[#0B0E14] text-zinc-700 dark:text-zinc-200 focus:outline-none focus:ring-2 focus:ring-blue-500"
            >
              <option value="">All Projects</option>
              {projects.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.title}
                </option>
              ))}
            </select>

            <div className="relative">
              <Search className="w-3.5 h-3.5 text-zinc-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                type="search"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Search links, paths, notes..."
                className="w-full sm:w-64 pl-8 pr-3 py-1.5 text-xs rounded-lg border border-zinc-200 dark:border-zinc-700 bg-zinc-50 dark:bg-[#0B0E14] text-zinc-900 dark:text-zinc-100 placeholder:text-zinc-400 focus:outline-none focus:ring-2 focus:ring-blue-500"
              />
            </div>
          </div>
        </div>
      </section>

      {/* Resources Grid */}
      {filtered.length === 0 ? (
        <section className="border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-[#131720] rounded-xl p-12 text-center space-y-3">
          <p className="text-sm text-zinc-600 dark:text-zinc-400">
            {resources.length === 0
              ? 'No online links, offline references, or research notes saved yet.'
              : 'No resources match your current filter.'}
          </p>
          <div className="flex flex-wrap items-center justify-center gap-2 pt-1">
            <button
              type="button"
              onClick={() => openCreateModal('online')}
              className="px-3.5 py-2 text-xs font-medium rounded-lg bg-blue-600 text-white hover:bg-blue-700 transition-colors"
            >
              Add Online Link
            </button>
            <button
              type="button"
              onClick={() => openCreateModal('offline')}
              className="px-3.5 py-2 text-xs font-medium rounded-lg border border-zinc-300 dark:border-zinc-700 text-zinc-700 dark:text-zinc-200 hover:bg-zinc-100 dark:hover:bg-zinc-800 transition-colors"
            >
              Add Offline Reference
            </button>
            <button
              type="button"
              onClick={() => openCreateModal('note')}
              className="px-3.5 py-2 text-xs font-medium rounded-lg border border-zinc-300 dark:border-zinc-700 text-zinc-700 dark:text-zinc-200 hover:bg-zinc-100 dark:hover:bg-zinc-800 transition-colors"
            >
              Write Research Note
            </button>
          </div>
        </section>
      ) : (
        <section className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
          {filtered.map((item) => {
            const safeUrl = sanitizeExternalUrl(item.url);
            const domain = extractDomain(item.url);
            const kindLabel =
              item.kind === 'online'
                ? 'Online Link'
                : item.kind === 'offline'
                ? 'Offline Source'
                : 'Research Note';

            return (
              <article
                key={item.id}
                className="border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-[#131720] rounded-xl p-5 flex flex-col justify-between gap-4"
              >
                <div className="space-y-2.5">
                  {/* Quiet 1-line unboxed metadata kicker (no pill sandwiches) */}
                  <div className="flex items-center justify-between gap-2">
                    <div className="flex items-center gap-1.5 text-xs text-zinc-500 dark:text-zinc-400 min-w-0">
                      {item.kind === 'online' ? (
                        <Globe className="w-3.5 h-3.5 text-blue-600 dark:text-blue-400 shrink-0" />
                      ) : item.kind === 'offline' ? (
                        <HardDrive className="w-3.5 h-3.5 text-amber-600 dark:text-amber-500 shrink-0" />
                      ) : (
                        <FileText className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-500 shrink-0" />
                      )}
                      <span className="truncate">
                        {kindLabel}
                        {item.projectId && projectMap[item.projectId]
                          ? ` · ${projectMap[item.projectId].title}`
                          : ''}
                      </span>
                    </div>

                    <div className="flex items-center gap-1 shrink-0">
                      <button
                        type="button"
                        onClick={() => void onTogglePin(item)}
                        title={item.pinned ? 'Unpin' : 'Pin to top & editor drawer'}
                        className={`p-1 rounded transition-colors ${
                          item.pinned
                            ? 'text-blue-600 dark:text-blue-400'
                            : 'text-zinc-400 hover:text-zinc-700 dark:hover:text-zinc-200'
                        }`}
                      >
                        <Pin className="w-3.5 h-3.5" />
                      </button>
                      <button
                        type="button"
                        onClick={() => openEditModal(item)}
                        title="Edit resource"
                        className="p-1 rounded text-zinc-400 hover:text-zinc-700 dark:hover:text-zinc-200 transition-colors"
                      >
                        <Pencil className="w-3.5 h-3.5" />
                      </button>
                      <button
                        type="button"
                        onClick={() => void onDeleteResource(item.id)}
                        title="Delete resource"
                        className="p-1 rounded text-zinc-400 hover:text-red-600 dark:hover:text-red-400 transition-colors"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </div>

                  <h3 className="font-serif text-base font-semibold text-zinc-900 dark:text-zinc-100 leading-snug">
                    {item.title}
                  </h3>

                  {item.kind === 'online' && safeUrl && (
                    <div className="flex items-center justify-between gap-2 pt-0.5">
                      <a
                        href={safeUrl}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex items-center gap-1.5 text-xs font-medium text-blue-600 dark:text-blue-400 hover:underline truncate"
                      >
                        <ExternalLink className="w-3.5 h-3.5 shrink-0" />
                        <span className="truncate">{domain || safeUrl}</span>
                      </a>
                      <button
                        type="button"
                        onClick={() => void handleCopyLocation(item)}
                        className="text-[11px] font-medium text-zinc-500 hover:text-zinc-900 dark:hover:text-zinc-100 shrink-0"
                      >
                        {copiedId === item.id ? 'Copied' : 'Copy URL'}
                      </button>
                    </div>
                  )}

                  {item.kind === 'offline' && item.location && (
                    <div className="flex items-start justify-between gap-2 pt-0.5">
                      <p className="font-mono text-xs text-zinc-700 dark:text-zinc-300 break-all">
                        {item.location}
                      </p>
                      <button
                        type="button"
                        onClick={() => void handleCopyLocation(item)}
                        className="inline-flex items-center gap-1 text-[11px] font-medium text-zinc-500 hover:text-zinc-900 dark:hover:text-zinc-100 shrink-0"
                        title="Copy offline location/path"
                      >
                        <Copy className="w-3 h-3" />
                        <span>{copiedId === item.id ? 'Copied' : 'Copy'}</span>
                      </button>
                    </div>
                  )}

                  {item.content && (
                    <p className="text-xs text-zinc-600 dark:text-zinc-400 leading-relaxed whitespace-pre-wrap line-clamp-4">
                      {item.content}
                    </p>
                  )}
                </div>

                {item.tags.length > 0 && (
                  <p className="pt-3 border-t border-zinc-100 dark:border-zinc-800 text-[11px] text-zinc-500 dark:text-zinc-400 truncate">
                    {item.tags.join(' · ')}
                  </p>
                )}
              </article>
            );
          })}
        </section>
      )}

      {/* Create / Edit Resource Modal */}
      {modalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 backdrop-blur-xs p-4">
          <div className="w-full max-w-lg rounded-xl border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-[#131720] p-6 max-h-[90vh] overflow-y-auto">
            <div className="flex items-center justify-between pb-4 border-b border-zinc-100 dark:border-zinc-800">
              <h2 className="font-serif text-lg font-semibold text-zinc-900 dark:text-zinc-100">
                {editingId ? 'Edit Resource or Note' : 'Add Resource or Note'}
              </h2>
              <button
                type="button"
                onClick={() => setModalOpen(false)}
                className="p-1.5 rounded-lg text-zinc-500 hover:bg-zinc-100 dark:hover:bg-zinc-800 transition-colors"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <form onSubmit={handleSave} className="mt-5 space-y-4">
              <div>
                <label className="block text-xs font-medium text-zinc-700 dark:text-zinc-300 mb-1.5">
                  Resource Type
                </label>
                <div className="grid grid-cols-3 gap-2">
                  {(
                    [
                      { key: 'online', label: 'Online Link' },
                      { key: 'offline', label: 'Offline Source' },
                      { key: 'note', label: 'Research Note' },
                    ] as const
                  ).map((opt) => (
                    <button
                      key={opt.key}
                      type="button"
                      onClick={() => setFormKind(opt.key)}
                      className={`py-2 px-3 text-xs font-medium rounded-lg border transition-colors whitespace-nowrap ${
                        formKind === opt.key
                          ? 'border-blue-600 bg-blue-50 dark:bg-blue-950/50 text-blue-700 dark:text-blue-300'
                          : 'border-zinc-200 dark:border-zinc-700 text-zinc-600 dark:text-zinc-300 hover:bg-zinc-50 dark:hover:bg-zinc-800'
                      }`}
                    >
                      {opt.label}
                    </button>
                  ))}
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label className="block text-xs font-medium text-zinc-700 dark:text-zinc-300 mb-1.5">
                    Title
                  </label>
                  <input
                    type="text"
                    required
                    maxLength={LIMITS.RESOURCE_TITLE_MAX}
                    placeholder="e.g. Maritime Archive or Field Notebook #2"
                    value={formTitle}
                    onChange={(e) => setFormTitle(e.target.value)}
                    className="w-full px-3 py-2 text-sm rounded-lg border border-zinc-300 dark:border-zinc-700 bg-white dark:bg-[#0B0E14] text-zinc-900 dark:text-zinc-100 focus:outline-none focus:ring-2 focus:ring-blue-500"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-zinc-700 dark:text-zinc-300 mb-1.5">
                    Linked Project
                  </label>
                  <select
                    value={formProjectId}
                    onChange={(e) => setFormProjectId(e.target.value)}
                    className="w-full px-3 py-2 text-sm rounded-lg border border-zinc-300 dark:border-zinc-700 bg-white dark:bg-[#0B0E14] text-zinc-900 dark:text-zinc-100 focus:outline-none focus:ring-2 focus:ring-blue-500"
                  >
                    <option value="">General Library</option>
                    {projects.map((p) => (
                      <option key={p.id} value={p.id}>
                        {p.title}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              {formKind === 'online' && (
                <div>
                  <label className="block text-xs font-medium text-zinc-700 dark:text-zinc-300 mb-1.5">
                    Web URL
                  </label>
                  <input
                    type="text"
                    required
                    maxLength={LIMITS.RESOURCE_URL_MAX}
                    placeholder="https://example.org/reference"
                    value={formUrl}
                    onChange={(e) => setFormUrl(e.target.value)}
                    className="w-full px-3 py-2 text-sm font-mono rounded-lg border border-zinc-300 dark:border-zinc-700 bg-white dark:bg-[#0B0E14] text-zinc-900 dark:text-zinc-100 focus:outline-none focus:ring-2 focus:ring-blue-500"
                  />
                </div>
              )}

              {formKind === 'offline' && (
                <div>
                  <label className="block text-xs font-medium text-zinc-700 dark:text-zinc-300 mb-1.5">
                    Offline Location / File Path / Call Number
                  </label>
                  <input
                    type="text"
                    required
                    maxLength={LIMITS.RESOURCE_LOCATION_MAX}
                    placeholder="e.g. Bookshelf B · p.142 or ~/Documents/Research/interview.m4a"
                    value={formLocation}
                    onChange={(e) => setFormLocation(e.target.value)}
                    className="w-full px-3 py-2 text-sm font-mono rounded-lg border border-zinc-300 dark:border-zinc-700 bg-white dark:bg-[#0B0E14] text-zinc-900 dark:text-zinc-100 focus:outline-none focus:ring-2 focus:ring-blue-500"
                  />
                </div>
              )}

              <div>
                <label className="block text-xs font-medium text-zinc-700 dark:text-zinc-300 mb-1.5">
                  Notes &amp; Excerpts
                </label>
                <textarea
                  rows={5}
                  maxLength={LIMITS.RESOURCE_CONTENT_MAX}
                  placeholder="Key quotes, page summaries, outlines, or character notes..."
                  value={formContent}
                  onChange={(e) => setFormContent(e.target.value)}
                  className="w-full px-3 py-2 text-sm rounded-lg border border-zinc-300 dark:border-zinc-700 bg-white dark:bg-[#0B0E14] text-zinc-900 dark:text-zinc-100 focus:outline-none focus:ring-2 focus:ring-blue-500"
                />
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 items-center">
                <div>
                  <label className="block text-xs font-medium text-zinc-700 dark:text-zinc-300 mb-1.5">
                    Tags (comma separated)
                  </label>
                  <input
                    type="text"
                    placeholder="research, chapter-2, archive"
                    value={formTags}
                    onChange={(e) => setFormTags(e.target.value)}
                    className="w-full px-3 py-2 text-sm rounded-lg border border-zinc-300 dark:border-zinc-700 bg-white dark:bg-[#0B0E14] text-zinc-900 dark:text-zinc-100 focus:outline-none focus:ring-2 focus:ring-blue-500"
                  />
                </div>

                <label className="inline-flex items-center gap-2 text-xs text-zinc-700 dark:text-zinc-300 pt-5 cursor-pointer select-none">
                  <input
                    type="checkbox"
                    checked={formPinned}
                    onChange={(e) => setFormPinned(e.target.checked)}
                    className="rounded border-zinc-300 text-blue-600 focus:ring-blue-500"
                  />
                  <span>Pin to top &amp; Manuscript Studio drawer</span>
                </label>
              </div>

              <div className="pt-2 flex items-center justify-end gap-3">
                <button
                  type="button"
                  onClick={() => setModalOpen(false)}
                  className="px-4 py-2 text-sm font-medium rounded-lg border border-zinc-300 dark:border-zinc-700 text-zinc-700 dark:text-zinc-300 hover:bg-zinc-100 dark:hover:bg-zinc-800 transition-colors"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={saving}
                  className="px-4 py-2 text-sm font-medium rounded-lg bg-blue-600 text-white hover:bg-blue-700 disabled:opacity-60 transition-colors"
                >
                  {saving ? 'Saving...' : editingId ? 'Save Changes' : 'Save Resource'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
      {/* Attach Google Doc Modal */}
      {gdocModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 backdrop-blur-xs p-4">
          <div className="w-full max-w-lg rounded-xl border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-[#131720] p-6 space-y-4 max-h-[85vh] flex flex-col">
            <div className="flex items-center justify-between pb-3 border-b border-zinc-100 dark:border-zinc-800">
              <div className="flex items-center gap-2">
                <GoogleMarkIcon className="w-4 h-4" />
                <h2 className="font-serif text-lg font-semibold text-zinc-900 dark:text-zinc-100">
                  Attach Google Doc as Resource
                </h2>
              </div>
              <button
                type="button"
                onClick={() => setGdocModalOpen(false)}
                className="p-1.5 rounded-lg text-zinc-500 hover:bg-zinc-100 dark:hover:bg-zinc-800 transition-colors"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {!googleAccessToken ? (
              <div className="py-6 text-center space-y-4">
                <p className="text-xs text-zinc-600 dark:text-zinc-400 max-w-sm mx-auto leading-relaxed">
                  Authorize Google Docs access for this session to browse and link research docs
                  from your Google Drive.
                </p>
                {gdocError && <p className="text-xs text-red-600 dark:text-red-400">{gdocError}</p>}
                <button
                  type="button"
                  onClick={() => void onConnectWorkspace(false)}
                  className="inline-flex items-center gap-2.5 px-4 py-2 text-xs font-medium rounded-lg border border-zinc-300 dark:border-zinc-700 bg-white dark:bg-[#0B0E14] text-zinc-900 dark:text-zinc-100 hover:bg-zinc-50 dark:hover:bg-zinc-800 transition-colors"
                >
                  <GoogleMarkIcon className="w-4 h-4" />
                  <span>Connect Google Docs</span>
                </button>
              </div>
            ) : (
              <>
                <form
                  onSubmit={(e) => {
                    e.preventDefault();
                    setGdocLoading(true);
                    setGdocError(null);
                    void listGoogleDocs(googleAccessToken, gdocSearch)
                      .then(setGdocList)
                      .catch((err) => {
                        if (err instanceof GoogleWorkspaceAuthError) onClearWorkspaceToken();
                        setGdocError(err instanceof Error ? err.message : 'Search failed.');
                      })
                      .finally(() => setGdocLoading(false));
                  }}
                  className="flex items-center gap-2"
                >
                  <input
                    type="search"
                    value={gdocSearch}
                    onChange={(e) => setGdocSearch(e.target.value)}
                    placeholder="Filter Google Docs by name..."
                    className="flex-1 px-3 py-1.5 text-xs rounded-lg border border-zinc-300 dark:border-zinc-700 bg-zinc-50 dark:bg-[#0B0E14] text-zinc-900 dark:text-zinc-100 focus:outline-none focus:ring-2 focus:ring-blue-500"
                  />
                  <button
                    type="submit"
                    className="px-3 py-1.5 text-xs font-medium rounded-lg bg-blue-600 text-white hover:bg-blue-700"
                  >
                    Search
                  </button>
                </form>

                {gdocError && <p className="text-xs text-red-600 dark:text-red-400">{gdocError}</p>}

                <div className="flex-1 overflow-y-auto divide-y divide-zinc-100 dark:divide-zinc-800 min-h-[180px]">
                  {gdocLoading ? (
                    <p className="text-xs text-zinc-500 dark:text-zinc-400 py-8 text-center">
                      Loading Google Docs...
                    </p>
                  ) : gdocList.length === 0 ? (
                    <p className="text-xs text-zinc-500 dark:text-zinc-400 py-8 text-center">
                      No matching Google Docs found.
                    </p>
                  ) : (
                    gdocList.map((gdoc) => (
                      <div
                        key={gdoc.id}
                        className="py-3 flex items-center justify-between gap-3"
                      >
                        <div className="min-w-0">
                          <p className="text-xs font-medium text-zinc-900 dark:text-zinc-100 truncate">
                            {gdoc.name}
                          </p>
                          <p className="text-[11px] text-zinc-500 dark:text-zinc-400 truncate">
                            {gdoc.ownerName}
                          </p>
                        </div>
                        <button
                          type="button"
                          disabled={gdocImportingId !== null}
                          onClick={async () => {
                            setGdocImportingId(gdoc.id);
                            try {
                              const parsed = await readGoogleDoc(googleAccessToken, gdoc.id);
                              const excerpt = parsed.content.slice(0, 280).trim();
                              await onSaveResource({
                                projectId: projectFilter,
                                kind: 'online',
                                title: parsed.title,
                                url: parsed.webViewLink,
                                location: '',
                                content: excerpt
                                  ? `Google Doc (${formatNumber(parsed.wordCount)} words):\n${excerpt}${
                                      parsed.content.length > 280 ? '...' : ''
                                    }`
                                  : 'Google Doc reference',
                                tags: ['google-doc'],
                                pinned: false,
                              });
                              setGdocModalOpen(false);
                            } catch (err) {
                              if (err instanceof GoogleWorkspaceAuthError) {
                                onClearWorkspaceToken();
                              }
                              setGdocError(
                                err instanceof Error ? err.message : 'Unable to attach Google Doc.'
                              );
                            } finally {
                              setGdocImportingId(null);
                            }
                          }}
                          className="px-3 py-1.5 text-xs font-medium rounded-lg bg-blue-600 text-white hover:bg-blue-700 disabled:opacity-60 shrink-0"
                        >
                          {gdocImportingId === gdoc.id ? 'Attaching...' : 'Attach'}
                        </button>
                      </div>
                    ))
                  )}
                </div>
              </>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
