import assert from 'node:assert/strict';
import test from 'node:test';
import {
  buildLast7DaysSummary,
  buildSeedDailySortStats,
  recordSortActivity,
  toLocalDateKey,
} from './sortStats';

test('[Statistik Sortir Mingguan] buildLast7DaysSummary selalu menghasilkan 7 hari berurutan dan ringkasan akurat', () => {
  const fixedNow = new Date(2026, 11, 7, 15, 0, 0).getTime(); // 7 Des 2026
  const seed = buildSeedDailySortStats(fixedNow);
  assert.equal(seed.length, 7);

  const summary = buildLast7DaysSummary(seed, fixedNow);
  assert.equal(summary.points.length, 7);
  assert.equal(summary.points[6].isToday, true);
  assert.equal(summary.points[6].date, toLocalDateKey(fixedNow));
  assert.equal(summary.totalAuto7d, 4 + 7 + 5 + 11 + 8 + 6 + 9);
  assert.equal(summary.todayAuto, 9);
  assert.equal(summary.peakDay?.count, 11);
});

test('[Statistik Sortir Mingguan] recordSortActivity menambah dan mengurangi hitungan harian tanpa nilai negatif', () => {
  const fixedNow = new Date(2026, 11, 7, 15, 0, 0).getTime();
  let stats = buildSeedDailySortStats(fixedNow);

  stats = recordSortActivity(stats, { auto: 3 }, fixedNow);
  let summary = buildLast7DaysSummary(stats, fixedNow);
  assert.equal(summary.todayAuto, 12);

  // Undo lebih besar dari jumlah hari ini harus terjepit di 0
  stats = recordSortActivity(stats, { auto: -50 }, fixedNow);
  summary = buildLast7DaysSummary(stats, fixedNow);
  assert.equal(summary.todayAuto, 0);
});
