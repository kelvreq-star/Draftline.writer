import {
  Check,
  Copy,
  ExternalLink,
  FileText,
  Globe,
  HardDrive,
  LogOut,
  MessageSquare,
  Plus,
  RefreshCw,
  Save,
  Trash2,
  UserPlus,
  Users,
  X,
} from 'lucide-react';
import { useEffect, useMemo, useRef, useState } from 'react';
import {
  applyParagraphFormat,
  getDraftEditorClasses,
  getDraftTitleFontClass,
  loadDraftTypography,
  saveDraftTypography,
  type DraftTypographyStyle,
  type ParagraphBlockAction,
} from '../lib/draftFormatting';
import { countWords, formatNumber, sanitizeExternalUrl } from '../lib/writingUtils';
import { DraftFormatBar } from './DraftFormatBar';
import {
  LIMITS,
  type InviteDefaultRole,
  type ResourceKind,
  type TeamComment,
  type TeamDocument,
  type TeamMember,
  type TeamResource,
  type UserTeamMembership,
  type WritingTeam,
} from '../types/writing';

interface TeamWorkspaceProps {
  currentUid: string;
  memberships: UserTeamMembership[];
  activeTeamId: string;
  onSelectTeam: (teamId: string) => void;
  activeTeam: WritingTeam | null;
  teamMembers: TeamMember[];
  currentMember: TeamMember | null;
  teamDocuments: TeamDocument[];
  selectedTeamDocId: string;
  onSelectTeamDoc: (docId: string) => void;
  teamComments: TeamComment[];
  teamResources: TeamResource[];
  teamLoading: boolean;
  initialInviteCode?: string;
  onCreateTeam: (input: {
    name: string;
    description: string;
    sprintGoalWords: number;
    defaultInviteRole: InviteDefaultRole;
  }) => Promise<string>;
  onJoinTeam: (code: string) => Promise<{ ok: boolean; message: string }>;
  onRegenerateInvite: (team: WritingTeam, defaultRole: InviteDefaultRole) => Promise<void>;
  onUpdateTeamSettings: (
    teamId: string,
    patch: { name: string; description: string; sprintGoalWords: number }
  ) => Promise<void>;
  onUpdateMemberRole: (
    teamId: string,
    memberUid: string,
    role: InviteDefaultRole
  ) => Promise<void>;
  onRemoveOrLeave: (teamId: string, memberUid: string) => Promise<void>;
  onLogTeamWords: (teamId: string, words: number) => Promise<void>;
  onCreateTeamDoc: (teamId: string, input: { title: string; content?: string }) => Promise<string>;
  onSaveTeamDoc: (
    teamId: string,
    docItem: TeamDocument,
    patch: { title: string; content: string }
  ) => Promise<number>;
  onDeleteTeamDoc: (teamId: string, docId: string) => Promise<void>;
  onPostComment: (teamId: string, documentId: string, body: string) => Promise<void>;
  onToggleResolveComment: (
    teamId: string,
    documentId: string,
    comment: TeamComment
  ) => Promise<void>;
  onDeleteComment: (teamId: string, documentId: string, commentId: string) => Promise<void>;
  onSaveTeamResource: (
    teamId: string,
    input: {
      id?: string;
      kind: ResourceKind;
      title: string;
      url: string;
      location: string;
      content: string;
    }
  ) => Promise<void>;
  onDeleteTeamResource: (teamId: string, resourceId: string) => Promise<void>;
}

export function TeamWorkspace({
  currentUid,
  memberships,
  activeTeamId,
  onSelectTeam,
  activeTeam,
  teamMembers,
  currentMember,
  teamDocuments,
  selectedTeamDocId,
  onSelectTeamDoc,
  teamComments,
  teamResources,
  teamLoading,
  initialInviteCode = '',
  onCreateTeam,
  onJoinTeam,
  onRegenerateInvite,
  onUpdateTeamSettings,
  onUpdateMemberRole,
  onRemoveOrLeave,
  onLogTeamWords,
  onCreateTeamDoc,
  onSaveTeamDoc,
  onDeleteTeamDoc,
  onPostComment,
  onToggleResolveComment,
  onDeleteComment,
  onSaveTeamResource,
  onDeleteTeamResource,
}: TeamWorkspaceProps) {
  const [subTab, setSubTab] = useState<'drafts' | 'resources' | 'roster'>('drafts');

  // Onboarding / Create / Join modal state
  const [createName, setCreateName] = useState('');
  const [createDesc, setCreateDesc] = useState('');
  const [createGoal, setCreateGoal] = useState('25000');
  const [createDefaultRole, setCreateDefaultRole] = useState<InviteDefaultRole>('editor');
  const [creatingTeam, setCreatingTeam] = useState(false);

  const [joinCode, setJoinCode] = useState(initialInviteCode);
  const [joiningTeam, setJoiningTeam] = useState(false);
  const [joinFeedback, setJoinFeedback] = useState<{ ok: boolean; message: string } | null>(null);
  const [teamModalMode, setTeamModalMode] = useState<'none' | 'create' | 'join'>('none');

  // Active shared editor state
  const activeDoc = useMemo(
    () => teamDocuments.find((d) => d.id === selectedTeamDocId) || teamDocuments[0] || null,
    [teamDocuments, selectedTeamDocId]
  );
  const [draftTitle, setDraftTitle] = useState('');
  const [draftContent, setDraftContent] = useState('');
  const [savingDoc, setSavingDoc] = useState(false);
  const [docNotice, setDocNotice] = useState('');
  const [remoteUpdatePending, setRemoteUpdatePending] = useState(false);
  const [draftStyle, setDraftStyle] = useState<DraftTypographyStyle>(() => loadDraftTypography());
  const teamTextareaRef = useRef<HTMLTextAreaElement | null>(null);

  const handleChangeDraftStyle = (patch: Partial<DraftTypographyStyle>) => {
    setDraftStyle((prev) => {
      const next = { ...prev, ...patch };
      saveDraftTypography(next);
      return next;
    });
  };

  const handleFormatTeamParagraph = (action: ParagraphBlockAction) => {
    const el = teamTextareaRef.current;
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
      if (teamTextareaRef.current) {
        teamTextareaRef.current.focus();
        teamTextareaRef.current.setSelectionRange(nextCursorStart, nextCursorEnd);
      }
    });
  };

  // Comments
  const [commentBody, setCommentBody] = useState('');
  const [postingComment, setPostingComment] = useState(false);

  // Team quick word log & invite copy
  const [quickWords, setQuickWords] = useState('500');
  const [showLogInput, setShowLogInput] = useState(false);
  const [copiedInvite, setCopiedInvite] = useState(false);

  // Shared Resource modal
  const [resModalOpen, setResModalOpen] = useState(false);
  const [resKind, setResKind] = useState<ResourceKind>('online');
  const [resTitle, setResTitle] = useState('');
  const [resUrl, setResUrl] = useState('');
  const [resLocation, setResLocation] = useState('');
  const [resContent, setResContent] = useState('');
  const [savingRes, setSavingRes] = useState(false);

  // Team settings edit state
  const [editTeamName, setEditTeamName] = useState('');
  const [editTeamDesc, setEditTeamDesc] = useState('');
  const [editTeamGoal, setEditTeamGoal] = useState('');
  const [regenRole, setRegenRole] = useState<InviteDefaultRole>('editor');
  const [savingSettings, setSavingSettings] = useState(false);

  useEffect(() => {
    if (initialInviteCode) {
      setJoinCode(initialInviteCode);
    }
  }, [initialInviteCode]);

  useEffect(() => {
    if (activeTeam) {
      setEditTeamName(activeTeam.name);
      setEditTeamDesc(activeTeam.description);
      setEditTeamGoal(String(activeTeam.sprintGoalWords));
    }
  }, [activeTeam?.id, activeTeam?.name, activeTeam?.description, activeTeam?.sprintGoalWords]);

  // Sync editor when switching docs or when remote updates arrive while clean
  const isDirty = Boolean(
    activeDoc && (draftTitle !== activeDoc.title || draftContent !== activeDoc.content)
  );

  useEffect(() => {
    if (!activeDoc) {
      setDraftTitle('');
      setDraftContent('');
      setRemoteUpdatePending(false);
      return;
    }
    setDraftTitle(activeDoc.title);
    setDraftContent(activeDoc.content);
    setRemoteUpdatePending(false);
  }, [activeDoc?.id]);

  useEffect(() => {
    if (!activeDoc) return;
    if (!isDirty) {
      setDraftTitle(activeDoc.title);
      setDraftContent(activeDoc.content);
      setRemoteUpdatePending(false);
    } else if (
      activeDoc.lastEditedByUid !== currentUid &&
      (activeDoc.title !== draftTitle || activeDoc.content !== draftContent)
    ) {
      setRemoteUpdatePending(true);
    }
  }, [activeDoc?.updatedAt?.toMillis?.(), activeDoc?.content, activeDoc?.title]);

  const canEdit = currentMember?.role === 'owner' || currentMember?.role === 'editor';
  const isOwner = currentMember?.role === 'owner';

  const totalTeamWords = useMemo(
    () => teamMembers.reduce((sum, m) => sum + (m.wordsContributed || 0), 0),
    [teamMembers]
  );

  const teamPct = activeTeam
    ? Math.min(100, Math.round((totalTeamWords / Math.max(1, activeTeam.sprintGoalWords)) * 100))
    : 0;

  const handleCreateSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!createName.trim()) return;
    setCreatingTeam(true);
    try {
      await onCreateTeam({
        name: createName,
        description: createDesc,
        sprintGoalWords: parseInt(createGoal, 10) || 25000,
        defaultInviteRole: createDefaultRole,
      });
      setCreateName('');
      setCreateDesc('');
      setTeamModalMode('none');
    } finally {
      setCreatingTeam(false);
    }
  };

  const handleJoinSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!joinCode.trim()) return;
    setJoiningTeam(true);
    setJoinFeedback(null);
    try {
      const res = await onJoinTeam(joinCode);
      setJoinFeedback(res);
      if (res.ok) {
        setJoinCode('');
        setTeamModalMode('none');
      }
    } finally {
      setJoiningTeam(false);
    }
  };

  const handleCopyInviteLink = async () => {
    if (!activeTeam) return;
    const shareUrl = `${window.location.origin}${window.location.pathname}?join=${encodeURIComponent(
      activeTeam.inviteCode
    )}`;
    try {
      await navigator.clipboard.writeText(shareUrl);
      setCopiedInvite(true);
      window.setTimeout(() => setCopiedInvite(false), 2500);
    } catch {
      // Clipboard blocked fallback omitted
    }
  };

  const handleSaveDoc = async () => {
    if (!activeTeam || !activeDoc || !canEdit || !isDirty) return;
    setSavingDoc(true);
    try {
      const added = await onSaveTeamDoc(activeTeam.id, activeDoc, {
        title: draftTitle,
        content: draftContent,
      });
      setRemoteUpdatePending(false);
      setDocNotice(added > 0 ? `Synced · +${added} words credited` : 'Synced to team');
      window.setTimeout(() => setDocNotice(''), 3000);
    } finally {
      setSavingDoc(false);
    }
  };

  const handlePostComment = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeTeam || !activeDoc || !commentBody.trim()) return;
    setPostingComment(true);
    try {
      await onPostComment(activeTeam.id, activeDoc.id, commentBody);
      setCommentBody('');
    } finally {
      setPostingComment(false);
    }
  };

  const handleCreateTeamResource = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeTeam || !resTitle.trim()) return;
    setSavingRes(true);
    try {
      await onSaveTeamResource(activeTeam.id, {
        kind: resKind,
        title: resTitle,
        url: resKind === 'online' ? sanitizeExternalUrl(resUrl) || resUrl.trim() : '',
        location: resKind === 'offline' ? resLocation : '',
        content: resContent,
      });
      setResTitle('');
      setResUrl('');
      setResLocation('');
      setResContent('');
      setResModalOpen(false);
    } finally {
      setSavingRes(false);
    }
  };

  // Empty Onboarding View (no teams joined yet)
  if (memberships.length === 0) {
    return (
      <div className="space-y-6">
        <section className="border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-[#131720] rounded-xl p-6 sm:p-8">
          <div className="max-w-2xl">
            <h1 className="font-serif text-2xl font-semibold text-zinc-900 dark:text-zinc-100">
              Team Writing Collaboration
            </h1>
            <p className="mt-2 text-sm text-zinc-600 dark:text-zinc-400 leading-relaxed">
              Co-author shared manuscripts in real time, track combined word sprints, share
              research links, and exchange editorial review comments with collaborators.
            </p>
          </div>
        </section>

        <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
          {/* Create Team Form */}
          <section className="border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-[#131720] rounded-xl p-6">
            <h2 className="font-serif text-lg font-semibold text-zinc-900 dark:text-zinc-100">
              Create a New Team
            </h2>
            <p className="text-xs text-zinc-500 dark:text-zinc-400 mt-1">
              Start a shared studio and invite co-authors or beta reviewers with a single link.
            </p>

            <form onSubmit={handleCreateSubmit} className="mt-5 space-y-4">
              <div>
                <label className="block text-xs font-medium text-zinc-700 dark:text-zinc-300 mb-1.5">
                  Team Name
                </label>
                <input
                  type="text"
                  required
                  maxLength={LIMITS.TEAM_NAME_MAX}
                  placeholder="e.g. Harbor Anthology Collective"
                  value={createName}
                  onChange={(e) => setCreateName(e.target.value)}
                  className="w-full px-3 py-2 text-sm rounded-lg border border-zinc-300 dark:border-zinc-700 bg-white dark:bg-[#0B0E14] text-zinc-900 dark:text-zinc-100 focus:outline-none focus:ring-2 focus:ring-blue-500"
                />
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label className="block text-xs font-medium text-zinc-700 dark:text-zinc-300 mb-1.5">
                    Shared Goal (Words)
                  </label>
                  <input
                    type="number"
                    min={LIMITS.TEAM_GOAL_MIN}
                    max={LIMITS.TEAM_GOAL_MAX}
                    required
                    value={createGoal}
                    onChange={(e) => setCreateGoal(e.target.value)}
                    className="w-full px-3 py-2 text-sm font-mono rounded-lg border border-zinc-300 dark:border-zinc-700 bg-white dark:bg-[#0B0E14] text-zinc-900 dark:text-zinc-100 focus:outline-none focus:ring-2 focus:ring-blue-500"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-zinc-700 dark:text-zinc-300 mb-1.5">
                    Default Invite Role
                  </label>
                  <select
                    value={createDefaultRole}
                    onChange={(e) => setCreateDefaultRole(e.target.value as InviteDefaultRole)}
                    className="w-full px-3 py-2 text-sm rounded-lg border border-zinc-300 dark:border-zinc-700 bg-white dark:bg-[#0B0E14] text-zinc-900 dark:text-zinc-100 focus:outline-none focus:ring-2 focus:ring-blue-500"
                  >
                    <option value="editor">Editor (Co-write &amp; Comment)</option>
                    <option value="reviewer">Reviewer (Read &amp; Comment)</option>
                  </select>
                </div>
              </div>

              <div>
                <label className="block text-xs font-medium text-zinc-700 dark:text-zinc-300 mb-1.5">
                  Focus / Charter
                </label>
                <textarea
                  rows={2}
                  maxLength={LIMITS.TEAM_DESC_MAX}
                  placeholder="Weekly critique cadence or shared manuscript scope..."
                  value={createDesc}
                  onChange={(e) => setCreateDesc(e.target.value)}
                  className="w-full px-3 py-2 text-sm rounded-lg border border-zinc-300 dark:border-zinc-700 bg-white dark:bg-[#0B0E14] text-zinc-900 dark:text-zinc-100 focus:outline-none focus:ring-2 focus:ring-blue-500"
                />
              </div>

              <button
                type="submit"
                disabled={creatingTeam}
                className="px-4 py-2 text-sm font-medium rounded-lg bg-blue-600 text-white hover:bg-blue-700 disabled:opacity-60 transition-colors"
              >
                {creatingTeam ? 'Creating Team...' : 'Create Team'}
              </button>
            </form>
          </section>

          {/* Join Team Form */}
          <section className="border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-[#131720] rounded-xl p-6 flex flex-col justify-between">
            <div>
              <h2 className="font-serif text-lg font-semibold text-zinc-900 dark:text-zinc-100">
                Join an Existing Team
              </h2>
              <p className="text-xs text-zinc-500 dark:text-zinc-400 mt-1">
                Enter the invite code shared by a teammate (for example, DL-8F4K2A).
              </p>

              <form onSubmit={handleJoinSubmit} className="mt-5 space-y-4">
                <div>
                  <label className="block text-xs font-medium text-zinc-700 dark:text-zinc-300 mb-1.5">
                    Invite Code
                  </label>
                  <input
                    type="text"
                    required
                    maxLength={32}
                    placeholder="DL-XXXXXX"
                    value={joinCode}
                    onChange={(e) => setJoinCode(e.target.value.toUpperCase())}
                    className="w-full px-3 py-2 text-sm font-mono uppercase rounded-lg border border-zinc-300 dark:border-zinc-700 bg-white dark:bg-[#0B0E14] text-zinc-900 dark:text-zinc-100 focus:outline-none focus:ring-2 focus:ring-blue-500"
                  />
                </div>

                {joinFeedback && (
                  <p
                    className={`text-xs font-medium ${
                      joinFeedback.ok
                        ? 'text-emerald-600 dark:text-emerald-400'
                        : 'text-red-600 dark:text-red-400'
                    }`}
                  >
                    {joinFeedback.message}
                  </p>
                )}

                <button
                  type="submit"
                  disabled={joiningTeam}
                  className="inline-flex items-center gap-2 px-4 py-2 text-sm font-medium rounded-lg border border-zinc-300 dark:border-zinc-700 text-zinc-800 dark:text-zinc-100 hover:bg-zinc-100 dark:hover:bg-zinc-800 disabled:opacity-60 transition-colors"
                >
                  <UserPlus className="w-4 h-4" />
                  <span>{joiningTeam ? 'Joining...' : 'Join Team'}</span>
                </button>
              </form>
            </div>

            <p className="mt-6 pt-4 border-t border-zinc-100 dark:border-zinc-800 text-xs text-zinc-500 dark:text-zinc-400">
              Your personal manuscripts, sessions, and private notes always stay private unless you
              explicitly create or edit inside a shared team.
            </p>
          </section>
        </div>
      </div>
    );
  }

  return (
    <div className="space-y-6">
      {/* Team Switcher & Sprint Progress Header */}
      <section className="border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-[#131720] rounded-xl p-6 space-y-5">
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
          <div className="flex flex-wrap items-center gap-3">
            <Users className="w-5 h-5 text-blue-600 dark:text-blue-400 shrink-0" />
            <select
              value={activeTeamId}
              onChange={(e) => onSelectTeam(e.target.value)}
              className="font-serif text-lg font-semibold bg-transparent text-zinc-900 dark:text-zinc-100 border-b border-zinc-300 dark:border-zinc-700 pb-0.5 pr-4 focus:outline-none focus:border-blue-600"
            >
              {memberships.map((m) => (
                <option
                  key={m.teamId}
                  value={m.teamId}
                  className="bg-white dark:bg-[#131720] text-sm font-sans"
                >
                  {m.teamName}
                </option>
              ))}
            </select>

            {activeTeam && currentMember && (
              <span className="text-xs text-zinc-500 dark:text-zinc-400">
                {teamMembers.length} {teamMembers.length === 1 ? 'member' : 'members'} · Role:{' '}
                <span className="capitalize font-medium text-zinc-700 dark:text-zinc-200">
                  {currentMember.role}
                </span>
              </span>
            )}
          </div>

          <div className="flex flex-wrap items-center gap-2 shrink-0">
            {activeTeam && (
              <>
                <button
                  type="button"
                  onClick={handleCopyInviteLink}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-lg border border-zinc-300 dark:border-zinc-700 text-zinc-700 dark:text-zinc-200 hover:bg-zinc-100 dark:hover:bg-zinc-800 transition-colors whitespace-nowrap"
                >
                  {copiedInvite ? <Check className="w-3.5 h-3.5 text-emerald-600" /> : <Copy className="w-3.5 h-3.5" />}
                  <span>
                    {copiedInvite ? 'Invite Link Copied' : `Invite: ${activeTeam.inviteCode}`}
                  </span>
                </button>

                <button
                  type="button"
                  onClick={() => setShowLogInput((v) => !v)}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-lg bg-blue-600 text-white hover:bg-blue-700 transition-colors whitespace-nowrap"
                >
                  <Plus className="w-3.5 h-3.5" />
                  <span>Log Team Words</span>
                </button>
              </>
            )}

            <button
              type="button"
              onClick={() => setTeamModalMode('join')}
              className="px-3 py-1.5 text-xs font-medium rounded-lg border border-zinc-200 dark:border-zinc-700 text-zinc-600 dark:text-zinc-300 hover:bg-zinc-100 dark:hover:bg-zinc-800 transition-colors whitespace-nowrap"
            >
              Join Code
            </button>
            <button
              type="button"
              onClick={() => setTeamModalMode('create')}
              className="px-3 py-1.5 text-xs font-medium rounded-lg border border-zinc-200 dark:border-zinc-700 text-zinc-600 dark:text-zinc-300 hover:bg-zinc-100 dark:hover:bg-zinc-800 transition-colors whitespace-nowrap"
            >
              New Team
            </button>
          </div>
        </div>

        {/* Inline Log Team Words Bar */}
        {showLogInput && activeTeam && (
          <div className="pt-3 border-t border-zinc-100 dark:border-zinc-800 flex flex-wrap items-center gap-3">
            <span className="text-xs font-medium text-zinc-700 dark:text-zinc-300">
              Add words to your team contribution:
            </span>
            <input
              type="number"
              min={1}
              max={LIMITS.SESSION_WORDS_MAX}
              value={quickWords}
              onChange={(e) => setQuickWords(e.target.value)}
              className="w-28 px-2.5 py-1.5 text-xs font-mono rounded-lg border border-zinc-300 dark:border-zinc-700 bg-zinc-50 dark:bg-[#0B0E14] text-zinc-900 dark:text-zinc-100"
            />
            <button
              type="button"
              onClick={async () => {
                const n = parseInt(quickWords, 10);
                if (n > 0) {
                  await onLogTeamWords(activeTeam.id, n);
                  setShowLogInput(false);
                }
              }}
              className="px-3 py-1.5 text-xs font-medium rounded-lg bg-emerald-600 text-white hover:bg-emerald-700 transition-colors"
            >
              Credit Words
            </button>
            <button
              type="button"
              onClick={() => setShowLogInput(false)}
              className="text-xs text-zinc-500 hover:text-zinc-800 dark:hover:text-zinc-200"
            >
              Cancel
            </button>
          </div>
        )}

        {/* Shared Team Sprint Goal Progress */}
        {activeTeam && (
          <div className="space-y-2">
            <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
              <span className="text-zinc-600 dark:text-zinc-400">
                {activeTeam.description || 'Shared team word target'}
              </span>
              <span className="font-mono text-zinc-900 dark:text-zinc-100 tabular-nums">
                {formatNumber(totalTeamWords)} / {formatNumber(activeTeam.sprintGoalWords)} words (
                {teamPct}%)
              </span>
            </div>
            <div className="w-full h-2 rounded-full bg-zinc-100 dark:bg-zinc-800 overflow-hidden">
              <div
                className={`h-full rounded-full transition-all duration-300 ${
                  teamPct >= 100 ? 'bg-emerald-600 dark:bg-emerald-500' : 'bg-blue-600 dark:bg-blue-500'
                }`}
                style={{ width: `${teamPct}%` }}
              />
            </div>
          </div>
        )}

        {/* Sub-navigation Tabs */}
        <div className="flex flex-wrap items-center gap-1 p-1 bg-zinc-100 dark:bg-zinc-900 rounded-lg border border-zinc-200 dark:border-zinc-800 w-fit">
          {(
            [
              { key: 'drafts', label: `Shared Drafts (${teamDocuments.length})` },
              { key: 'resources', label: `Shared Resources (${teamResources.length})` },
              { key: 'roster', label: `Members & Settings (${teamMembers.length})` },
            ] as const
          ).map((t) => (
            <button
              key={t.key}
              type="button"
              onClick={() => setSubTab(t.key)}
              className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 tabular-nums ${
                subTab === t.key
                  ? 'bg-white dark:bg-zinc-800 text-zinc-900 dark:text-zinc-100 shadow-xs'
                  : 'text-zinc-600 dark:text-zinc-400 hover:text-zinc-900 dark:hover:text-zinc-100'
              }`}
            >
              {t.label}
            </button>
          ))}
        </div>
      </section>

      {teamLoading && !activeTeam ? (
        <div className="h-64 rounded-xl border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-[#131720] animate-pulse" />
      ) : (
        <>
          {/* TAB 1: Shared Drafts & Review Comments */}
          {subTab === 'drafts' && activeTeam && (
            <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
              {/* Shared Documents List */}
              <aside className="lg:col-span-3 border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-[#131720] rounded-xl p-4 space-y-3">
                <div className="flex items-center justify-between gap-2">
                  <h2 className="font-serif text-base font-semibold text-zinc-900 dark:text-zinc-100">
                    Shared Drafts
                  </h2>
                  {canEdit && (
                    <button
                      type="button"
                      onClick={() =>
                        void onCreateTeamDoc(activeTeam.id, {
                          title: `Shared Draft ${teamDocuments.length + 1}`,
                          content: '',
                        })
                      }
                      className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium rounded-lg bg-blue-600 text-white hover:bg-blue-700 transition-colors whitespace-nowrap"
                    >
                      <Plus className="w-3.5 h-3.5" />
                      <span>New</span>
                    </button>
                  )}
                </div>

                {teamDocuments.length === 0 ? (
                  <p className="py-6 text-center text-xs text-zinc-500 dark:text-zinc-400">
                    {canEdit
                      ? 'Create a shared manuscript to co-write with your team.'
                      : 'No shared manuscripts yet.'}
                  </p>
                ) : (
                  <div className="divide-y divide-zinc-100 dark:divide-zinc-800 max-h-[420px] overflow-y-auto">
                    {teamDocuments.map((docItem) => {
                      const selected = activeDoc?.id === docItem.id;
                      return (
                        <button
                          key={docItem.id}
                          type="button"
                          onClick={() => onSelectTeamDoc(docItem.id)}
                          className={`w-full text-left py-2.5 px-2.5 rounded-lg transition-colors ${
                            selected
                              ? 'bg-blue-50/80 dark:bg-blue-950/40 text-zinc-900 dark:text-zinc-100'
                              : 'hover:bg-zinc-50 dark:hover:bg-zinc-900/50 text-zinc-700 dark:text-zinc-300'
                          }`}
                        >
                          <div className="flex items-center justify-between gap-2">
                            <span className="text-sm font-medium truncate">{docItem.title}</span>
                            <span className="font-mono text-[11px] text-zinc-500 tabular-nums shrink-0">
                              {formatNumber(docItem.wordCount)}w
                            </span>
                          </div>
                          <p className="text-[11px] text-zinc-500 dark:text-zinc-400 mt-0.5 truncate">
                            Edited by {docItem.lastEditedByName}
                          </p>
                        </button>
                      );
                    })}
                  </div>
                )}
              </aside>

              {/* Center Collaborative Editor */}
              <section className="lg:col-span-6 border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-[#131720] rounded-xl flex flex-col">
                {!activeDoc ? (
                  <div className="p-12 text-center space-y-3">
                    <FileText className="w-8 h-8 text-zinc-400 mx-auto" />
                    <h3 className="font-serif text-lg font-semibold text-zinc-900 dark:text-zinc-100">
                      No shared draft selected
                    </h3>
                    <p className="text-xs text-zinc-500 dark:text-zinc-400 max-w-sm mx-auto">
                      Co-authors with Editor or Owner roles can draft here while Reviewers leave
                      comment feedback.
                    </p>
                  </div>
                ) : (
                  <>
                    <div className="px-5 py-3.5 border-b border-zinc-100 dark:border-zinc-800 flex flex-wrap items-center justify-between gap-3">
                      <div className="text-xs text-zinc-500 dark:text-zinc-400">
                        Last edited by{' '}
                        <span className="font-medium text-zinc-800 dark:text-zinc-200">
                          {activeDoc.lastEditedByName}
                        </span>
                        {!canEdit && ' · Read-only reviewer access'}
                      </div>

                      <div className="flex items-center gap-2">
                        {remoteUpdatePending && (
                          <button
                            type="button"
                            onClick={() => {
                              setDraftTitle(activeDoc.title);
                              setDraftContent(activeDoc.content);
                              setRemoteUpdatePending(false);
                            }}
                            className="inline-flex items-center gap-1 px-2.5 py-1 text-xs font-medium rounded-lg bg-amber-100 dark:bg-amber-950/60 text-amber-800 dark:text-amber-300"
                          >
                            <RefreshCw className="w-3 h-3" />
                            <span>Load Teammate Update</span>
                          </button>
                        )}
                        {canEdit && (
                          <button
                            type="button"
                            onClick={handleSaveDoc}
                            disabled={savingDoc || !isDirty}
                            className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-lg bg-blue-600 text-white hover:bg-blue-700 disabled:opacity-50 transition-colors"
                          >
                            <Save className="w-3.5 h-3.5" />
                            <span>{savingDoc ? 'Syncing...' : isDirty ? 'Save & Sync' : 'Synced'}</span>
                          </button>
                        )}
                        {(isOwner || (canEdit && activeDoc.createdByUid === currentUid)) && (
                          <button
                            type="button"
                            onClick={() => void onDeleteTeamDoc(activeTeam.id, activeDoc.id)}
                            className="p-1.5 rounded-lg text-zinc-400 hover:text-red-600 dark:hover:text-red-400 hover:bg-zinc-100 dark:hover:bg-zinc-800"
                            title="Delete shared draft"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        )}
                      </div>
                    </div>

                    <DraftFormatBar
                      styleState={draftStyle}
                      onChangeStyle={handleChangeDraftStyle}
                      onFormatParagraph={handleFormatTeamParagraph}
                      allowParagraphEdits={canEdit}
                    />

                    <div className="p-6 space-y-4">
                      <div className={draftStyle.paragraphSpacing ? 'max-w-[65ch] mx-auto space-y-4' : 'space-y-4'}>
                        <input
                          type="text"
                          readOnly={!canEdit}
                          maxLength={LIMITS.DOC_TITLE_MAX}
                          value={draftTitle}
                          onChange={(e) => setDraftTitle(e.target.value)}
                          className={`w-full text-2xl font-semibold bg-transparent text-zinc-900 dark:text-zinc-50 focus:outline-none ${getDraftTitleFontClass(
                            draftStyle.fontId
                          )}`}
                        />
                        <textarea
                          ref={teamTextareaRef}
                          readOnly={!canEdit}
                          rows={16}
                          maxLength={LIMITS.DOC_CONTENT_MAX}
                          value={draftContent}
                          onChange={(e) => setDraftContent(e.target.value)}
                          placeholder={
                            canEdit
                              ? 'Write collaboratively with your team...'
                              : 'This draft is empty.'
                          }
                          className={`w-full block resize-y bg-transparent text-zinc-800 dark:text-zinc-200 focus:outline-none ${getDraftEditorClasses(
                            draftStyle
                          )}`}
                        />
                      </div>
                    </div>

                    <div className="px-6 py-3 border-t border-zinc-100 dark:border-zinc-800 flex items-center justify-between text-xs text-zinc-500 dark:text-zinc-400">
                      <span className="font-mono tabular-nums">
                        {formatNumber(countWords(draftContent))} words
                      </span>
                      <span className="text-emerald-600 dark:text-emerald-400 font-medium">
                        {docNotice}
                      </span>
                    </div>
                  </>
                )}
              </section>

              {/* Right Column: Review Comments Thread */}
              <aside className="lg:col-span-3 border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-[#131720] rounded-xl p-4 space-y-4">
                <div className="flex items-center justify-between pb-2.5 border-b border-zinc-100 dark:border-zinc-800">
                  <div className="flex items-center gap-1.5">
                    <MessageSquare className="w-4 h-4 text-blue-600 dark:text-blue-400" />
                    <h3 className="font-serif text-base font-semibold text-zinc-900 dark:text-zinc-100">
                      Review Notes
                    </h3>
                  </div>
                  <span className="font-mono text-xs text-zinc-500 tabular-nums">
                    {teamComments.length}
                  </span>
                </div>

                {activeDoc ? (
                  <>
                    <div className="divide-y divide-zinc-100 dark:divide-zinc-800 max-h-[340px] overflow-y-auto">
                      {teamComments.length === 0 ? (
                        <p className="py-6 text-center text-xs text-zinc-500 dark:text-zinc-400">
                          No review comments on this draft yet.
                        </p>
                      ) : (
                        teamComments.map((c) => (
                          <div key={c.id} className="py-3 space-y-1.5">
                            <div className="flex items-center justify-between gap-2 text-xs">
                              <span className="font-semibold text-zinc-900 dark:text-zinc-100 truncate">
                                {c.authorName}
                              </span>
                              <span className="text-[11px] text-zinc-500 dark:text-zinc-400 shrink-0">
                                {c.resolved ? 'Resolved' : 'Open'}
                              </span>
                            </div>
                            <p
                              className={`text-xs leading-relaxed whitespace-pre-wrap ${
                                c.resolved
                                  ? 'text-zinc-400 dark:text-zinc-500 line-through'
                                  : 'text-zinc-700 dark:text-zinc-300'
                              }`}
                            >
                              {c.body}
                            </p>
                            <div className="flex items-center gap-3 text-[11px] text-zinc-500">
                              {(canEdit || c.authorUid === currentUid) && (
                                <button
                                  type="button"
                                  onClick={() =>
                                    void onToggleResolveComment(activeTeam.id, activeDoc.id, c)
                                  }
                                  className="hover:text-zinc-900 dark:hover:text-zinc-100 font-medium"
                                >
                                  {c.resolved ? 'Reopen' : 'Resolve'}
                                </button>
                              )}
                              {(isOwner || c.authorUid === currentUid) && (
                                <button
                                  type="button"
                                  onClick={() =>
                                    void onDeleteComment(activeTeam.id, activeDoc.id, c.id)
                                  }
                                  className="hover:text-red-600 dark:hover:text-red-400"
                                >
                                  Delete
                                </button>
                              )}
                            </div>
                          </div>
                        ))
                      )}
                    </div>

                    <form onSubmit={handlePostComment} className="space-y-2 pt-2 border-t border-zinc-100 dark:border-zinc-800">
                      <textarea
                        rows={3}
                        maxLength={LIMITS.TEAM_COMMENT_MAX}
                        placeholder="Add editorial feedback or note..."
                        value={commentBody}
                        onChange={(e) => setCommentBody(e.target.value)}
                        className="w-full px-3 py-2 text-xs rounded-lg border border-zinc-300 dark:border-zinc-700 bg-zinc-50 dark:bg-[#0B0E14] text-zinc-900 dark:text-zinc-100 focus:outline-none focus:ring-2 focus:ring-blue-500"
                      />
                      <button
                        type="submit"
                        disabled={postingComment || !commentBody.trim()}
                        className="w-full py-1.5 px-3 text-xs font-medium rounded-lg bg-blue-600 text-white hover:bg-blue-700 disabled:opacity-50 transition-colors"
                      >
                        {postingComment ? 'Posting...' : 'Post Comment'}
                      </button>
                    </form>
                  </>
                ) : (
                  <p className="text-xs text-zinc-500 py-4 text-center">
                    Select a draft to view comments.
                  </p>
                )}
              </aside>
            </div>
          )}

          {/* TAB 2: Shared Team Resources */}
          {subTab === 'resources' && activeTeam && (
            <section className="space-y-4">
              <div className="flex items-center justify-between gap-4">
                <p className="text-xs text-zinc-500 dark:text-zinc-400">
                  Shared online citations, offline archive locations, and team notes.
                </p>
                {canEdit && (
                  <button
                    type="button"
                    onClick={() => setResModalOpen(true)}
                    className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium rounded-lg bg-blue-600 text-white hover:bg-blue-700 transition-colors whitespace-nowrap"
                  >
                    <Plus className="w-3.5 h-3.5" />
                    <span>Share Resource</span>
                  </button>
                )}
              </div>

              {teamResources.length === 0 ? (
                <div className="border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-[#131720] rounded-xl p-10 text-center">
                  <p className="text-sm text-zinc-500 dark:text-zinc-400">
                    No shared team resources yet.
                  </p>
                </div>
              ) : (
                <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
                  {teamResources.map((item) => {
                    const safeUrl = sanitizeExternalUrl(item.url);
                    return (
                      <article
                        key={item.id}
                        className="border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-[#131720] rounded-xl p-5 flex flex-col justify-between gap-3"
                      >
                        <div className="space-y-2">
                          <div className="flex items-center justify-between gap-2 text-xs text-zinc-500 dark:text-zinc-400">
                            <span className="inline-flex items-center gap-1.5">
                              {item.kind === 'online' ? (
                                <Globe className="w-3.5 h-3.5 text-blue-600 dark:text-blue-400" />
                              ) : item.kind === 'offline' ? (
                                <HardDrive className="w-3.5 h-3.5 text-amber-600 dark:text-amber-500" />
                              ) : (
                                <FileText className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-500" />
                              )}
                              <span>
                                {item.kind === 'online'
                                  ? 'Online Link'
                                  : item.kind === 'offline'
                                  ? 'Offline Source'
                                  : 'Team Note'}{' '}
                                · {item.authorName}
                              </span>
                            </span>
                            {(isOwner || (canEdit && item.authorUid === currentUid)) && (
                              <button
                                type="button"
                                onClick={() => void onDeleteTeamResource(activeTeam.id, item.id)}
                                className="p-1 text-zinc-400 hover:text-red-600 dark:hover:text-red-400"
                              >
                                <Trash2 className="w-3.5 h-3.5" />
                              </button>
                            )}
                          </div>
                          <h3 className="font-serif text-base font-semibold text-zinc-900 dark:text-zinc-100">
                            {item.title}
                          </h3>
                          {item.kind === 'online' && safeUrl && (
                            <a
                              href={safeUrl}
                              target="_blank"
                              rel="noopener noreferrer"
                              className="inline-flex items-center gap-1 text-xs text-blue-600 dark:text-blue-400 hover:underline break-all"
                            >
                              <ExternalLink className="w-3.5 h-3.5 shrink-0" />
                              <span>{safeUrl}</span>
                            </a>
                          )}
                          {item.kind === 'offline' && item.location && (
                            <p className="font-mono text-xs text-zinc-600 dark:text-zinc-300 break-all">
                              {item.location}
                            </p>
                          )}
                          {item.content && (
                            <p className="text-xs text-zinc-600 dark:text-zinc-400 whitespace-pre-wrap">
                              {item.content}
                            </p>
                          )}
                        </div>
                      </article>
                    );
                  })}
                </div>
              )}
            </section>
          )}

          {/* TAB 3: Roster, Contributions & Team Settings */}
          {subTab === 'roster' && activeTeam && (
            <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
              <section className="lg:col-span-7 border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-[#131720] rounded-xl p-6 space-y-4">
                <h2 className="font-serif text-lg font-semibold text-zinc-900 dark:text-zinc-100">
                  Team Members &amp; Contributions
                </h2>
                <div className="divide-y divide-zinc-100 dark:divide-zinc-800">
                  {teamMembers.map((m) => {
                    const sharePct =
                      totalTeamWords > 0
                        ? Math.round((m.wordsContributed / totalTeamWords) * 100)
                        : 0;
                    return (
                      <div
                        key={m.uid}
                        className="py-3.5 flex flex-wrap items-center justify-between gap-4"
                      >
                        <div>
                          <p className="text-sm font-semibold text-zinc-900 dark:text-zinc-100">
                            {m.displayName}
                            {m.uid === currentUid && (
                              <span className="ml-2 text-xs font-normal text-zinc-500">(You)</span>
                            )}
                          </p>
                          <p className="text-xs text-zinc-500 dark:text-zinc-400 capitalize">
                            {m.role} ·{' '}
                            <span className="font-mono tabular-nums">
                              {formatNumber(m.wordsContributed)} words ({sharePct}%)
                            </span>
                          </p>
                        </div>

                        <div className="flex items-center gap-2">
                          {isOwner && m.role !== 'owner' && (
                            <>
                              <select
                                value={m.role}
                                onChange={(e) =>
                                  void onUpdateMemberRole(
                                    activeTeam.id,
                                    m.uid,
                                    e.target.value as InviteDefaultRole
                                  )
                                }
                                className="px-2.5 py-1 text-xs rounded-lg border border-zinc-300 dark:border-zinc-700 bg-white dark:bg-[#0B0E14] text-zinc-700 dark:text-zinc-200"
                              >
                                <option value="editor">Editor</option>
                                <option value="reviewer">Reviewer</option>
                              </select>
                              <button
                                type="button"
                                onClick={() => void onRemoveOrLeave(activeTeam.id, m.uid)}
                                className="p-1.5 rounded-lg text-zinc-400 hover:text-red-600 dark:hover:text-red-400"
                                title="Remove member"
                              >
                                <Trash2 className="w-3.5 h-3.5" />
                              </button>
                            </>
                          )}
                          {!isOwner && m.uid === currentUid && (
                            <button
                              type="button"
                              onClick={() => void onRemoveOrLeave(activeTeam.id, m.uid)}
                              className="inline-flex items-center gap-1 px-2.5 py-1 text-xs font-medium rounded-lg border border-zinc-300 dark:border-zinc-700 text-zinc-600 dark:text-zinc-300 hover:text-red-600"
                            >
                              <LogOut className="w-3 h-3" />
                              <span>Leave Team</span>
                            </button>
                          )}
                        </div>
                      </div>
                    );
                  })}
                </div>
              </section>

              <section className="lg:col-span-5 border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-[#131720] rounded-xl p-6 space-y-5">
                <h2 className="font-serif text-lg font-semibold text-zinc-900 dark:text-zinc-100">
                  Team Settings &amp; Invite Access
                </h2>

                {isOwner ? (
                  <>
                    <form
                      onSubmit={async (e) => {
                        e.preventDefault();
                        setSavingSettings(true);
                        try {
                          await onUpdateTeamSettings(activeTeam.id, {
                            name: editTeamName,
                            description: editTeamDesc,
                            sprintGoalWords: parseInt(editTeamGoal, 10) || 25000,
                          });
                        } finally {
                          setSavingSettings(false);
                        }
                      }}
                      className="space-y-3"
                    >
                      <div>
                        <label className="block text-xs font-medium text-zinc-700 dark:text-zinc-300 mb-1">
                          Team Name
                        </label>
                        <input
                          type="text"
                          required
                          maxLength={LIMITS.TEAM_NAME_MAX}
                          value={editTeamName}
                          onChange={(e) => setEditTeamName(e.target.value)}
                          className="w-full px-3 py-1.5 text-sm rounded-lg border border-zinc-300 dark:border-zinc-700 bg-white dark:bg-[#0B0E14]"
                        />
                      </div>
                      <div>
                        <label className="block text-xs font-medium text-zinc-700 dark:text-zinc-300 mb-1">
                          Shared Goal (Words)
                        </label>
                        <input
                          type="number"
                          min={LIMITS.TEAM_GOAL_MIN}
                          max={LIMITS.TEAM_GOAL_MAX}
                          value={editTeamGoal}
                          onChange={(e) => setEditTeamGoal(e.target.value)}
                          className="w-full px-3 py-1.5 text-sm font-mono rounded-lg border border-zinc-300 dark:border-zinc-700 bg-white dark:bg-[#0B0E14]"
                        />
                      </div>
                      <div>
                        <label className="block text-xs font-medium text-zinc-700 dark:text-zinc-300 mb-1">
                          Charter / Description
                        </label>
                        <textarea
                          rows={2}
                          maxLength={LIMITS.TEAM_DESC_MAX}
                          value={editTeamDesc}
                          onChange={(e) => setEditTeamDesc(e.target.value)}
                          className="w-full px-3 py-1.5 text-sm rounded-lg border border-zinc-300 dark:border-zinc-700 bg-white dark:bg-[#0B0E14]"
                        />
                      </div>
                      <button
                        type="submit"
                        disabled={savingSettings}
                        className="px-4 py-1.5 text-xs font-medium rounded-lg bg-blue-600 text-white hover:bg-blue-700"
                      >
                        {savingSettings ? 'Saving...' : 'Save Team Details'}
                      </button>
                    </form>

                    <div className="pt-4 border-t border-zinc-100 dark:border-zinc-800 space-y-3">
                      <p className="text-xs font-medium text-zinc-700 dark:text-zinc-300">
                        Rotate Invite Code:{' '}
                        <span className="font-mono text-zinc-900 dark:text-zinc-100">
                          {activeTeam.inviteCode}
                        </span>
                      </p>
                      <div className="flex items-center gap-2">
                        <select
                          value={regenRole}
                          onChange={(e) => setRegenRole(e.target.value as InviteDefaultRole)}
                          className="px-2.5 py-1.5 text-xs rounded-lg border border-zinc-300 dark:border-zinc-700 bg-white dark:bg-[#0B0E14]"
                        >
                          <option value="editor">New code grants Editor</option>
                          <option value="reviewer">New code grants Reviewer</option>
                        </select>
                        <button
                          type="button"
                          onClick={() => void onRegenerateInvite(activeTeam, regenRole)}
                          className="px-3 py-1.5 text-xs font-medium rounded-lg border border-zinc-300 dark:border-zinc-700 hover:bg-zinc-100 dark:hover:bg-zinc-800"
                        >
                          Rotate Code
                        </button>
                      </div>
                    </div>
                  </>
                ) : (
                  <p className="text-xs text-zinc-500 dark:text-zinc-400 leading-relaxed">
                    You have <span className="capitalize font-medium">{currentMember?.role}</span>{' '}
                    permissions on this team. Only the team owner can adjust roles, rotate invite
                    codes, or change the shared sprint target.
                  </p>
                )}
              </section>
            </div>
          )}
        </>
      )}

      {/* Modal: Create or Join Another Team */}
      {teamModalMode !== 'none' && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 backdrop-blur-xs p-4">
          <div className="w-full max-w-md rounded-xl border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-[#131720] p-6">
            <div className="flex items-center justify-between pb-3 border-b border-zinc-100 dark:border-zinc-800">
              <h2 className="font-serif text-lg font-semibold text-zinc-900 dark:text-zinc-100">
                {teamModalMode === 'create' ? 'Create Team' : 'Join Team by Code'}
              </h2>
              <button
                type="button"
                onClick={() => setTeamModalMode('none')}
                className="p-1.5 rounded-lg text-zinc-500 hover:bg-zinc-100 dark:hover:bg-zinc-800"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {teamModalMode === 'create' ? (
              <form onSubmit={handleCreateSubmit} className="mt-4 space-y-4">
                <div>
                  <label className="block text-xs font-medium mb-1">Team Name</label>
                  <input
                    type="text"
                    required
                    maxLength={LIMITS.TEAM_NAME_MAX}
                    value={createName}
                    onChange={(e) => setCreateName(e.target.value)}
                    className="w-full px-3 py-2 text-sm rounded-lg border border-zinc-300 dark:border-zinc-700 bg-white dark:bg-[#0B0E14]"
                  />
                </div>
                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <label className="block text-xs font-medium mb-1">Goal (Words)</label>
                    <input
                      type="number"
                      min={LIMITS.TEAM_GOAL_MIN}
                      max={LIMITS.TEAM_GOAL_MAX}
                      value={createGoal}
                      onChange={(e) => setCreateGoal(e.target.value)}
                      className="w-full px-3 py-2 text-sm font-mono rounded-lg border border-zinc-300 dark:border-zinc-700 bg-white dark:bg-[#0B0E14]"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-medium mb-1">Invite Role</label>
                    <select
                      value={createDefaultRole}
                      onChange={(e) => setCreateDefaultRole(e.target.value as InviteDefaultRole)}
                      className="w-full px-3 py-2 text-sm rounded-lg border border-zinc-300 dark:border-zinc-700 bg-white dark:bg-[#0B0E14]"
                    >
                      <option value="editor">Editor</option>
                      <option value="reviewer">Reviewer</option>
                    </select>
                  </div>
                </div>
                <div>
                  <label className="block text-xs font-medium mb-1">Description</label>
                  <textarea
                    rows={2}
                    maxLength={LIMITS.TEAM_DESC_MAX}
                    value={createDesc}
                    onChange={(e) => setCreateDesc(e.target.value)}
                    className="w-full px-3 py-2 text-sm rounded-lg border border-zinc-300 dark:border-zinc-700 bg-white dark:bg-[#0B0E14]"
                  />
                </div>
                <div className="flex justify-end gap-2">
                  <button
                    type="button"
                    onClick={() => setTeamModalMode('none')}
                    className="px-4 py-2 text-xs font-medium rounded-lg border border-zinc-300 dark:border-zinc-700"
                  >
                    Cancel
                  </button>
                  <button
                    type="submit"
                    disabled={creatingTeam}
                    className="px-4 py-2 text-xs font-medium rounded-lg bg-blue-600 text-white hover:bg-blue-700"
                  >
                    {creatingTeam ? 'Creating...' : 'Create Team'}
                  </button>
                </div>
              </form>
            ) : (
              <form onSubmit={handleJoinSubmit} className="mt-4 space-y-4">
                <div>
                  <label className="block text-xs font-medium mb-1">Invite Code</label>
                  <input
                    type="text"
                    required
                    maxLength={32}
                    placeholder="DL-XXXXXX"
                    value={joinCode}
                    onChange={(e) => setJoinCode(e.target.value.toUpperCase())}
                    className="w-full px-3 py-2 text-sm font-mono uppercase rounded-lg border border-zinc-300 dark:border-zinc-700 bg-white dark:bg-[#0B0E14]"
                  />
                </div>
                {joinFeedback && (
                  <p
                    className={`text-xs font-medium ${
                      joinFeedback.ok ? 'text-emerald-600' : 'text-red-600'
                    }`}
                  >
                    {joinFeedback.message}
                  </p>
                )}
                <div className="flex justify-end gap-2">
                  <button
                    type="button"
                    onClick={() => setTeamModalMode('none')}
                    className="px-4 py-2 text-xs font-medium rounded-lg border border-zinc-300 dark:border-zinc-700"
                  >
                    Cancel
                  </button>
                  <button
                    type="submit"
                    disabled={joiningTeam}
                    className="px-4 py-2 text-xs font-medium rounded-lg bg-blue-600 text-white hover:bg-blue-700"
                  >
                    {joiningTeam ? 'Joining...' : 'Join Team'}
                  </button>
                </div>
              </form>
            )}
          </div>
        </div>
      )}

      {/* Modal: Share Team Resource */}
      {resModalOpen && activeTeam && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 backdrop-blur-xs p-4">
          <div className="w-full max-w-md rounded-xl border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-[#131720] p-6">
            <div className="flex items-center justify-between pb-3 border-b border-zinc-100 dark:border-zinc-800">
              <h2 className="font-serif text-lg font-semibold text-zinc-900 dark:text-zinc-100">
                Share Team Resource
              </h2>
              <button
                type="button"
                onClick={() => setResModalOpen(false)}
                className="p-1.5 rounded-lg text-zinc-500 hover:bg-zinc-100 dark:hover:bg-zinc-800"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <form onSubmit={handleCreateTeamResource} className="mt-4 space-y-4">
              <div className="grid grid-cols-3 gap-2">
                {(['online', 'offline', 'note'] as const).map((k) => (
                  <button
                    key={k}
                    type="button"
                    onClick={() => setResKind(k)}
                    className={`py-2 text-xs font-medium rounded-lg border ${
                      resKind === k
                        ? 'border-blue-600 bg-blue-50 dark:bg-blue-950/50 text-blue-700 dark:text-blue-300'
                        : 'border-zinc-200 dark:border-zinc-700'
                    }`}
                  >
                    {k === 'online' ? 'Online Link' : k === 'offline' ? 'Offline' : 'Note'}
                  </button>
                ))}
              </div>
              <div>
                <label className="block text-xs font-medium mb-1">Title</label>
                <input
                  type="text"
                  required
                  maxLength={LIMITS.RESOURCE_TITLE_MAX}
                  value={resTitle}
                  onChange={(e) => setResTitle(e.target.value)}
                  className="w-full px-3 py-2 text-sm rounded-lg border border-zinc-300 dark:border-zinc-700 bg-white dark:bg-[#0B0E14]"
                />
              </div>
              {resKind === 'online' && (
                <div>
                  <label className="block text-xs font-medium mb-1">URL</label>
                  <input
                    type="text"
                    required
                    maxLength={LIMITS.RESOURCE_URL_MAX}
                    value={resUrl}
                    onChange={(e) => setResUrl(e.target.value)}
                    placeholder="https://..."
                    className="w-full px-3 py-2 text-sm font-mono rounded-lg border border-zinc-300 dark:border-zinc-700 bg-white dark:bg-[#0B0E14]"
                  />
                </div>
              )}
              {resKind === 'offline' && (
                <div>
                  <label className="block text-xs font-medium mb-1">Offline Location / Path</label>
                  <input
                    type="text"
                    required
                    maxLength={LIMITS.RESOURCE_LOCATION_MAX}
                    value={resLocation}
                    onChange={(e) => setResLocation(e.target.value)}
                    placeholder="Archive Folder or Shelf Call Number"
                    className="w-full px-3 py-2 text-sm font-mono rounded-lg border border-zinc-300 dark:border-zinc-700 bg-white dark:bg-[#0B0E14]"
                  />
                </div>
              )}
              <div>
                <label className="block text-xs font-medium mb-1">Notes</label>
                <textarea
                  rows={3}
                  maxLength={LIMITS.RESOURCE_CONTENT_MAX}
                  value={resContent}
                  onChange={(e) => setResContent(e.target.value)}
                  className="w-full px-3 py-2 text-sm rounded-lg border border-zinc-300 dark:border-zinc-700 bg-white dark:bg-[#0B0E14]"
                />
              </div>
              <div className="flex justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setResModalOpen(false)}
                  className="px-4 py-2 text-xs font-medium rounded-lg border border-zinc-300 dark:border-zinc-700"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={savingRes}
                  className="px-4 py-2 text-xs font-medium rounded-lg bg-blue-600 text-white hover:bg-blue-700"
                >
                  {savingRes ? 'Sharing...' : 'Share with Team'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
