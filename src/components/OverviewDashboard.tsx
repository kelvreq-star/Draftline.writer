import { Calendar, Edit3, Flame, Pencil, Plus, Target, Trash2 } from 'lucide-react';
import { useMemo, useState } from 'react';
import {
  formatDateShort,
  formatNumber,
  parseDateKey,
  shiftDateKey,
  type DailySeriesPoint,
  type WritingMetrics,
} from '../lib/writingUtils';
import type {
  UserSettings,
  WritingDocument,
  WritingProject,
  WritingSession,
} from '../types/writing';

interface OverviewDashboardProps {
  settings: UserSettings;
  metrics: WritingMetrics;
  projects: WritingProject[];
  sessions: WritingSession[];
  documents: WritingDocument[];
  onOpenLogSession: (defaultProjectId?: string) => void;
  onOpenProjectModal: (project?: WritingProject) => void;
  onDeleteProject: (projectId: string) => Promise<void>;
  onDeleteSession: (session: WritingSession) => Promise<void>;
  onOpenEditorForProject: (projectId: string) => void;
  onLoadSampleWorkspace: () => Promise<void>;
}

export function OverviewDashboard({
  settings,
  metrics,
  projects,
  sessions,
  documents,
  onOpenLogSession,
  onOpenProjectModal,
  onDeleteProject,
  onDeleteSession,
  onOpenEditorForProject,
  onLoadSampleWorkspace,
}: OverviewDashboardProps) {
  const [rangeDays, setRangeDays] = useState<7 | 14 | 30>(14);
  const [hoveredDay, setHoveredDay] = useState<DailySeriesPoint | null>(null);
  const [hoveredHeatDay, setHoveredHeatDay] = useState<{
    dateKey: string;
    words: number;
  } | null>(null);
  const [seeding, setSeeding] = useState(false);

  const series = useMemo(() => metrics.getSeries(rangeDays), [metrics, rangeDays]);
  const dailyGoal = Math.max(50, settings.dailyWordGoal || 500);

  const maxChartWords = useMemo(() => {
    const peak = Math.max(...series.map((p) => p.words), dailyGoal);
    return Math.ceil((peak * 1.12) / 100) * 100;
  }, [series, dailyGoal]);

  // 16 weeks (112 days) calendar heatmap
  const heatmapWeeks = useMemo(() => {
    const today = metrics.todayKey;
    const todayDate = parseDateKey(today);
    const todayWeekday = todayDate.getDay(); // 0=Sun..6=Sat
    const totalDays = 16 * 7;
    const endOffset = 6 - todayWeekday;
    const endDateKey = shiftDateKey(today, endOffset);
    const startDateKey = shiftDateKey(endDateKey, -(totalDays - 1));

    const weeks: Array<Array<{ dateKey: string; words: number; isFuture: boolean }>> = [];
    let cursor = startDateKey;
    for (let w = 0; w < 16; w++) {
      const col: Array<{ dateKey: string; words: number; isFuture: boolean }> = [];
      for (let d = 0; d < 7; d++) {
        const isFuture = cursor > today;
        col.push({
          dateKey: cursor,
          words: isFuture ? 0 : (metrics.dailyMap[cursor]?.words ?? 0),
          isFuture,
        });
        cursor = shiftDateKey(cursor, 1);
      }
      weeks.push(col);
    }
    return weeks;
  }, [metrics]);

  const totalBackups = useMemo(
    () => documents.reduce((acc, doc) => acc + (doc.backupCount || 0), 0),
    [documents]
  );

  const totalManuscriptWords = useMemo(
    () => documents.reduce((acc, doc) => acc + (doc.wordCount || 0), 0),
    [documents]
  );

  const projectMap = useMemo(() => {
    const map: Record<string, WritingProject> = {};
    for (const p of projects) map[p.id] = p;
    return map;
  }, [projects]);

  const handleLoadSample = async () => {
    setSeeding(true);
    try {
      await onLoadSampleWorkspace();
    } finally {
      setSeeding(false);
    }
  };

  const isEmptyWorkspace =
    projects.length === 0 && sessions.length === 0 && documents.length === 0;

  return (
    <div className="space-y-8">
      {/* Empty Onboarding Callout (Explicit User Trigger for Sample Workspace) */}
      {isEmptyWorkspace && (
        <section className="border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-[#131720] rounded-xl p-6 sm:p-8 flex flex-col sm:flex-row sm:items-center justify-between gap-6">
          <div className="space-y-1.5 max-w-2xl">
            <h2 className="font-serif text-xl font-semibold text-zinc-900 dark:text-zinc-100">
              Start your writing ledger
            </h2>
            <p className="text-sm text-zinc-600 dark:text-zinc-400 leading-relaxed">
              Create your first writing project, log today&apos;s word count, or populate a sample
              novel workspace to explore charts, cloud backups, and resource notes right away.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-3 shrink-0">
            <button
              type="button"
              onClick={() => onOpenProjectModal()}
              className="px-4 py-2 text-sm font-medium rounded-lg bg-blue-600 text-white hover:bg-blue-700 transition-colors whitespace-nowrap"
            >
              Create First Project
            </button>
            <button
              type="button"
              onClick={handleLoadSample}
              disabled={seeding}
              className="px-4 py-2 text-sm font-medium rounded-lg border border-zinc-300 dark:border-zinc-700 text-zinc-700 dark:text-zinc-200 hover:bg-zinc-100 dark:hover:bg-zinc-800 transition-colors whitespace-nowrap"
            >
              {seeding ? 'Loading Sample...' : 'Load Sample Workspace'}
            </button>
          </div>
        </section>
      )}

      {/* 4-Column KPI Strip */}
      <section className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        {/* KPI 1: Today's Output */}
        <div className="border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-[#131720] rounded-xl p-5 flex flex-col justify-between">
          <div className="flex items-center justify-between text-xs font-medium text-zinc-500 dark:text-zinc-400">
            <span>Today&apos;s Words</span>
            <Target className="w-4 h-4 text-blue-600 dark:text-blue-400" />
          </div>
          <div className="mt-3 flex items-baseline justify-between gap-2">
            <span className="font-mono text-2xl font-semibold text-zinc-900 dark:text-zinc-100 tabular-nums">
              {formatNumber(metrics.todayWords)}
            </span>
            <span className="font-mono text-xs text-zinc-500 dark:text-zinc-400 tabular-nums">
              / {formatNumber(dailyGoal)} goal
            </span>
          </div>
          <div className="mt-3">
            <div className="w-full h-2 rounded-full bg-zinc-100 dark:bg-zinc-800 overflow-hidden">
              <div
                className={`h-full rounded-full transition-all duration-300 ${
                  metrics.todayGoalPercent >= 100
                    ? 'bg-emerald-600 dark:bg-emerald-500'
                    : 'bg-blue-600 dark:bg-blue-500'
                }`}
                style={{ width: `${metrics.todayGoalPercent}%` }}
              />
            </div>
            <p className="mt-2 text-xs text-zinc-500 dark:text-zinc-400 tabular-nums">
              {metrics.todayGoalPercent >= 100
                ? 'Daily goal reached'
                : `${formatNumber(Math.max(0, dailyGoal - metrics.todayWords))} words remaining · ${metrics.todayGoalPercent}%`}
            </p>
          </div>
        </div>

        {/* KPI 2: Streak */}
        <div className="border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-[#131720] rounded-xl p-5 flex flex-col justify-between">
          <div className="flex items-center justify-between text-xs font-medium text-zinc-500 dark:text-zinc-400">
            <span>Writing Streak</span>
            <Flame className="w-4 h-4 text-amber-600 dark:text-amber-500" />
          </div>
          <div className="mt-3 flex items-baseline gap-2">
            <span className="font-mono text-2xl font-semibold text-zinc-900 dark:text-zinc-100 tabular-nums">
              {metrics.currentStreak}
            </span>
            <span className="text-sm text-zinc-500 dark:text-zinc-400">
              {metrics.currentStreak === 1 ? 'day' : 'days'}
            </span>
          </div>
          <p className="mt-3 text-xs text-zinc-500 dark:text-zinc-400 tabular-nums">
            Best streak: {metrics.bestStreak} days · {metrics.daysGoalMetLast30}/30 days hit
          </p>
        </div>

        {/* KPI 3: 30-Day Pace */}
        <div className="border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-[#131720] rounded-xl p-5 flex flex-col justify-between">
          <div className="flex items-center justify-between text-xs font-medium text-zinc-500 dark:text-zinc-400">
            <span>30-Day Volume</span>
            <Calendar className="w-4 h-4 text-zinc-500 dark:text-zinc-400" />
          </div>
          <div className="mt-3 flex items-baseline gap-2">
            <span className="font-mono text-2xl font-semibold text-zinc-900 dark:text-zinc-100 tabular-nums">
              {formatNumber(metrics.thirtyDayWords)}
            </span>
            <span className="text-sm text-zinc-500 dark:text-zinc-400">words</span>
          </div>
          <p className="mt-3 text-xs text-zinc-500 dark:text-zinc-400 tabular-nums">
            7-day avg: {formatNumber(metrics.sevenDayAvg)}/day · 30-day avg:{' '}
            {formatNumber(metrics.thirtyDayAvg)}/day
          </p>
        </div>

        {/* KPI 4: Cloud Manuscripts */}
        <div className="border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-[#131720] rounded-xl p-5 flex flex-col justify-between">
          <div className="flex items-center justify-between text-xs font-medium text-zinc-500 dark:text-zinc-400">
            <span>Cloud Manuscripts</span>
            <Edit3 className="w-4 h-4 text-zinc-500 dark:text-zinc-400" />
          </div>
          <div className="mt-3 flex items-baseline gap-2">
            <span className="font-mono text-2xl font-semibold text-zinc-900 dark:text-zinc-100 tabular-nums">
              {formatNumber(totalManuscriptWords)}
            </span>
            <span className="text-sm text-zinc-500 dark:text-zinc-400">drafted</span>
          </div>
          <p className="mt-3 text-xs text-zinc-500 dark:text-zinc-400 tabular-nums">
            {documents.length} documents · {totalBackups} cloud backups
          </p>
        </div>
      </section>

      {/* Main Analytics Row: Daily Output Chart + 16-Week Consistency Heatmap */}
      <section className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        {/* Daily Output Chart */}
        <div className="lg:col-span-7 border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-[#131720] rounded-xl p-6">
          <div className="flex flex-wrap items-center justify-between gap-4">
            <div>
              <h2 className="font-serif text-lg font-semibold text-zinc-900 dark:text-zinc-100">
                Daily Word Output
              </h2>
              <p className="text-xs text-zinc-500 dark:text-zinc-400 mt-0.5 tabular-nums">
                {hoveredDay
                  ? `${hoveredDay.label}: ${formatNumber(hoveredDay.words)} words (${hoveredDay.sessions} ${
                      hoveredDay.sessions === 1 ? 'session' : 'sessions'
                    })`
                  : `Dashed benchmark marks your ${formatNumber(dailyGoal)}-word daily target`}
              </p>
            </div>

            <div className="flex items-center gap-1 p-1 bg-zinc-100 dark:bg-zinc-900 rounded-lg border border-zinc-200 dark:border-zinc-800">
              {([7, 14, 30] as const).map((days) => (
                <button
                  key={days}
                  type="button"
                  onClick={() => setRangeDays(days)}
                  className={`px-3 py-1 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 ${
                    rangeDays === days
                      ? 'bg-white dark:bg-zinc-800 text-zinc-900 dark:text-zinc-100 shadow-xs'
                      : 'text-zinc-600 dark:text-zinc-400 hover:text-zinc-900 dark:hover:text-zinc-100'
                  }`}
                >
                  {days}d
                </button>
              ))}
            </div>
          </div>

          <div className="mt-6 relative h-56 select-none">
            {/* Horizontal Daily Goal Line */}
            <div
              className="absolute left-0 right-0 border-t border-dashed border-amber-500/80 dark:border-amber-400/70 pointer-events-none z-10 flex justify-end"
              style={{
                bottom: `${Math.min(96, Math.max(4, (dailyGoal / maxChartWords) * 100))}%`,
              }}
            >
              <span className="text-[11px] font-mono text-amber-700 dark:text-amber-400 bg-white dark:bg-[#131720] px-1.5 -translate-y-2.5 tabular-nums">
                Goal {formatNumber(dailyGoal)}
              </span>
            </div>

            <div className="h-full flex items-end gap-1.5 sm:gap-2 pt-4">
              {series.map((point) => {
                const heightPct = Math.max(
                  point.words > 0 ? 4 : 1.5,
                  Math.round((point.words / maxChartWords) * 100)
                );
                const isToday = point.dateKey === metrics.todayKey;
                return (
                  <div
                    key={point.dateKey}
                    onMouseEnter={() => setHoveredDay(point)}
                    onMouseLeave={() => setHoveredDay(null)}
                    className="flex-1 h-full flex flex-col justify-end items-center group cursor-default"
                  >
                    <div className="w-full flex-1 flex items-end">
                      <div
                        className={`w-full rounded-t transition-opacity duration-150 ${
                          point.words === 0
                            ? 'bg-zinc-200/70 dark:bg-zinc-800/80'
                            : point.goalMet
                            ? 'bg-emerald-600 dark:bg-emerald-500 group-hover:opacity-85'
                            : isToday
                            ? 'bg-blue-600 dark:bg-blue-500 group-hover:opacity-85'
                            : 'bg-blue-500/80 dark:bg-blue-500/75 group-hover:opacity-85'
                        }`}
                        style={{ height: `${heightPct}%` }}
                        title={`${point.label}: ${formatNumber(point.words)} words`}
                      />
                    </div>
                    {(rangeDays <= 14 || series.indexOf(point) % 5 === 0 || isToday) && (
                      <span className="mt-2 text-[10px] font-mono text-zinc-500 dark:text-zinc-400 tabular-nums whitespace-nowrap">
                        {rangeDays === 7 ? point.shortLabel : point.shortLabel}
                      </span>
                    )}
                    {rangeDays > 14 && series.indexOf(point) % 5 !== 0 && !isToday && (
                      <span className="mt-2 text-[10px] opacity-0 select-none">.</span>
                    )}
                  </div>
                );
              })}
            </div>
          </div>

          <div className="mt-4 pt-4 border-t border-zinc-100 dark:border-zinc-800 flex flex-wrap items-center justify-between gap-4 text-xs text-zinc-500 dark:text-zinc-400">
            <div className="flex items-center gap-4">
              <span className="inline-flex items-center gap-1.5">
                <span className="w-2.5 h-2.5 rounded-xs bg-emerald-600 dark:bg-emerald-500 inline-block" />
                <span>Goal met</span>
              </span>
              <span className="inline-flex items-center gap-1.5">
                <span className="w-2.5 h-2.5 rounded-xs bg-blue-500 inline-block" />
                <span>In progress</span>
              </span>
            </div>
            <span className="font-mono tabular-nums">
              Period total: {formatNumber(series.reduce((sum, p) => sum + p.words, 0))} words
            </span>
          </div>
        </div>

        {/* 16-Week Consistency Heatmap */}
        <div className="lg:col-span-5 border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-[#131720] rounded-xl p-6 flex flex-col justify-between">
          <div>
            <h2 className="font-serif text-lg font-semibold text-zinc-900 dark:text-zinc-100">
              16-Week Consistency
            </h2>
            <p className="text-xs text-zinc-500 dark:text-zinc-400 mt-0.5 tabular-nums min-h-[16px]">
              {hoveredHeatDay
                ? `${formatDateShort(hoveredHeatDay.dateKey)}: ${formatNumber(
                    hoveredHeatDay.words
                  )} words`
                : 'Hover any day to inspect output intensity'}
            </p>
          </div>

          <div className="my-6 flex items-center justify-between gap-1.5 overflow-x-auto pb-1">
            <div className="flex flex-col gap-1.5 text-[10px] font-mono text-zinc-400 pr-1 shrink-0">
              <span>S</span>
              <span>M</span>
              <span>T</span>
              <span>W</span>
              <span>T</span>
              <span>F</span>
              <span>S</span>
            </div>
            <div className="grid grid-cols-16 gap-1.5 flex-1 min-w-[260px]">
              {heatmapWeeks.map((week, wIdx) => (
                <div key={wIdx} className="flex flex-col gap-1.5">
                  {week.map((cell) => {
                    const ratio = cell.words / dailyGoal;
                    let tone = 'bg-zinc-100 dark:bg-zinc-800/80';
                    if (cell.isFuture) {
                      tone = 'bg-transparent border border-zinc-100 dark:border-zinc-800/50';
                    } else if (cell.words > 0 && ratio < 0.5) {
                      tone = 'bg-blue-200 dark:bg-blue-900/70';
                    } else if (ratio >= 0.5 && ratio < 1) {
                      tone = 'bg-blue-400 dark:bg-blue-700';
                    } else if (ratio >= 1 && ratio < 1.5) {
                      tone = 'bg-emerald-500 dark:bg-emerald-600';
                    } else if (ratio >= 1.5) {
                      tone = 'bg-emerald-700 dark:bg-emerald-400';
                    }

                    return (
                      <div
                        key={cell.dateKey}
                        onMouseEnter={() =>
                          !cell.isFuture &&
                          setHoveredHeatDay({ dateKey: cell.dateKey, words: cell.words })
                        }
                        onMouseLeave={() => setHoveredHeatDay(null)}
                        className={`aspect-square w-full rounded-[3px] ${tone}`}
                        title={
                          cell.isFuture
                            ? ''
                            : `${cell.dateKey}: ${formatNumber(cell.words)} words`
                        }
                      />
                    );
                  })}
                </div>
              ))}
            </div>
          </div>

          <div className="pt-4 border-t border-zinc-100 dark:border-zinc-800 flex items-center justify-between text-xs text-zinc-500 dark:text-zinc-400">
            <span>Less</span>
            <div className="flex items-center gap-1.5">
              <span className="w-3 h-3 rounded-[2px] bg-zinc-100 dark:bg-zinc-800 inline-block" />
              <span className="w-3 h-3 rounded-[2px] bg-blue-200 dark:bg-blue-900/70 inline-block" />
              <span className="w-3 h-3 rounded-[2px] bg-blue-400 dark:bg-blue-700 inline-block" />
              <span className="w-3 h-3 rounded-[2px] bg-emerald-500 dark:bg-emerald-600 inline-block" />
              <span className="w-3 h-3 rounded-[2px] bg-emerald-700 dark:bg-emerald-400 inline-block" />
            </div>
            <span>Goal+</span>
          </div>
        </div>
      </section>

      {/* Projects & Recent Sessions Row */}
      <section className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        {/* Writing Projects */}
        <div className="lg:col-span-6 border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-[#131720] rounded-xl p-6">
          <div className="flex items-center justify-between gap-4 pb-4 border-b border-zinc-100 dark:border-zinc-800">
            <div>
              <h2 className="font-serif text-lg font-semibold text-zinc-900 dark:text-zinc-100">
                Writing Projects
              </h2>
              <p className="text-xs text-zinc-500 dark:text-zinc-400 mt-0.5">
                Track cumulative manuscript targets and milestones
              </p>
            </div>
            <button
              type="button"
              onClick={() => onOpenProjectModal()}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-lg border border-zinc-300 dark:border-zinc-700 text-zinc-700 dark:text-zinc-200 hover:bg-zinc-100 dark:hover:bg-zinc-800 transition-colors whitespace-nowrap shrink-0"
            >
              <Plus className="w-3.5 h-3.5" />
              <span>New Project</span>
            </button>
          </div>

          {projects.length === 0 ? (
            <div className="py-10 text-center">
              <p className="text-sm text-zinc-500 dark:text-zinc-400">
                No projects created yet.
              </p>
              <button
                type="button"
                onClick={() => onOpenProjectModal()}
                className="mt-3 px-4 py-2 text-xs font-medium rounded-lg bg-blue-600 text-white hover:bg-blue-700 transition-colors"
              >
                Add Project
              </button>
            </div>
          ) : (
            <div className="divide-y divide-zinc-100 dark:divide-zinc-800">
              {projects.map((proj) => {
                const pct = Math.min(
                  100,
                  Math.round((proj.currentWords / Math.max(1, proj.targetWords)) * 100)
                );
                return (
                  <div key={proj.id} className="py-4 first:pt-4 last:pb-1 space-y-2.5">
                    <div className="flex items-start justify-between gap-3">
                      <div className="min-w-0">
                        <h3 className="text-sm font-semibold text-zinc-900 dark:text-zinc-100 truncate">
                          {proj.title}
                        </h3>
                        <p className="text-xs text-zinc-500 dark:text-zinc-400 mt-0.5">
                          <span>{proj.genre || 'General'}</span>
                          <span aria-hidden="true"> · </span>
                          <span className="capitalize">{proj.status}</span>
                          {proj.deadline && (
                            <>
                              <span aria-hidden="true"> · </span>
                              <span>Due {proj.deadline}</span>
                            </>
                          )}
                        </p>
                      </div>

                      <div className="flex items-center gap-1 shrink-0">
                        <button
                          type="button"
                          onClick={() => onOpenEditorForProject(proj.id)}
                          className="px-2.5 py-1 text-xs font-medium rounded-md text-blue-600 dark:text-blue-400 hover:bg-blue-50 dark:hover:bg-blue-950/50 transition-colors whitespace-nowrap"
                        >
                          Write
                        </button>
                        {proj.status !== 'completed' && (
                          <button
                            type="button"
                            onClick={() => onOpenProjectModal(proj)}
                            className="p-1.5 rounded-md text-zinc-500 hover:text-zinc-900 dark:hover:text-zinc-100 hover:bg-zinc-100 dark:hover:bg-zinc-800 transition-colors"
                            title="Edit project"
                          >
                            <Pencil className="w-3.5 h-3.5" />
                          </button>
                        )}
                        <button
                          type="button"
                          onClick={() => void onDeleteProject(proj.id)}
                          className="p-1.5 rounded-md text-zinc-400 hover:text-red-600 dark:hover:text-red-400 hover:bg-zinc-100 dark:hover:bg-zinc-800 transition-colors"
                          title="Delete project"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    </div>

                    <div className="flex items-center gap-3">
                      <div className="flex-1 h-2 rounded-full bg-zinc-100 dark:bg-zinc-800 overflow-hidden">
                        <div
                          className={`h-full rounded-full ${
                            proj.status === 'completed' || pct >= 100
                              ? 'bg-emerald-600 dark:bg-emerald-500'
                              : 'bg-blue-600 dark:bg-blue-500'
                          }`}
                          style={{ width: `${pct}%` }}
                        />
                      </div>
                      <span className="font-mono text-xs text-zinc-600 dark:text-zinc-300 tabular-nums whitespace-nowrap">
                        {formatNumber(proj.currentWords)} / {formatNumber(proj.targetWords)} ({pct}%)
                      </span>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>

        {/* Recent Writing Sessions */}
        <div className="lg:col-span-6 border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-[#131720] rounded-xl p-6">
          <div className="flex items-center justify-between gap-4 pb-4 border-b border-zinc-100 dark:border-zinc-800">
            <div>
              <h2 className="font-serif text-lg font-semibold text-zinc-900 dark:text-zinc-100">
                Recent Word Logs
              </h2>
              <p className="text-xs text-zinc-500 dark:text-zinc-400 mt-0.5">
                Synced writing sessions from editor and manual entries
              </p>
            </div>
            <button
              type="button"
              onClick={() => onOpenLogSession()}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-lg border border-zinc-300 dark:border-zinc-700 text-zinc-700 dark:text-zinc-200 hover:bg-zinc-100 dark:hover:bg-zinc-800 transition-colors whitespace-nowrap shrink-0"
            >
              <Plus className="w-3.5 h-3.5" />
              <span>Log Words</span>
            </button>
          </div>

          {sessions.length === 0 ? (
            <div className="py-10 text-center">
              <p className="text-sm text-zinc-500 dark:text-zinc-400">
                No writing sessions logged yet.
              </p>
              <button
                type="button"
                onClick={() => onOpenLogSession()}
                className="mt-3 px-4 py-2 text-xs font-medium rounded-lg bg-blue-600 text-white hover:bg-blue-700 transition-colors"
              >
                Log First Session
              </button>
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr className="border-b border-zinc-100 dark:border-zinc-800 text-[11px] font-medium text-zinc-500 dark:text-zinc-400">
                    <th className="py-2.5 pr-3 font-medium">Date</th>
                    <th className="py-2.5 px-3 font-medium">Project &amp; Note</th>
                    <th className="py-2.5 px-3 font-medium text-right">Words</th>
                    <th className="py-2.5 pl-2 w-8" />
                  </tr>
                </thead>
                <tbody className="divide-y divide-zinc-100 dark:divide-zinc-800 text-sm">
                  {sessions.slice(0, 10).map((s) => (
                    <tr
                      key={s.id}
                      className="hover:bg-zinc-50 dark:hover:bg-zinc-900/50 transition-colors"
                    >
                      <td className="py-2.5 pr-3 font-mono text-xs text-zinc-600 dark:text-zinc-400 whitespace-nowrap tabular-nums">
                        {formatDateShort(s.dateKey)}
                      </td>
                      <td className="py-2.5 px-3 max-w-[240px]">
                        <div className="text-xs font-medium text-zinc-900 dark:text-zinc-100 truncate">
                          {s.projectId && projectMap[s.projectId]
                            ? projectMap[s.projectId].title
                            : 'General Writing'}
                        </div>
                        <div className="text-xs text-zinc-500 dark:text-zinc-400 truncate">
                          {s.note || (s.source === 'editor' ? 'Manuscript draft' : 'Manual log')}
                          {s.durationMinutes > 0 ? ` · ${s.durationMinutes}m` : ''}
                        </div>
                      </td>
                      <td className="py-2.5 px-3 text-right font-mono text-xs font-semibold text-zinc-900 dark:text-zinc-100 whitespace-nowrap tabular-nums">
                        +{formatNumber(s.wordCount)}
                      </td>
                      <td className="py-2.5 pl-2 text-right">
                        <button
                          type="button"
                          onClick={() => void onDeleteSession(s)}
                          className="p-1 rounded text-zinc-400 hover:text-red-600 dark:hover:text-red-400 transition-colors"
                          title="Delete session"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      </section>
    </div>
  );
}
