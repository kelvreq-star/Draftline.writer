import { Archive, Cloud, Download, LogOut, Moon, RefreshCw, Sun } from 'lucide-react';
import { useEffect, useState } from 'react';
import { formatNumber } from '../lib/writingUtils';
import {
  LIMITS,
  type EthnographyNote,
  type ResourceItem,
  type ThemePreference,
  type UserSettings,
  type WritingDocument,
  type WritingProject,
  type WritingSession,
} from '../types/writing';

interface GoalsSyncViewProps {
  settings: UserSettings;
  userEmail: string;
  syncPulseAt: number;
  projects: WritingProject[];
  sessions: WritingSession[];
  documents: WritingDocument[];
  resources: ResourceItem[];
  ethnographies?: EthnographyNote[];
  onUpdateSettings: (patch: {
    displayName?: string;
    dailyWordGoal?: number;
    weeklyWordGoal?: number;
    activeDays?: number[];
    autoBackupEnabled?: boolean;
    themePreference?: ThemePreference;
  }) => Promise<void>;
  onBackupAll: () => Promise<number>;
  onSignOut: () => Promise<void>;
}

const WEEKDAYS = [
  { day: 0, label: 'Sun' },
  { day: 1, label: 'Mon' },
  { day: 2, label: 'Tue' },
  { day: 3, label: 'Wed' },
  { day: 4, label: 'Thu' },
  { day: 5, label: 'Fri' },
  { day: 6, label: 'Sat' },
];

export function GoalsSyncView({
  settings,
  userEmail,
  syncPulseAt,
  projects,
  sessions,
  documents,
  resources,
  ethnographies = [],
  onUpdateSettings,
  onBackupAll,
  onSignOut,
}: GoalsSyncViewProps) {
  const [displayName, setDisplayName] = useState(settings.displayName);
  const [dailyGoal, setDailyGoal] = useState(String(settings.dailyWordGoal));
  const [weeklyGoal, setWeeklyGoal] = useState(String(settings.weeklyWordGoal));
  const [activeDays, setActiveDays] = useState<number[]>(settings.activeDays);
  const [autoBackup, setAutoBackup] = useState(settings.autoBackupEnabled);
  const [saving, setSaving] = useState(false);
  const [savedMsg, setSavedMsg] = useState('');
  const [backingUp, setBackingUp] = useState(false);

  useEffect(() => {
    setDisplayName(settings.displayName);
    setDailyGoal(String(settings.dailyWordGoal));
    setWeeklyGoal(String(settings.weeklyWordGoal));
    setActiveDays(settings.activeDays);
    setAutoBackup(settings.autoBackupEnabled);
  }, [settings]);

  const toggleDay = (day: number) => {
    setActiveDays((prev) =>
      prev.includes(day) ? prev.filter((d) => d !== day) : [...prev, day].sort((a, b) => a - b)
    );
  };

  const handleSaveGoals = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    try {
      await onUpdateSettings({
        displayName,
        dailyWordGoal: parseInt(dailyGoal, 10) || 500,
        weeklyWordGoal: parseInt(weeklyGoal, 10) || 3500,
        activeDays,
        autoBackupEnabled: autoBackup,
      });
      setSavedMsg('Goal settings synced across devices');
      window.setTimeout(() => setSavedMsg(''), 3000);
    } finally {
      setSaving(false);
    }
  };

  const handleBackupAll = async () => {
    setBackingUp(true);
    try {
      const count = await onBackupAll();
      setSavedMsg(`Created cloud backups for ${count} documents`);
      window.setTimeout(() => setSavedMsg(''), 3500);
    } finally {
      setBackingUp(false);
    }
  };

  const handleExportArchiveJson = () => {
    const archive = {
      exportedAt: new Date().toISOString(),
      accountEmail: userEmail,
      settings: {
        dailyWordGoal: settings.dailyWordGoal,
        weeklyWordGoal: settings.weeklyWordGoal,
        activeDays: settings.activeDays,
      },
      projects,
      sessions,
      documents,
      resources,
      ethnographies,
    };
    const blob = new Blob([JSON.stringify(archive, null, 2)], {
      type: 'application/json;charset=utf-8',
    });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `draftline-archive-${new Date().toISOString().slice(0, 10)}.json`;
    a.click();
    URL.revokeObjectURL(url);
  };

  return (
    <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
      {/* Left: Daily & Weekly Goal Settings */}
      <section className="lg:col-span-7 border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-[#131720] rounded-xl p-6">
        <div className="pb-4 border-b border-zinc-100 dark:border-zinc-800">
          <h2 className="font-serif text-xl font-semibold text-zinc-900 dark:text-zinc-100">
            Daily Goal &amp; Schedule Settings
          </h2>
          <p className="text-xs text-zinc-500 dark:text-zinc-400 mt-1">
            Goals calibrate your progress bars, chart benchmark lines, and streak preservation on
            rest days.
          </p>
        </div>

        <form onSubmit={handleSaveGoals} className="mt-5 space-y-5">
          <div>
            <label className="block text-xs font-medium text-zinc-700 dark:text-zinc-300 mb-1.5">
              Writer Name
            </label>
            <input
              type="text"
              maxLength={LIMITS.DISPLAY_NAME_MAX}
              value={displayName}
              onChange={(e) => setDisplayName(e.target.value)}
              className="w-full max-w-sm px-3 py-2 text-sm rounded-lg border border-zinc-300 dark:border-zinc-700 bg-white dark:bg-[#0B0E14] text-zinc-900 dark:text-zinc-100 focus:outline-none focus:ring-2 focus:ring-blue-500"
            />
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label className="block text-xs font-medium text-zinc-700 dark:text-zinc-300 mb-1.5">
                Daily Word Goal
              </label>
              <input
                type="number"
                min={LIMITS.DAILY_GOAL_MIN}
                max={LIMITS.DAILY_GOAL_MAX}
                required
                value={dailyGoal}
                onChange={(e) => setDailyGoal(e.target.value)}
                className="w-full px-3 py-2 text-sm font-mono rounded-lg border border-zinc-300 dark:border-zinc-700 bg-white dark:bg-[#0B0E14] text-zinc-900 dark:text-zinc-100 focus:outline-none focus:ring-2 focus:ring-blue-500"
              />
              <div className="mt-2 flex flex-wrap gap-1.5">
                {[500, 750, 1000, 1667].map((preset) => (
                  <button
                    key={preset}
                    type="button"
                    onClick={() => {
                      setDailyGoal(String(preset));
                      setWeeklyGoal(String(preset * Math.max(1, activeDays.length)));
                    }}
                    className="px-2 py-1 text-[11px] font-mono rounded border border-zinc-200 dark:border-zinc-700 text-zinc-600 dark:text-zinc-300 hover:bg-zinc-100 dark:hover:bg-zinc-800 tabular-nums"
                  >
                    {formatNumber(preset)}
                  </button>
                ))}
              </div>
            </div>

            <div>
              <label className="block text-xs font-medium text-zinc-700 dark:text-zinc-300 mb-1.5">
                Weekly Word Target
              </label>
              <input
                type="number"
                min={LIMITS.WEEKLY_GOAL_MIN}
                max={LIMITS.WEEKLY_GOAL_MAX}
                required
                value={weeklyGoal}
                onChange={(e) => setWeeklyGoal(e.target.value)}
                className="w-full px-3 py-2 text-sm font-mono rounded-lg border border-zinc-300 dark:border-zinc-700 bg-white dark:bg-[#0B0E14] text-zinc-900 dark:text-zinc-100 focus:outline-none focus:ring-2 focus:ring-blue-500"
              />
            </div>
          </div>

          <div>
            <label className="block text-xs font-medium text-zinc-700 dark:text-zinc-300 mb-2">
              Scheduled Writing Days (Unchecked days act as streak-safe rest days)
            </label>
            <div className="flex flex-wrap gap-2">
              {WEEKDAYS.map((w) => {
                const active = activeDays.includes(w.day);
                return (
                  <button
                    key={w.day}
                    type="button"
                    onClick={() => toggleDay(w.day)}
                    className={`px-3 py-1.5 text-xs font-medium rounded-lg border transition-colors whitespace-nowrap ${
                      active
                        ? 'border-blue-600 bg-blue-600 text-white'
                        : 'border-zinc-200 dark:border-zinc-700 text-zinc-600 dark:text-zinc-400 hover:bg-zinc-100 dark:hover:bg-zinc-800'
                    }`}
                  >
                    {w.label}
                  </button>
                );
              })}
            </div>
          </div>

          <div className="pt-2 border-t border-zinc-100 dark:border-zinc-800 space-y-3">
            <label className="flex items-start gap-2.5 cursor-pointer select-none">
              <input
                type="checkbox"
                checked={autoBackup}
                onChange={(e) => setAutoBackup(e.target.checked)}
                className="mt-0.5 rounded border-zinc-300 text-blue-600 focus:ring-blue-500"
              />
              <div>
                <span className="text-sm font-medium text-zinc-900 dark:text-zinc-100 block">
                  Automatic cloud backup snapshots
                </span>
                <span className="text-xs text-zinc-500 dark:text-zinc-400">
                  Creates an immutable cloud version snapshot whenever you manually save a
                  manuscript with new changes.
                </span>
              </div>
            </label>
          </div>

          <div className="pt-2 flex flex-wrap items-center justify-between gap-4">
            <span className="text-xs text-emerald-600 dark:text-emerald-400 font-medium">
              {savedMsg}
            </span>
            <button
              type="submit"
              disabled={saving}
              className="px-5 py-2 text-sm font-medium rounded-lg bg-blue-600 text-white hover:bg-blue-700 disabled:opacity-60 transition-colors"
            >
              {saving ? 'Saving...' : 'Save Goal Settings'}
            </button>
          </div>
        </form>
      </section>

      {/* Right: Sync, Appearance & Cloud Backup Vault */}
      <section className="lg:col-span-5 space-y-6">
        <div className="border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-[#131720] rounded-xl p-6 space-y-4">
          <div className="flex items-center justify-between">
            <h3 className="font-serif text-lg font-semibold text-zinc-900 dark:text-zinc-100">
              Multi-Device Sync
            </h3>
            <RefreshCw className="w-4 h-4 text-emerald-600 dark:text-emerald-400" />
          </div>
          <p className="text-xs text-zinc-600 dark:text-zinc-400 leading-relaxed">
            Signed in as <span className="font-medium text-zinc-900 dark:text-zinc-100">{userEmail}</span>.
            Changes to word logs, manuscripts, resources, and daily goals sync in real time across
            all signed-in browsers and devices.
          </p>
          <p className="text-xs font-mono text-zinc-500 dark:text-zinc-400 tabular-nums">
            Last cloud sync:{' '}
            {syncPulseAt ? new Date(syncPulseAt).toLocaleTimeString() : 'Connecting...'}
          </p>

          <div className="pt-3 border-t border-zinc-100 dark:border-zinc-800 flex items-center justify-between gap-3">
            <span className="text-xs font-medium text-zinc-700 dark:text-zinc-300">
              Appearance
            </span>
            <div className="flex items-center gap-1 p-1 bg-zinc-100 dark:bg-zinc-900 rounded-lg border border-zinc-200 dark:border-zinc-800">
              <button
                type="button"
                onClick={() => void onUpdateSettings({ themePreference: 'light' })}
                className={`inline-flex items-center gap-1.5 px-3 py-1 text-xs font-medium rounded-md transition-colors ${
                  settings.themePreference === 'light'
                    ? 'bg-white text-zinc-900 shadow-xs'
                    : 'text-zinc-500 hover:text-zinc-900 dark:hover:text-zinc-100'
                }`}
              >
                <Sun className="w-3.5 h-3.5" />
                <span>Light</span>
              </button>
              <button
                type="button"
                onClick={() => void onUpdateSettings({ themePreference: 'dark' })}
                className={`inline-flex items-center gap-1.5 px-3 py-1 text-xs font-medium rounded-md transition-colors ${
                  settings.themePreference === 'dark'
                    ? 'bg-zinc-800 text-zinc-100 shadow-xs'
                    : 'text-zinc-500 hover:text-zinc-900 dark:hover:text-zinc-100'
                }`}
              >
                <Moon className="w-3.5 h-3.5" />
                <span>Dark</span>
              </button>
            </div>
          </div>

          <div className="pt-2">
            <button
              type="button"
              onClick={() => void onSignOut()}
              className="inline-flex items-center gap-2 px-3.5 py-2 text-xs font-medium rounded-lg border border-zinc-300 dark:border-zinc-700 text-zinc-700 dark:text-zinc-200 hover:bg-zinc-100 dark:hover:bg-zinc-800 transition-colors"
            >
              <LogOut className="w-3.5 h-3.5" />
              <span>Sign Out</span>
            </button>
          </div>
        </div>

        <div className="border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-[#131720] rounded-xl p-6 space-y-4">
          <div className="flex items-center justify-between">
            <h3 className="font-serif text-lg font-semibold text-zinc-900 dark:text-zinc-100">
              Cloud Backup Vault
            </h3>
            <Cloud className="w-4 h-4 text-blue-600 dark:text-blue-400" />
          </div>
          <p className="text-xs text-zinc-600 dark:text-zinc-400 leading-relaxed">
            Create an instant cloud snapshot of all {documents.length} manuscripts or download a
            complete portable JSON archive of your entire writing library.
          </p>
          <div className="flex flex-col sm:flex-row gap-2.5 pt-1">
            <button
              type="button"
              onClick={handleBackupAll}
              disabled={backingUp || documents.length === 0}
              className="flex-1 inline-flex items-center justify-center gap-1.5 px-3.5 py-2 text-xs font-medium rounded-lg bg-blue-600 text-white hover:bg-blue-700 disabled:opacity-50 transition-colors whitespace-nowrap"
            >
              <Archive className="w-3.5 h-3.5" />
              <span>{backingUp ? 'Backing up...' : 'Backup All Documents'}</span>
            </button>
            <button
              type="button"
              onClick={handleExportArchiveJson}
              className="flex-1 inline-flex items-center justify-center gap-1.5 px-3.5 py-2 text-xs font-medium rounded-lg border border-zinc-300 dark:border-zinc-700 text-zinc-700 dark:text-zinc-200 hover:bg-zinc-100 dark:hover:bg-zinc-800 transition-colors whitespace-nowrap"
            >
              <Download className="w-3.5 h-3.5" />
              <span>Export JSON Archive</span>
            </button>
          </div>
        </div>
      </section>
    </div>
  );
}
