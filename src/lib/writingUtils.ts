import type { WritingSession } from '../types/writing';

export function countWords(text: string): number {
  const trimmed = text.trim();
  if (!trimmed) return 0;
  return trimmed.split(/\s+/).length;
}

export type ReadingSpeedPreset = 'slow' | 'standard' | 'fast';

export const READING_SPEED_PRESETS: Array<{
  id: ReadingSpeedPreset;
  label: string;
  wpm: number;
}> = [
  { id: 'slow', label: 'Careful (180 wpm)', wpm: 180 },
  { id: 'standard', label: 'Standard (225 wpm)', wpm: 225 },
  { id: 'fast', label: 'Brisk (275 wpm)', wpm: 275 },
];

const READING_WPM_STORAGE_KEY = 'draftline_reading_wpm';

export function loadReadingSpeedWpm(): number {
  if (typeof window === 'undefined') return 225;
  try {
    const raw = Number(window.localStorage.getItem(READING_WPM_STORAGE_KEY));
    if (raw === 180 || raw === 225 || raw === 275) return raw;
  } catch {
    // ignore storage access issues
  }
  return 225;
}

export function saveReadingSpeedWpm(wpm: number): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(READING_WPM_STORAGE_KEY, String(wpm));
  } catch {
    // ignore storage access issues
  }
}

export interface ReadingTimeEstimate {
  wpm: number;
  totalSeconds: number;
  compactLabel: string;
  detailedLabel: string;
  spokenLabel: string;
  estimatedPages: number;
}

function formatDurationMinutesSeconds(totalSeconds: number): string {
  if (totalSeconds <= 0) return '0 sec';
  if (totalSeconds < 60) return `${totalSeconds} sec`;
  const totalMinutes = Math.floor(totalSeconds / 60);
  const remSeconds = totalSeconds % 60;
  if (totalMinutes >= 60) {
    const hours = Math.floor(totalMinutes / 60);
    const mins = totalMinutes % 60;
    return mins > 0 ? `${hours} hr ${mins} min` : `${hours} hr`;
  }
  return remSeconds > 0 ? `${totalMinutes} min ${remSeconds} sec` : `${totalMinutes} min`;
}

export function computeReadingTime(
  wordCount: number,
  wordsPerMinute = 225
): ReadingTimeEstimate {
  const safeWords = Math.max(0, Math.round(wordCount));
  const safeWpm = Math.max(100, wordsPerMinute || 225);

  if (safeWords === 0) {
    return {
      wpm: safeWpm,
      totalSeconds: 0,
      compactLabel: '0 min read',
      detailedLabel: '0 sec',
      spokenLabel: '0 sec',
      estimatedPages: 0,
    };
  }

  const totalSeconds = Math.max(1, Math.round((safeWords / safeWpm) * 60));
  const roundedMinutes = Math.max(1, Math.ceil(totalSeconds / 60));

  let compactLabel: string;
  if (totalSeconds < 60) {
    compactLabel = '< 1 min read';
  } else if (roundedMinutes >= 60) {
    const hours = Math.floor(roundedMinutes / 60);
    const mins = roundedMinutes % 60;
    compactLabel = mins > 0 ? `${hours} hr ${mins} min read` : `${hours} hr read`;
  } else {
    compactLabel = `${roundedMinutes} min read`;
  }

  const spokenSeconds = Math.max(1, Math.round((safeWords / 135) * 60));
  const estimatedPages = Math.max(1, Math.ceil(safeWords / 250));

  return {
    wpm: safeWpm,
    totalSeconds,
    compactLabel,
    detailedLabel: formatDurationMinutesSeconds(totalSeconds),
    spokenLabel: formatDurationMinutesSeconds(spokenSeconds),
    estimatedPages,
  };
}

export function getLocalDateKey(date: Date = new Date()): string {
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, '0');
  const day = String(date.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}

export function parseDateKey(dateKey: string): Date {
  const [y, m, d] = dateKey.split('-').map(Number);
  return new Date(y, (m || 1) - 1, d || 1);
}

export function shiftDateKey(dateKey: string, deltaDays: number): string {
  const d = parseDateKey(dateKey);
  d.setDate(d.getDate() + deltaDays);
  return getLocalDateKey(d);
}

export function formatDateShort(dateKey: string): string {
  const d = parseDateKey(dateKey);
  return d.toLocaleDateString('en-US', { month: 'short', day: 'numeric' });
}

export function formatTimestampMs(ms: number): string {
  if (!ms) return 'Not backed up yet';
  return new Date(ms).toLocaleString('en-US', {
    month: 'short',
    day: 'numeric',
    hour: 'numeric',
    minute: '2-digit',
  });
}

export function formatNumber(value: number): string {
  return new Intl.NumberFormat('en-US').format(Math.round(value));
}

export function sanitizeExternalUrl(raw: string): string {
  const trimmed = raw.trim();
  if (!trimmed) return '';
  if (/^https?:\/\//i.test(trimmed)) {
    return trimmed;
  }
  if (/^[a-zA-Z0-9.-]+\.[a-zA-Z]{2,}/.test(trimmed)) {
    return `https://${trimmed}`;
  }
  return '';
}

export function extractDomain(raw: string): string {
  const safe = sanitizeExternalUrl(raw);
  if (!safe) return '';
  try {
    return new URL(safe).hostname.replace(/^www\./, '');
  } catch {
    return '';
  }
}

export interface DailySeriesPoint {
  dateKey: string;
  label: string;
  shortLabel: string;
  words: number;
  minutes: number;
  sessions: number;
  goalMet: boolean;
  isScheduled: boolean;
}

export interface WritingMetrics {
  todayKey: string;
  todayWords: number;
  todayGoalPercent: number;
  weekWords: number;
  thirtyDayWords: number;
  totalLoggedWords: number;
  sevenDayAvg: number;
  thirtyDayAvg: number;
  currentStreak: number;
  bestStreak: number;
  daysGoalMetLast30: number;
  dailyMap: Record<string, { words: number; minutes: number; sessions: number }>;
  getSeries: (days: number) => DailySeriesPoint[];
}

export function computeWritingMetrics(
  sessions: WritingSession[],
  dailyWordGoal: number,
  activeDays: number[]
): WritingMetrics {
  const todayKey = getLocalDateKey();
  const safeGoal = Math.max(50, dailyWordGoal || 500);
  const scheduledSet = new Set(activeDays.length > 0 ? activeDays : [0, 1, 2, 3, 4, 5, 6]);

  const dailyMap: Record<string, { words: number; minutes: number; sessions: number }> = {};
  let totalLoggedWords = 0;

  for (const s of sessions) {
    totalLoggedWords += s.wordCount;
    if (!dailyMap[s.dateKey]) {
      dailyMap[s.dateKey] = { words: 0, minutes: 0, sessions: 0 };
    }
    dailyMap[s.dateKey].words += s.wordCount;
    dailyMap[s.dateKey].minutes += s.durationMinutes;
    dailyMap[s.dateKey].sessions += 1;
  }

  const todayWords = dailyMap[todayKey]?.words ?? 0;
  const todayGoalPercent = Math.min(100, Math.round((todayWords / safeGoal) * 100));

  // Rolling 7-day and 30-day totals
  let weekWords = 0;
  let thirtyDayWords = 0;
  let daysGoalMetLast30 = 0;

  for (let i = 0; i < 30; i++) {
    const key = shiftDateKey(todayKey, -i);
    const words = dailyMap[key]?.words ?? 0;
    thirtyDayWords += words;
    if (i < 7) weekWords += words;
    if (words >= safeGoal) daysGoalMetLast30 += 1;
  }

  const sevenDayAvg = Math.round(weekWords / 7);
  const thirtyDayAvg = Math.round(thirtyDayWords / 30);

  // Current streak (walking backwards from today; rest days don't break streak, today incomplete doesn't break streak if yesterday was met)
  let currentStreak = 0;
  const todayMet = todayWords >= safeGoal;
  let cursor = todayMet ? todayKey : shiftDateKey(todayKey, -1);

  for (let i = 0; i < 365; i++) {
    const d = parseDateKey(cursor);
    const weekday = d.getDay();
    const words = dailyMap[cursor]?.words ?? 0;
    if (words >= safeGoal) {
      currentStreak += 1;
    } else if (scheduledSet.has(weekday)) {
      break;
    }
    cursor = shiftDateKey(cursor, -1);
  }

  // Best streak over the past 365 days
  let bestStreak = currentStreak;
  let running = 0;
  for (let i = 364; i >= 0; i--) {
    const key = shiftDateKey(todayKey, -i);
    const weekday = parseDateKey(key).getDay();
    const words = dailyMap[key]?.words ?? 0;
    if (words >= safeGoal) {
      running += 1;
      if (running > bestStreak) bestStreak = running;
    } else if (scheduledSet.has(weekday)) {
      running = 0;
    }
  }

  const getSeries = (days: number): DailySeriesPoint[] => {
    const result: DailySeriesPoint[] = [];
    for (let i = days - 1; i >= 0; i--) {
      const key = shiftDateKey(todayKey, -i);
      const d = parseDateKey(key);
      const entry = dailyMap[key];
      const words = entry?.words ?? 0;
      result.push({
        dateKey: key,
        label: d.toLocaleDateString('en-US', { weekday: 'short', month: 'short', day: 'numeric' }),
        shortLabel: d.toLocaleDateString('en-US', { month: 'numeric', day: 'numeric' }),
        words,
        minutes: entry?.minutes ?? 0,
        sessions: entry?.sessions ?? 0,
        goalMet: words >= safeGoal,
        isScheduled: scheduledSet.has(d.getDay()),
      });
    }
    return result;
  };

  return {
    todayKey,
    todayWords,
    todayGoalPercent,
    weekWords,
    thirtyDayWords,
    totalLoggedWords,
    sevenDayAvg,
    thirtyDayAvg,
    currentStreak,
    bestStreak,
    daysGoalMetLast30,
    dailyMap,
    getSeries,
  };
}
