import type { DailySortStat } from '../types/bookmark';

export interface WeeklyChartPoint {
  date: string; // YYYY-MM-DD
  dayLabel: string; // e.g. "Sen"
  shortDate: string; // e.g. "07/12"
  fullLabel: string; // e.g. "Sen, 07 Des"
  autoSorted: number;
  manualSorted: number;
  totalSorted: number;
  isToday: boolean;
}

export interface WeeklySortSummary {
  points: WeeklyChartPoint[];
  totalAuto7d: number;
  totalManual7d: number;
  averageAutoPerDay: number;
  todayAuto: number;
  peakDay: { label: string; count: number } | null;
}

const DAY_NAMES_ID = ['Min', 'Sen', 'Sel', 'Rab', 'Kam', 'Jum', 'Sab'];
const MONTH_NAMES_ID = [
  'Jan',
  'Feb',
  'Mar',
  'Apr',
  'Mei',
  'Jun',
  'Jul',
  'Agu',
  'Sep',
  'Okt',
  'Nov',
  'Des',
];

function pad2(n: number): string {
  return String(n).padStart(2, '0');
}

export function toLocalDateKey(timestampMs: number): string {
  const d = new Date(timestampMs);
  return `${d.getFullYear()}-${pad2(d.getMonth() + 1)}-${pad2(d.getDate())}`;
}

export function buildSeedDailySortStats(nowMs: number = Date.now()): DailySortStat[] {
  // Deterministic realistic 7-day trailing activity (6 days ago -> today)
  const autoPattern = [4, 7, 5, 11, 8, 6, 9];
  const manualPattern = [2, 1, 3, 2, 0, 2, 1];
  const base = new Date(nowMs);
  base.setHours(12, 0, 0, 0);

  return autoPattern.map((autoSorted, idx) => {
    const offsetDays = 6 - idx;
    const d = new Date(base.getTime() - offsetDays * 86_400_000);
    return {
      date: toLocalDateKey(d.getTime()),
      autoSorted,
      manualSorted: manualPattern[idx],
    };
  });
}

export function recordSortActivity(
  stats: DailySortStat[],
  delta: { auto?: number; manual?: number },
  timestampMs: number = Date.now(),
): DailySortStat[] {
  const dateKey = toLocalDateKey(timestampMs);
  const autoDelta = delta.auto ?? 0;
  const manualDelta = delta.manual ?? 0;
  if (autoDelta === 0 && manualDelta === 0) return stats;

  const existingIdx = stats.findIndex((s) => s.date === dateKey);
  if (existingIdx >= 0) {
    return stats.map((entry, idx) =>
      idx === existingIdx
        ? {
            ...entry,
            autoSorted: Math.max(0, entry.autoSorted + autoDelta),
            manualSorted: Math.max(0, entry.manualSorted + manualDelta),
          }
        : entry,
    );
  }

  return [
    ...stats,
    {
      date: dateKey,
      autoSorted: Math.max(0, autoDelta),
      manualSorted: Math.max(0, manualDelta),
    },
  ].sort((a, b) => a.date.localeCompare(b.date));
}

export function buildLast7DaysSummary(
  stats: DailySortStat[],
  nowMs: number = Date.now(),
): WeeklySortSummary {
  const byDate = new Map(stats.map((s) => [s.date, s]));
  const base = new Date(nowMs);
  base.setHours(12, 0, 0, 0);

  const points: WeeklyChartPoint[] = [];
  let totalAuto7d = 0;
  let totalManual7d = 0;
  let peakDay: { label: string; count: number } | null = null;

  for (let offset = 6; offset >= 0; offset--) {
    const d = new Date(base.getTime() - offset * 86_400_000);
    const dateKey = toLocalDateKey(d.getTime());
    const rec = byDate.get(dateKey);
    const autoSorted = Math.max(0, rec?.autoSorted ?? 0);
    const manualSorted = Math.max(0, rec?.manualSorted ?? 0);
    const dayLabel = DAY_NAMES_ID[d.getDay()];
    const shortDate = `${pad2(d.getDate())}/${pad2(d.getMonth() + 1)}`;
    const fullLabel = `${dayLabel}, ${pad2(d.getDate())} ${MONTH_NAMES_ID[d.getMonth()]}`;

    totalAuto7d += autoSorted;
    totalManual7d += manualSorted;

    if (!peakDay || autoSorted > peakDay.count) {
      peakDay = { label: fullLabel, count: autoSorted };
    }

    points.push({
      date: dateKey,
      dayLabel,
      shortDate,
      fullLabel,
      autoSorted,
      manualSorted,
      totalSorted: autoSorted + manualSorted,
      isToday: offset === 0,
    });
  }

  const todayAuto = points[points.length - 1]?.autoSorted ?? 0;

  return {
    points,
    totalAuto7d,
    totalManual7d,
    averageAutoPerDay: Math.round((totalAuto7d / 7) * 10) / 10,
    todayAuto,
    peakDay: peakDay && peakDay.count > 0 ? peakDay : null,
  };
}
