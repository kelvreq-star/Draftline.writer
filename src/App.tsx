import { useEffect, useMemo, useState } from 'react';
import { ErrorBoundary } from './components/ErrorBoundary';
import { EthnographyHub } from './components/EthnographyHub';
import { GoalsSyncView } from './components/GoalsSyncView';
import { LogSessionModal } from './components/LogSessionModal';
import { ManuscriptStudio } from './components/ManuscriptStudio';
import { OverviewDashboard } from './components/OverviewDashboard';
import { ProjectModal } from './components/ProjectModal';
import { ResourcesHub } from './components/ResourcesHub';
import { SignInScreen } from './components/SignInScreen';
import { TeamWorkspace } from './components/TeamWorkspace';
import { useTeamCollaboration } from './hooks/useTeamCollaboration';
import { useWritingStore } from './hooks/useWritingStore';
import { computeWritingMetrics } from './lib/writingUtils';
import type { ProjectStatus, UserSettings, WritingProject } from './types/writing';

type WorkspaceTab = 'overview' | 'manuscripts' | 'ethnography' | 'team' | 'resources' | 'goals';

const FALLBACK_SETTINGS: UserSettings = {
  id: 'default',
  ownerId: '',
  displayName: 'Writer',
  email: '',
  dailyWordGoal: 750,
  weeklyWordGoal: 4500,
  activeDays: [1, 2, 3, 4, 5, 6],
  autoBackupEnabled: true,
  themePreference: 'light',
};

function DraftlineWorkspace() {
  const store = useWritingStore();
  const [activeTab, setActiveTab] = useState<WorkspaceTab>('overview');
  const [logModalOpen, setLogModalOpen] = useState(false);
  const [logDefaultProjectId, setLogDefaultProjectId] = useState('');
  const [projectModalOpen, setProjectModalOpen] = useState(false);
  const [editingProject, setEditingProject] = useState<WritingProject | undefined>(undefined);
  const [studioProjectId, setStudioProjectId] = useState<string>('');
  const [focusMode, setFocusMode] = useState(false);
  const [inviteCodeParam] = useState<string>(() => {
    if (typeof window === 'undefined') return '';
    return new URLSearchParams(window.location.search).get('join')?.toUpperCase() || '';
  });

  const activeSettings = store.settings ?? FALLBACK_SETTINGS;
  const team = useTeamCollaboration(
    store.authReady,
    store.user?.uid ?? null,
    activeSettings.displayName || store.user?.displayName || 'Writer'
  );

  // Auto-open Team tab if user arrived via an invite link
  useEffect(() => {
    if (inviteCodeParam && store.user) {
      setActiveTab('team');
    }
  }, [inviteCodeParam, store.user]);

  // Sync Tailwind v4 dark class on <html>
  useEffect(() => {
    const isDark = activeSettings.themePreference === 'dark';
    document.documentElement.classList.toggle('dark', isDark);
  }, [activeSettings.themePreference]);

  // Ensure Focus Mode only applies when Manuscripts view is active
  useEffect(() => {
    if (activeTab !== 'manuscripts' && focusMode) {
      setFocusMode(false);
    }
  }, [activeTab, focusMode]);

  const metrics = useMemo(
    () =>
      computeWritingMetrics(
        store.sessions,
        activeSettings.dailyWordGoal,
        activeSettings.activeDays
      ),
    [store.sessions, activeSettings.dailyWordGoal, activeSettings.activeDays]
  );

  if (!store.authReady) {
    return (
      <div className="min-h-screen bg-zinc-50 dark:bg-[#0B0E14] flex items-center justify-center px-6">
        <div className="w-full max-w-md space-y-3">
          <div className="h-6 w-32 bg-zinc-200 dark:bg-zinc-800 rounded animate-pulse" />
          <div className="h-4 w-64 bg-zinc-200 dark:bg-zinc-800 rounded animate-pulse" />
        </div>
      </div>
    );
  }

  if (!store.user) {
    return <SignInScreen onSignIn={store.signInWithGoogle} authError={store.authError} />;
  }

  const handleOpenLogModal = (defaultProjId = '') => {
    setLogDefaultProjectId(defaultProjId);
    setLogModalOpen(true);
  };

  const handleOpenProjectModal = (proj?: WritingProject) => {
    setEditingProject(proj);
    setProjectModalOpen(true);
  };

  const handleSaveProject = async (
    payload: {
      title: string;
      genre: string;
      description: string;
      targetWords: number;
      currentWords: number;
      deadline: string;
      status: ProjectStatus;
    },
    editingId?: string
  ) => {
    if (editingId) {
      await store.updateProject(editingId, payload);
    } else {
      const createdId = await store.createProject(payload);
      if (createdId && activeTab === 'manuscripts') {
        setStudioProjectId(createdId);
      }
    }
  };

  const handleOpenEditorForProject = (projectId: string) => {
    setStudioProjectId(projectId);
    setActiveTab('manuscripts');
  };

  const navItems: Array<{ id: WorkspaceTab; label: string }> = [
    { id: 'overview', label: 'Overview' },
    { id: 'manuscripts', label: 'Manuscripts' },
    { id: 'ethnography', label: 'Ethnography' },
    { id: 'team', label: 'Team' },
    { id: 'resources', label: 'Resources' },
    { id: 'goals', label: 'Goals & Sync' },
  ];

  const isFocusView = focusMode && activeTab === 'manuscripts';

  return (
    <div className="min-h-screen bg-zinc-50 text-zinc-900 dark:bg-[#0B0E14] dark:text-zinc-100 flex flex-col">
      {/* Strict 3-Zone Top Bar Contract (hidden in Focus Mode) */}
      {!isFocusView && (
        <header className="w-full border-b border-zinc-200 dark:border-zinc-800 bg-white dark:bg-[#131720]">
          <div className="max-w-7xl mx-auto px-6 py-4 flex items-center justify-between gap-8">
            <button
              type="button"
              onClick={() => setActiveTab('overview')}
              className="font-serif text-xl font-semibold tracking-tight text-zinc-900 dark:text-zinc-100 whitespace-nowrap shrink-0 text-left"
            >
              Draftline
            </button>

            <nav className="hidden md:flex items-center gap-7 text-sm font-medium">
              {navItems.map((item) => {
                const active = activeTab === item.id;
                return (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => setActiveTab(item.id)}
                    className={`py-1 border-b-2 transition-colors whitespace-nowrap shrink-0 ${
                      active
                        ? 'border-blue-600 text-zinc-900 dark:text-zinc-100'
                        : 'border-transparent text-zinc-500 dark:text-zinc-400 hover:text-zinc-900 dark:hover:text-zinc-100'
                    }`}
                  >
                    {item.label}
                  </button>
                );
              })}
            </nav>

            <div className="flex items-center shrink-0">
              <button
                type="button"
                onClick={() => handleOpenLogModal()}
                className="px-4 py-2 text-xs font-semibold rounded-lg bg-blue-600 text-white hover:bg-blue-700 transition-colors whitespace-nowrap shrink-0"
              >
                Log Words
              </button>
            </div>
          </div>

          {/* Mobile navigation row */}
          <div className="md:hidden border-t border-zinc-100 dark:border-zinc-800 px-6 py-2 flex items-center gap-5 overflow-x-auto">
            {navItems.map((item) => {
              const active = activeTab === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => setActiveTab(item.id)}
                  className={`py-1 text-xs font-medium border-b-2 whitespace-nowrap shrink-0 ${
                    active
                      ? 'border-blue-600 text-zinc-900 dark:text-zinc-100'
                      : 'border-transparent text-zinc-500 dark:text-zinc-400'
                  }`}
                >
                  {item.label}
                </button>
              );
            })}
          </div>
        </header>
      )}

      <main
        className={
          isFocusView
            ? 'flex-1 w-full max-w-4xl mx-auto px-4 sm:px-6 py-6 sm:py-10'
            : 'flex-1 max-w-7xl w-full mx-auto px-6 py-8'
        }
      >
        {store.dataLoading && !store.settings ? (
          <div className="space-y-6">
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
              {[1, 2, 3, 4].map((n) => (
                <div
                  key={n}
                  className="h-32 rounded-xl border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-[#131720] animate-pulse"
                />
              ))}
            </div>
            <div className="h-72 rounded-xl border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-[#131720] animate-pulse" />
          </div>
        ) : (
          <>
            {activeTab === 'overview' && (
              <OverviewDashboard
                settings={activeSettings}
                metrics={metrics}
                projects={store.projects}
                sessions={store.sessions}
                documents={store.documents}
                onOpenLogSession={handleOpenLogModal}
                onOpenProjectModal={handleOpenProjectModal}
                onDeleteProject={store.deleteProject}
                onDeleteSession={store.deleteWritingSession}
                onOpenEditorForProject={handleOpenEditorForProject}
                onLoadSampleWorkspace={store.loadSampleWorkspace}
              />
            )}

            {activeTab === 'manuscripts' && (
              <ManuscriptStudio
                uid={store.user.uid}
                googleAccessToken={store.googleAccessToken}
                settings={activeSettings}
                projects={store.projects}
                documents={store.documents}
                resources={store.resources}
                ethnographies={store.ethnographies}
                initialProjectId={studioProjectId}
                focusMode={focusMode}
                onToggleFocusMode={() => setFocusMode((v) => !v)}
                onExitFocusMode={() => setFocusMode(false)}
                onOpenProjectModal={() => handleOpenProjectModal()}
                onConnectWorkspace={store.connectGoogleWorkspace}
                onClearWorkspaceToken={store.clearGoogleWorkspaceToken}
                onCreateDocument={store.createDocument}
                onSaveDocument={store.saveDocumentContent}
                onMoveDocumentTab={store.moveDocumentTab}
                onReorderDocumentTab={store.reorderDocumentTab}
                onCreateBackup={store.createCloudBackup}
                onBackupAll={store.backupAllDocuments}
                onListBackups={store.listBackupsForDocument}
                onRestoreBackup={store.restoreDocumentBackup}
                onDeleteDocument={store.deleteDocument}
                onSaveResource={store.saveResource}
              />
            )}

            {activeTab === 'ethnography' && (
              <EthnographyHub
                projects={store.projects}
                ethnographies={store.ethnographies}
                onSaveEthnography={store.saveEthnographyNote}
                onTogglePin={store.toggleEthnographyPin}
                onDeleteEthnography={store.deleteEthnographyNote}
              />
            )}

            {activeTab === 'team' && (
              <TeamWorkspace
                currentUid={store.user.uid}
                memberships={team.memberships}
                activeTeamId={team.activeTeamId}
                onSelectTeam={team.setActiveTeamId}
                activeTeam={team.activeTeam}
                teamMembers={team.teamMembers}
                currentMember={team.currentMember}
                teamDocuments={team.teamDocuments}
                selectedTeamDocId={team.selectedTeamDocId}
                onSelectTeamDoc={team.setSelectedTeamDocId}
                teamComments={team.teamComments}
                teamResources={team.teamResources}
                teamLoading={team.teamLoading}
                initialInviteCode={inviteCodeParam}
                onCreateTeam={team.createTeam}
                onJoinTeam={team.joinTeamByCode}
                onRegenerateInvite={team.regenerateInviteCode}
                onUpdateTeamSettings={team.updateTeamSettings}
                onUpdateMemberRole={team.updateMemberRole}
                onRemoveOrLeave={team.removeOrLeaveTeam}
                onLogTeamWords={team.logTeamWords}
                onCreateTeamDoc={team.createTeamDocument}
                onSaveTeamDoc={team.saveTeamDocument}
                onDeleteTeamDoc={team.deleteTeamDocument}
                onPostComment={team.postTeamComment}
                onToggleResolveComment={team.toggleResolveComment}
                onDeleteComment={team.deleteTeamComment}
                onSaveTeamResource={team.saveTeamResource}
                onDeleteTeamResource={team.deleteTeamResource}
              />
            )}

            {activeTab === 'resources' && (
              <ResourcesHub
                googleAccessToken={store.googleAccessToken}
                projects={store.projects}
                resources={store.resources}
                onConnectWorkspace={store.connectGoogleWorkspace}
                onClearWorkspaceToken={store.clearGoogleWorkspaceToken}
                onSaveResource={store.saveResource}
                onTogglePin={store.toggleResourcePin}
                onDeleteResource={store.deleteResource}
              />
            )}

            {activeTab === 'goals' && (
              <GoalsSyncView
                settings={activeSettings}
                userEmail={store.user.email || activeSettings.email}
                syncPulseAt={store.syncPulseAt}
                projects={store.projects}
                sessions={store.sessions}
                documents={store.documents}
                resources={store.resources}
                ethnographies={store.ethnographies}
                onUpdateSettings={store.updateSettings}
                onBackupAll={store.backupAllDocuments}
                onSignOut={store.signOutUser}
              />
            )}
          </>
        )}
      </main>

      <LogSessionModal
        key={logModalOpen ? `log-${logDefaultProjectId || 'general'}` : 'log-closed'}
        open={logModalOpen}
        projects={store.projects}
        defaultProjectId={logDefaultProjectId}
        onClose={() => setLogModalOpen(false)}
        onSubmit={store.logWritingSession}
      />

      <ProjectModal
        key={editingProject?.id ?? (projectModalOpen ? 'new' : 'closed')}
        open={projectModalOpen}
        editingProject={editingProject}
        onClose={() => setProjectModalOpen(false)}
        onSave={handleSaveProject}
      />
    </div>
  );
}

export default function App() {
  return (
    <ErrorBoundary>
      <DraftlineWorkspace />
    </ErrorBoundary>
  );
}
