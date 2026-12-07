import {
  BookOpen,
  Calendar,
  Compass,
  Copy,
  Download,
  Eye,
  FileText,
  Layers,
  MapPin,
  MessageSquareQuote,
  Pencil,
  Pin,
  Plus,
  Search,
  ShieldCheck,
  Sparkles,
  Trash2,
  Users,
  X,
} from 'lucide-react';
import { useMemo, useState } from 'react';
import { countWords, formatDateShort, formatNumber, getLocalDateKey } from '../lib/writingUtils';
import {
  LIMITS,
  type EthnographyConsentStatus,
  type EthnographyMethod,
  type EthnographyNote,
  type WritingProject,
} from '../types/writing';

interface EthnographyHubProps {
  projects: WritingProject[];
  ethnographies: EthnographyNote[];
  onSaveEthnography: (input: {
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
  }) => Promise<string>;
  onTogglePin: (item: EthnographyNote) => Promise<void>;
  onDeleteEthnography: (ethnographyId: string) => Promise<void>;
}

const METHOD_META: Record<
  EthnographyMethod,
  { label: string; shortLabel: string; icon: typeof Eye }
> = {
  observation: { label: 'Participant Observation', shortLabel: 'Observation', icon: Eye },
  interview: { label: 'Interview / Oral History', shortLabel: 'Interview', icon: MessageSquareQuote },
  memo: { label: 'Analytical Memo', shortLabel: 'Memo', icon: Sparkles },
  artifact: { label: 'Cultural Artifact', shortLabel: 'Artifact', icon: Layers },
  reflexivity: { label: 'Researcher Reflexivity', shortLabel: 'Reflexivity', icon: Compass },
};

const CONSENT_LABELS: Record<EthnographyConsentStatus, string> = {
  anonymized: 'Anonymized',
  'verbal-consent': 'Verbal Consent',
  'written-consent': 'Written Consent',
  'public-setting': 'Public Setting',
};

export function EthnographyHub({
  projects,
  ethnographies,
  onSaveEthnography,
  onTogglePin,
  onDeleteEthnography,
}: EthnographyHubProps) {
  const [methodFilter, setMethodFilter] = useState<'all' | EthnographyMethod>('all');
  const [studyFilter, setStudyFilter] = useState<string>('');
  const [projectFilter, setProjectFilter] = useState<string>('');
  const [themeFilter, setThemeFilter] = useState<string>('');
  const [searchQuery, setSearchQuery] = useState('');
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [readingEntry, setReadingEntry] = useState<EthnographyNote | null>(null);
  const [loadingSample, setLoadingSample] = useState(false);

  // Create / Edit Modal State
  const [modalOpen, setModalOpen] = useState(false);
  const [editingId, setEditingId] = useState<string | undefined>(undefined);
  const [formProjectId, setFormProjectId] = useState('');
  const [formStudyName, setFormStudyName] = useState('');
  const [formTitle, setFormTitle] = useState('');
  const [formMethod, setFormMethod] = useState<EthnographyMethod>('observation');
  const [formFieldSite, setFormFieldSite] = useState('');
  const [formParticipants, setFormParticipants] = useState('');
  const [formObservedDate, setFormObservedDate] = useState(() => getLocalDateKey());
  const [formConsentStatus, setFormConsentStatus] =
    useState<EthnographyConsentStatus>('anonymized');
  const [formFieldNotes, setFormFieldNotes] = useState('');
  const [formAnalysis, setFormAnalysis] = useState('');
  const [formThemes, setFormThemes] = useState('');
  const [formPinned, setFormPinned] = useState(false);
  const [saving, setSaving] = useState(false);

  const projectMap = useMemo(() => {
    const map: Record<string, WritingProject> = {};
    for (const p of projects) map[p.id] = p;
    return map;
  }, [projects]);

  const studyNames = useMemo(() => {
    const set = new Set<string>();
    for (const e of ethnographies) {
      if (e.studyName.trim()) set.add(e.studyName.trim());
    }
    return Array.from(set).sort((a, b) => a.localeCompare(b));
  }, [ethnographies]);

  const allThemes = useMemo(() => {
    const counts: Record<string, number> = {};
    for (const e of ethnographies) {
      for (const theme of e.themes) {
        counts[theme] = (counts[theme] || 0) + 1;
      }
    }
    return Object.entries(counts)
      .sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))
      .map(([theme, count]) => ({ theme, count }));
  }, [ethnographies]);

  const methodCounts = useMemo(() => {
    return {
      all: ethnographies.length,
      observation: ethnographies.filter((e) => e.method === 'observation').length,
      interview: ethnographies.filter((e) => e.method === 'interview').length,
      memo: ethnographies.filter((e) => e.method === 'memo').length,
      artifact: ethnographies.filter((e) => e.method === 'artifact').length,
      reflexivity: ethnographies.filter((e) => e.method === 'reflexivity').length,
    };
  }, [ethnographies]);

  const totalFieldWords = useMemo(
    () =>
      ethnographies.reduce(
        (sum, item) => sum + countWords(item.fieldNotes) + countWords(item.analysis),
        0
      ),
    [ethnographies]
  );

  const filtered = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return ethnographies.filter((item) => {
      if (methodFilter !== 'all' && item.method !== methodFilter) return false;
      if (studyFilter && item.studyName !== studyFilter) return false;
      if (projectFilter && item.projectId !== projectFilter) return false;
      if (themeFilter && !item.themes.includes(themeFilter)) return false;
      if (!q) return true;
      return (
        item.studyName.toLowerCase().includes(q) ||
        item.title.toLowerCase().includes(q) ||
        item.fieldSite.toLowerCase().includes(q) ||
        item.participants.toLowerCase().includes(q) ||
        item.fieldNotes.toLowerCase().includes(q) ||
        item.analysis.toLowerCase().includes(q) ||
        item.themes.some((t) => t.toLowerCase().includes(q))
      );
    });
  }, [ethnographies, methodFilter, studyFilter, projectFilter, themeFilter, searchQuery]);

  const openCreateModal = (defaultMethod: EthnographyMethod = 'observation') => {
    setEditingId(undefined);
    setFormProjectId(projectFilter);
    setFormStudyName(studyFilter || studyNames[0] || '');
    setFormTitle('');
    setFormMethod(defaultMethod);
    setFormFieldSite('');
    setFormParticipants('');
    setFormObservedDate(getLocalDateKey());
    setFormConsentStatus('anonymized');
    setFormFieldNotes('');
    setFormAnalysis('');
    setFormThemes('');
    setFormPinned(false);
    setModalOpen(true);
  };

  const openEditModal = (item: EthnographyNote) => {
    setEditingId(item.id);
    setFormProjectId(item.projectId);
    setFormStudyName(item.studyName);
    setFormTitle(item.title);
    setFormMethod(item.method);
    setFormFieldSite(item.fieldSite);
    setFormParticipants(item.participants);
    setFormObservedDate(item.observedDate || getLocalDateKey());
    setFormConsentStatus(item.consentStatus);
    setFormFieldNotes(item.fieldNotes);
    setFormAnalysis(item.analysis);
    setFormThemes(item.themes.join(', '));
    setFormPinned(item.pinned);
    setModalOpen(true);
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!formStudyName.trim() || !formTitle.trim()) return;
    setSaving(true);
    try {
      const themes = formThemes
        .split(',')
        .map((t) => t.trim())
        .filter(Boolean)
        .slice(0, LIMITS.ETHNO_THEMES_MAX);
      await onSaveEthnography({
        id: editingId,
        projectId: formProjectId,
        studyName: formStudyName,
        title: formTitle,
        method: formMethod,
        fieldSite: formFieldSite,
        participants: formParticipants,
        observedDate: formObservedDate,
        fieldNotes: formFieldNotes,
        analysis: formAnalysis,
        themes,
        consentStatus: formConsentStatus,
        pinned: formPinned,
      });
      setModalOpen(false);
      if (readingEntry && editingId === readingEntry.id) {
        setReadingEntry(null);
      }
    } finally {
      setSaving(false);
    }
  };

  const handleCopyNote = async (item: EthnographyNote) => {
    const parts = [
      `${item.title} (${item.studyName})`,
      `${METHOD_META[item.method].label} · ${item.observedDate}`,
      item.fieldSite ? `Site: ${item.fieldSite}` : '',
      item.participants ? `Participants: ${item.participants}` : '',
      item.fieldNotes ? `\nFieldnotes:\n${item.fieldNotes}` : '',
      item.analysis ? `\nAnalysis:\n${item.analysis}` : '',
    ].filter(Boolean);
    try {
      await navigator.clipboard.writeText(parts.join('\n'));
      setCopiedId(item.id);
      window.setTimeout(() => setCopiedId(null), 2000);
    } catch {
      // Clipboard fallback omitted intentionally
    }
  };

  const handleExportDossierMarkdown = (items: EthnographyNote[], filenameSlug = 'ethnography-fieldnotes') => {
    const sections = items.map((item) => {
      const lines = [
        `## ${item.title}`,
        `- **Study:** ${item.studyName}`,
        `- **Method:** ${METHOD_META[item.method].label}`,
        `- **Date:** ${item.observedDate}`,
        item.fieldSite ? `- **Field Site:** ${item.fieldSite}` : '',
        item.participants ? `- **Participants:** ${item.participants}` : '',
        `- **Ethics / Consent:** ${CONSENT_LABELS[item.consentStatus]}`,
        item.themes.length > 0 ? `- **Coding Themes:** ${item.themes.join(', ')}` : '',
        '',
        '### Thick Description / Fieldnotes',
        item.fieldNotes || '_No fieldnotes recorded._',
        '',
        item.analysis ? '### Analytical Memo & Patterns\n' + item.analysis : '',
      ].filter((l) => l !== '');
      return lines.join('\n');
    });

    const header = `# Ethnographic Fieldnotes Dossier\nExported: ${new Date().toLocaleDateString()}\nEntries: ${items.length}\n\n---\n\n`;
    const blob = new Blob([header + sections.join('\n\n---\n\n')], {
      type: 'text/markdown;charset=utf-8',
    });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `${filenameSlug}.md`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const handleLoadSampleStudy = async () => {
    setLoadingSample(true);
    try {
      const today = getLocalDateKey();
      const firstProjectId = projects[0]?.id || '';
      await onSaveEthnography({
        projectId: firstProjectId,
        studyName: 'Harbor Night-Shift Ethnography',
        title: 'Pre-Dawn Bait Shed Handover & Acoustic Cues',
        method: 'observation',
        fieldSite: 'Pier Four Bait Shed, Lunenburg Harbor',
        participants: 'Informant #04 (Senior Wharfinger), 3 deckhands',
        observedDate: today,
        fieldNotes:
          '04:40 — Sodium vapor lamps hum over wet timber. Crew communicates mostly by hand gestures and short whistle signals over the ice auger rather than spoken commands. When crates shift onto the weigh scale, Informant #04 chalks tally marks directly onto an unpainted pine board before copying totals into a waxed ledger.\n\n"You listen to the diesel before you watch the tide," Informant #04 noted while checking rope tension on the hoist.',
        analysis:
          'Material artifacts (chalked tally boards, waxed ledgers) persist alongside digital dispatch tablets because salt spray and gloved hands make touchscreens unreliable during peak offloading. Auditory awareness acts as shared coordination across noise barriers.',
        themes: ['tacit-knowledge', 'maritime-labor', 'material-culture'],
        consentStatus: 'verbal-consent',
        pinned: true,
      });

      await onSaveEthnography({
        projectId: firstProjectId,
        studyName: 'Harbor Night-Shift Ethnography',
        title: 'Oral History: Generational Memory of Shoal Naming',
        method: 'interview',
        fieldSite: 'Harbor Diner Booth #3',
        participants: 'Informant #07 (Retired Skipper, 38 yrs)',
        observedDate: today,
        fieldNotes:
          'Asked how younger crews learn informal shoal names that never appear on official hydrographic charts. Informant #07 sketched three headland sightlines on a paper napkin, explaining that names commemorate boat mishaps and seasonal fog banks rather than geographic features.',
        analysis:
          'Vernacular cartography embeds community memory and hazard warnings inside storytelling rather than coordinate grids. Follow up with younger deckhands to see whether GPS plotters are eroding oral naming conventions.',
        themes: ['vernacular-mapping', 'oral-history', 'generational-shift'],
        consentStatus: 'anonymized',
        pinned: false,
      });
    } finally {
      setLoadingSample(false);
    }
  };

  return (
    <div className="space-y-6">
      {/* Header & Filter Toolbar */}
      <section className="border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-[#131720] rounded-xl p-6 space-y-5">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div>
            <h2 className="font-serif text-xl font-semibold text-zinc-900 dark:text-zinc-100">
              Ethnographic Studies &amp; Fieldnotes
            </h2>
            <p className="text-xs text-zinc-500 dark:text-zinc-400 mt-1 tabular-nums">
              Record thick descriptions, interviews, cultural artifacts, and analytical memos
              {ethnographies.length > 0 && (
                <>
                  {' '}
                  · {studyNames.length} {studyNames.length === 1 ? 'study' : 'studies'} ·{' '}
                  {ethnographies.length} {ethnographies.length === 1 ? 'entry' : 'entries'} ·{' '}
                  {formatNumber(totalFieldWords)} field words
                </>
              )}
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2 shrink-0">
            {filtered.length > 0 && (
              <button
                type="button"
                onClick={() => handleExportDossierMarkdown(filtered)}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium rounded-lg border border-zinc-300 dark:border-zinc-700 text-zinc-700 dark:text-zinc-200 hover:bg-zinc-100 dark:hover:bg-zinc-800 transition-colors whitespace-nowrap"
              >
                <Download className="w-3.5 h-3.5" />
                <span>Export Dossier (.md)</span>
              </button>
            )}
            <button
              type="button"
              onClick={() => openCreateModal('observation')}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium rounded-lg bg-blue-600 text-white hover:bg-blue-700 transition-colors whitespace-nowrap"
            >
              <Plus className="w-3.5 h-3.5" />
              <span>New Fieldnote</span>
            </button>
          </div>
        </div>

        <div className="flex flex-col xl:flex-row xl:items-center justify-between gap-4 pt-2 border-t border-zinc-100 dark:border-zinc-800">
          {/* Method Filter Tabs */}
          <div className="flex flex-wrap items-center gap-1 p-1 bg-zinc-100 dark:bg-zinc-900 rounded-lg border border-zinc-200 dark:border-zinc-800 w-fit">
            {(
              [
                { key: 'all', label: `All (${methodCounts.all})` },
                { key: 'observation', label: `Observations (${methodCounts.observation})` },
                { key: 'interview', label: `Interviews (${methodCounts.interview})` },
                { key: 'memo', label: `Memos (${methodCounts.memo})` },
                { key: 'artifact', label: `Artifacts (${methodCounts.artifact})` },
                { key: 'reflexivity', label: `Reflexivity (${methodCounts.reflexivity})` },
              ] as const
            ).map((tab) => (
              <button
                key={tab.key}
                type="button"
                onClick={() => setMethodFilter(tab.key)}
                className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 tabular-nums ${
                  methodFilter === tab.key
                    ? 'bg-white dark:bg-zinc-800 text-zinc-900 dark:text-zinc-100 shadow-xs'
                    : 'text-zinc-600 dark:text-zinc-400 hover:text-zinc-900 dark:hover:text-zinc-100'
                }`}
              >
                {tab.label}
              </button>
            ))}
          </div>

          {/* Study, Project, and Search Controls */}
          <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2.5">
            <select
              value={studyFilter}
              onChange={(e) => setStudyFilter(e.target.value)}
              className="px-3 py-1.5 text-xs rounded-lg border border-zinc-200 dark:border-zinc-700 bg-zinc-50 dark:bg-[#0B0E14] text-zinc-700 dark:text-zinc-200 focus:outline-none focus:ring-2 focus:ring-blue-500"
            >
              <option value="">All Studies ({studyNames.length})</option>
              {studyNames.map((s) => (
                <option key={s} value={s}>
                  {s}
                </option>
              ))}
            </select>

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
                placeholder="Search sites, informants, notes..."
                className="w-full sm:w-56 pl-8 pr-3 py-1.5 text-xs rounded-lg border border-zinc-200 dark:border-zinc-700 bg-zinc-50 dark:bg-[#0B0E14] text-zinc-900 dark:text-zinc-100 placeholder:text-zinc-400 focus:outline-none focus:ring-2 focus:ring-blue-500"
              />
            </div>
          </div>
        </div>

        {/* Coding Themes Strip */}
        {allThemes.length > 0 && (
          <div className="flex flex-wrap items-center gap-2 pt-3 border-t border-zinc-100 dark:border-zinc-800 text-xs">
            <span className="text-zinc-500 dark:text-zinc-400 font-medium">Coding themes:</span>
            {themeFilter && (
              <button
                type="button"
                onClick={() => setThemeFilter('')}
                className="text-blue-600 dark:text-blue-400 hover:underline font-medium"
              >
                Clear ({themeFilter})
              </button>
            )}
            {allThemes.slice(0, 14).map(({ theme, count }) => {
              const active = themeFilter === theme;
              return (
                <button
                  key={theme}
                  type="button"
                  onClick={() => setThemeFilter(active ? '' : theme)}
                  className={`px-2 py-0.5 rounded-md border text-[11px] transition-colors tabular-nums ${
                    active
                      ? 'border-blue-600 bg-blue-50 dark:bg-blue-950/50 text-blue-700 dark:text-blue-300 font-medium'
                      : 'border-zinc-200 dark:border-zinc-800 text-zinc-600 dark:text-zinc-400 hover:text-zinc-900 dark:hover:text-zinc-100'
                  }`}
                >
                  #{theme} ({count})
                </button>
              );
            })}
          </div>
        )}
      </section>

      {/* Ethnographic Fieldnotes Grid */}
      {filtered.length === 0 ? (
        <section className="border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-[#131720] rounded-xl p-12 text-center space-y-3">
          <Compass className="w-8 h-8 text-zinc-400 mx-auto" />
          <h3 className="font-serif text-lg font-semibold text-zinc-900 dark:text-zinc-100">
            {ethnographies.length === 0
              ? 'Start an ethnographic field journal'
              : 'No fieldnotes match your filters'}
          </h3>
          <p className="text-xs text-zinc-600 dark:text-zinc-400 max-w-lg mx-auto leading-relaxed">
            Organize participant observations, interviews, field sites, anonymized informant codes,
            thick descriptions, and qualitative coding themes across your writing projects.
          </p>
          <div className="flex flex-wrap items-center justify-center gap-2.5 pt-2">
            <button
              type="button"
              onClick={() => openCreateModal('observation')}
              className="px-4 py-2 text-xs font-medium rounded-lg bg-blue-600 text-white hover:bg-blue-700 transition-colors"
            >
              Record Field Observation
            </button>
            <button
              type="button"
              onClick={() => openCreateModal('interview')}
              className="px-4 py-2 text-xs font-medium rounded-lg border border-zinc-300 dark:border-zinc-700 text-zinc-700 dark:text-zinc-200 hover:bg-zinc-100 dark:hover:bg-zinc-800 transition-colors"
            >
              Log Interview Notes
            </button>
            {ethnographies.length === 0 && (
              <button
                type="button"
                disabled={loadingSample}
                onClick={() => void handleLoadSampleStudy()}
                className="px-4 py-2 text-xs font-medium rounded-lg border border-zinc-300 dark:border-zinc-700 text-zinc-600 dark:text-zinc-300 hover:bg-zinc-100 dark:hover:bg-zinc-800 disabled:opacity-60 transition-colors"
              >
                {loadingSample ? 'Loading...' : 'Load Sample Field Study'}
              </button>
            )}
          </div>
        </section>
      ) : (
        <section className="grid grid-cols-1 lg:grid-cols-2 gap-4">
          {filtered.map((item) => {
            const methodMeta = METHOD_META[item.method];
            const MethodIcon = methodMeta.icon;
            const entryWords = countWords(item.fieldNotes) + countWords(item.analysis);

            return (
              <article
                key={item.id}
                className="border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-[#131720] rounded-xl p-5 flex flex-col justify-between gap-4"
              >
                <div className="space-y-3">
                  {/* Quiet 1-line unboxed metadata kicker */}
                  <div className="flex items-center justify-between gap-2">
                    <div className="flex items-center gap-1.5 text-xs text-zinc-500 dark:text-zinc-400 min-w-0">
                      <MethodIcon className="w-3.5 h-3.5 text-blue-600 dark:text-blue-400 shrink-0" />
                      <span className="truncate">
                        {methodMeta.shortLabel} · {item.studyName} ·{' '}
                        <span className="font-mono tabular-nums">
                          {formatDateShort(item.observedDate)}
                        </span>
                      </span>
                    </div>

                    <div className="flex items-center gap-1 shrink-0">
                      <button
                        type="button"
                        onClick={() => void onTogglePin(item)}
                        title={item.pinned ? 'Unpin' : 'Pin to Manuscript Studio drawer'}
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
                        title="Edit fieldnote"
                        className="p-1 rounded text-zinc-400 hover:text-zinc-700 dark:hover:text-zinc-200 transition-colors"
                      >
                        <Pencil className="w-3.5 h-3.5" />
                      </button>
                      <button
                        type="button"
                        onClick={() => void onDeleteEthnography(item.id)}
                        title="Delete fieldnote"
                        className="p-1 rounded text-zinc-400 hover:text-red-600 dark:hover:text-red-400 transition-colors"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </div>

                  <div>
                    <button
                      type="button"
                      onClick={() => setReadingEntry(item)}
                      className="text-left font-serif text-lg font-semibold text-zinc-900 dark:text-zinc-100 hover:text-blue-600 dark:hover:text-blue-400 transition-colors leading-snug"
                    >
                      {item.title}
                    </button>

                    <div className="mt-1.5 flex flex-wrap items-center gap-x-3 gap-y-1 text-[11px] text-zinc-500 dark:text-zinc-400">
                      {item.fieldSite && (
                        <span className="inline-flex items-center gap-1">
                          <MapPin className="w-3 h-3 shrink-0" />
                          <span>{item.fieldSite}</span>
                        </span>
                      )}
                      {item.participants && (
                        <span className="inline-flex items-center gap-1">
                          <Users className="w-3 h-3 shrink-0" />
                          <span>{item.participants}</span>
                        </span>
                      )}
                      <span className="inline-flex items-center gap-1">
                        <ShieldCheck className="w-3 h-3 shrink-0" />
                        <span>{CONSENT_LABELS[item.consentStatus]}</span>
                      </span>
                    </div>
                  </div>

                  {item.fieldNotes && (
                    <div className="space-y-1">
                      <p className="text-[11px] font-medium uppercase tracking-wide text-zinc-400 dark:text-zinc-500">
                        Fieldnotes
                      </p>
                      <p className="text-xs text-zinc-700 dark:text-zinc-300 leading-relaxed whitespace-pre-wrap line-clamp-4">
                        {item.fieldNotes}
                      </p>
                    </div>
                  )}

                  {item.analysis && (
                    <div className="pt-2 border-t border-zinc-100 dark:border-zinc-800/80 space-y-1">
                      <p className="text-[11px] font-medium uppercase tracking-wide text-zinc-400 dark:text-zinc-500">
                        Analytical Memo
                      </p>
                      <p className="text-xs text-zinc-600 dark:text-zinc-400 leading-relaxed whitespace-pre-wrap line-clamp-3 italic">
                        {item.analysis}
                      </p>
                    </div>
                  )}
                </div>

                <div className="pt-3 border-t border-zinc-100 dark:border-zinc-800 flex items-center justify-between gap-3 text-[11px] text-zinc-500 dark:text-zinc-400">
                  <div className="truncate">
                    {item.themes.length > 0
                      ? item.themes.map((t) => `#${t}`).join(' · ')
                      : item.projectId && projectMap[item.projectId]
                      ? projectMap[item.projectId].title
                      : `${formatNumber(entryWords)} words`}
                  </div>

                  <div className="flex items-center gap-2 shrink-0">
                    <button
                      type="button"
                      onClick={() => void handleCopyNote(item)}
                      className="inline-flex items-center gap-1 font-medium text-zinc-500 hover:text-zinc-900 dark:hover:text-zinc-100"
                    >
                      <Copy className="w-3 h-3" />
                      <span>{copiedId === item.id ? 'Copied' : 'Copy'}</span>
                    </button>
                    <span aria-hidden="true">·</span>
                    <button
                      type="button"
                      onClick={() => setReadingEntry(item)}
                      className="inline-flex items-center gap-1 font-medium text-blue-600 dark:text-blue-400 hover:underline"
                    >
                      <BookOpen className="w-3 h-3" />
                      <span>Read Full</span>
                    </button>
                  </div>
                </div>
              </article>
            );
          })}
        </section>
      )}

      {/* Full Fieldnote Reader Modal */}
      {readingEntry && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 backdrop-blur-xs p-4">
          <div className="w-full max-w-2xl rounded-xl border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-[#131720] p-6 sm:p-8 max-h-[90vh] overflow-y-auto space-y-5">
            <div className="flex items-start justify-between gap-4 pb-4 border-b border-zinc-100 dark:border-zinc-800">
              <div className="space-y-1.5">
                <p className="text-xs text-zinc-500 dark:text-zinc-400">
                  {METHOD_META[readingEntry.method].label} · {readingEntry.studyName} ·{' '}
                  <span className="font-mono">{readingEntry.observedDate}</span>
                </p>
                <h2 className="font-serif text-2xl font-semibold text-zinc-900 dark:text-zinc-50 leading-snug">
                  {readingEntry.title}
                </h2>
              </div>
              <button
                type="button"
                onClick={() => setReadingEntry(null)}
                className="p-1.5 rounded-lg text-zinc-500 hover:bg-zinc-100 dark:hover:bg-zinc-800 transition-colors"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 text-xs bg-zinc-50 dark:bg-[#0B0E14] p-3.5 rounded-lg border border-zinc-200 dark:border-zinc-800">
              <div>
                <p className="text-[11px] text-zinc-500 dark:text-zinc-400">Field Site</p>
                <p className="font-medium text-zinc-900 dark:text-zinc-100 mt-0.5">
                  {readingEntry.fieldSite || 'Not specified'}
                </p>
              </div>
              <div>
                <p className="text-[11px] text-zinc-500 dark:text-zinc-400">Participants</p>
                <p className="font-medium text-zinc-900 dark:text-zinc-100 mt-0.5">
                  {readingEntry.participants || 'Not specified'}
                </p>
              </div>
              <div>
                <p className="text-[11px] text-zinc-500 dark:text-zinc-400">Ethics / Consent</p>
                <p className="font-medium text-zinc-900 dark:text-zinc-100 mt-0.5">
                  {CONSENT_LABELS[readingEntry.consentStatus]}
                </p>
              </div>
            </div>

            <div className="space-y-2">
              <h3 className="text-xs font-semibold uppercase tracking-wide text-zinc-500 dark:text-zinc-400">
                Thick Description &amp; Fieldnotes
              </h3>
              <div className="font-serif text-[15px] leading-relaxed text-zinc-800 dark:text-zinc-200 whitespace-pre-wrap">
                {readingEntry.fieldNotes || 'No fieldnotes recorded.'}
              </div>
            </div>

            {readingEntry.analysis && (
              <div className="pt-4 border-t border-zinc-100 dark:border-zinc-800 space-y-2">
                <h3 className="text-xs font-semibold uppercase tracking-wide text-zinc-500 dark:text-zinc-400">
                  Analytical Memo &amp; Theoretical Reflection
                </h3>
                <div className="text-sm leading-relaxed text-zinc-700 dark:text-zinc-300 whitespace-pre-wrap">
                  {readingEntry.analysis}
                </div>
              </div>
            )}

            {readingEntry.themes.length > 0 && (
              <p className="pt-3 border-t border-zinc-100 dark:border-zinc-800 text-xs text-zinc-500 dark:text-zinc-400">
                Coding themes: {readingEntry.themes.map((t) => `#${t}`).join(' · ')}
              </p>
            )}

            <div className="pt-2 flex flex-wrap items-center justify-between gap-3">
              <button
                type="button"
                onClick={() => {
                  const target = readingEntry;
                  setReadingEntry(null);
                  openEditModal(target);
                }}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium rounded-lg border border-zinc-300 dark:border-zinc-700 text-zinc-700 dark:text-zinc-200 hover:bg-zinc-100 dark:hover:bg-zinc-800"
              >
                <Pencil className="w-3.5 h-3.5" />
                <span>Edit Fieldnote</span>
              </button>

              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() =>
                    handleExportDossierMarkdown(
                      [readingEntry],
                      readingEntry.title.toLowerCase().replace(/[^a-z0-9]+/g, '-') || 'fieldnote'
                    )
                  }
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium rounded-lg border border-zinc-300 dark:border-zinc-700 text-zinc-700 dark:text-zinc-200 hover:bg-zinc-100 dark:hover:bg-zinc-800"
                >
                  <FileText className="w-3.5 h-3.5" />
                  <span>Export .md</span>
                </button>
                <button
                  type="button"
                  onClick={() => setReadingEntry(null)}
                  className="px-4 py-2 text-xs font-medium rounded-lg bg-blue-600 text-white hover:bg-blue-700"
                >
                  Close
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Create / Edit Ethnographic Fieldnote Modal */}
      {modalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 backdrop-blur-xs p-4">
          <div className="w-full max-w-2xl rounded-xl border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-[#131720] p-6 max-h-[92vh] overflow-y-auto">
            <div className="flex items-center justify-between pb-4 border-b border-zinc-100 dark:border-zinc-800">
              <h2 className="font-serif text-lg font-semibold text-zinc-900 dark:text-zinc-100">
                {editingId ? 'Edit Ethnographic Fieldnote' : 'New Ethnographic Fieldnote'}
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
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label className="block text-xs font-medium text-zinc-700 dark:text-zinc-300 mb-1.5">
                    Study / Cohort Name
                  </label>
                  <input
                    type="text"
                    required
                    list="ethnography-study-names"
                    maxLength={LIMITS.ETHNO_STUDY_MAX}
                    placeholder="e.g. Harbor Night-Shift Ethnography"
                    value={formStudyName}
                    onChange={(e) => setFormStudyName(e.target.value)}
                    className="w-full px-3 py-2 text-sm rounded-lg border border-zinc-300 dark:border-zinc-700 bg-white dark:bg-[#0B0E14] text-zinc-900 dark:text-zinc-100 focus:outline-none focus:ring-2 focus:ring-blue-500"
                  />
                  <datalist id="ethnography-study-names">
                    {studyNames.map((name) => (
                      <option key={name} value={name} />
                    ))}
                  </datalist>
                </div>

                <div>
                  <label className="block text-xs font-medium text-zinc-700 dark:text-zinc-300 mb-1.5">
                    Entry Title
                  </label>
                  <input
                    type="text"
                    required
                    maxLength={LIMITS.ETHNO_TITLE_MAX}
                    placeholder="e.g. Pre-Dawn Bait Shed Handover"
                    value={formTitle}
                    onChange={(e) => setFormTitle(e.target.value)}
                    className="w-full px-3 py-2 text-sm rounded-lg border border-zinc-300 dark:border-zinc-700 bg-white dark:bg-[#0B0E14] text-zinc-900 dark:text-zinc-100 focus:outline-none focus:ring-2 focus:ring-blue-500"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                <div>
                  <label className="block text-xs font-medium text-zinc-700 dark:text-zinc-300 mb-1.5">
                    Research Method
                  </label>
                  <select
                    value={formMethod}
                    onChange={(e) => setFormMethod(e.target.value as EthnographyMethod)}
                    className="w-full px-3 py-2 text-sm rounded-lg border border-zinc-300 dark:border-zinc-700 bg-white dark:bg-[#0B0E14] text-zinc-900 dark:text-zinc-100 focus:outline-none focus:ring-2 focus:ring-blue-500"
                  >
                    {(Object.keys(METHOD_META) as EthnographyMethod[]).map((m) => (
                      <option key={m} value={m}>
                        {METHOD_META[m].label}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className="block text-xs font-medium text-zinc-700 dark:text-zinc-300 mb-1.5">
                    <span className="inline-flex items-center gap-1">
                      <Calendar className="w-3 h-3" />
                      Observation Date
                    </span>
                  </label>
                  <input
                    type="date"
                    required
                    value={formObservedDate}
                    onChange={(e) => setFormObservedDate(e.target.value)}
                    className="w-full px-3 py-2 text-sm font-mono rounded-lg border border-zinc-300 dark:border-zinc-700 bg-white dark:bg-[#0B0E14] text-zinc-900 dark:text-zinc-100 focus:outline-none focus:ring-2 focus:ring-blue-500"
                  />
                </div>

                <div>
                  <label className="block text-xs font-medium text-zinc-700 dark:text-zinc-300 mb-1.5">
                    Consent / Ethics Status
                  </label>
                  <select
                    value={formConsentStatus}
                    onChange={(e) =>
                      setFormConsentStatus(e.target.value as EthnographyConsentStatus)
                    }
                    className="w-full px-3 py-2 text-sm rounded-lg border border-zinc-300 dark:border-zinc-700 bg-white dark:bg-[#0B0E14] text-zinc-900 dark:text-zinc-100 focus:outline-none focus:ring-2 focus:ring-blue-500"
                  >
                    {(Object.keys(CONSENT_LABELS) as EthnographyConsentStatus[]).map((c) => (
                      <option key={c} value={c}>
                        {CONSENT_LABELS[c]}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                <div>
                  <label className="block text-xs font-medium text-zinc-700 dark:text-zinc-300 mb-1.5">
                    Field Site / Setting
                  </label>
                  <input
                    type="text"
                    maxLength={LIMITS.ETHNO_SITE_MAX}
                    placeholder="e.g. Pier Four Bait Shed"
                    value={formFieldSite}
                    onChange={(e) => setFormFieldSite(e.target.value)}
                    className="w-full px-3 py-2 text-sm rounded-lg border border-zinc-300 dark:border-zinc-700 bg-white dark:bg-[#0B0E14] text-zinc-900 dark:text-zinc-100 focus:outline-none focus:ring-2 focus:ring-blue-500"
                  />
                </div>

                <div>
                  <label className="block text-xs font-medium text-zinc-700 dark:text-zinc-300 mb-1.5">
                    Participants (Anonymized)
                  </label>
                  <input
                    type="text"
                    maxLength={LIMITS.ETHNO_PARTICIPANTS_MAX}
                    placeholder="e.g. Informant #04, 2 deckhands"
                    value={formParticipants}
                    onChange={(e) => setFormParticipants(e.target.value)}
                    className="w-full px-3 py-2 text-sm rounded-lg border border-zinc-300 dark:border-zinc-700 bg-white dark:bg-[#0B0E14] text-zinc-900 dark:text-zinc-100 focus:outline-none focus:ring-2 focus:ring-blue-500"
                  />
                </div>

                <div>
                  <label className="block text-xs font-medium text-zinc-700 dark:text-zinc-300 mb-1.5">
                    Linked Manuscript Project
                  </label>
                  <select
                    value={formProjectId}
                    onChange={(e) => setFormProjectId(e.target.value)}
                    className="w-full px-3 py-2 text-sm rounded-lg border border-zinc-300 dark:border-zinc-700 bg-white dark:bg-[#0B0E14] text-zinc-900 dark:text-zinc-100 focus:outline-none focus:ring-2 focus:ring-blue-500"
                  >
                    <option value="">Independent Study</option>
                    {projects.map((p) => (
                      <option key={p.id} value={p.id}>
                        {p.title}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              <div>
                <div className="flex items-center justify-between mb-1.5">
                  <label className="block text-xs font-medium text-zinc-700 dark:text-zinc-300">
                    Fieldnotes &amp; Thick Description
                  </label>
                  <span className="text-[11px] font-mono text-zinc-400 tabular-nums">
                    {formatNumber(countWords(formFieldNotes))} words
                  </span>
                </div>
                <textarea
                  rows={6}
                  maxLength={LIMITS.ETHNO_FIELDNOTES_MAX}
                  placeholder="Describe sensory details, spatial layout, routines, verbatim quotes, gestures, and social interactions..."
                  value={formFieldNotes}
                  onChange={(e) => setFormFieldNotes(e.target.value)}
                  className="w-full px-3 py-2 text-sm font-serif leading-relaxed rounded-lg border border-zinc-300 dark:border-zinc-700 bg-white dark:bg-[#0B0E14] text-zinc-900 dark:text-zinc-100 focus:outline-none focus:ring-2 focus:ring-blue-500"
                />
              </div>

              <div>
                <label className="block text-xs font-medium text-zinc-700 dark:text-zinc-300 mb-1.5">
                  Analytical Memo &amp; Emerging Themes
                </label>
                <textarea
                  rows={3}
                  maxLength={LIMITS.ETHNO_ANALYSIS_MAX}
                  placeholder="Cultural interpretation, theoretical connections, contradictions, or questions for next site visit..."
                  value={formAnalysis}
                  onChange={(e) => setFormAnalysis(e.target.value)}
                  className="w-full px-3 py-2 text-sm rounded-lg border border-zinc-300 dark:border-zinc-700 bg-white dark:bg-[#0B0E14] text-zinc-900 dark:text-zinc-100 focus:outline-none focus:ring-2 focus:ring-blue-500"
                />
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 items-center">
                <div>
                  <label className="block text-xs font-medium text-zinc-700 dark:text-zinc-300 mb-1.5">
                    Coding Themes (comma separated)
                  </label>
                  <input
                    type="text"
                    placeholder="tacit-knowledge, kinship, ritual"
                    value={formThemes}
                    onChange={(e) => setFormThemes(e.target.value)}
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
                  {saving ? 'Saving...' : editingId ? 'Save Fieldnote' : 'Create Fieldnote'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
