import { useState } from 'react';
import { BarChart3 } from 'lucide-react';
import {
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import type { WeeklySortSummary } from '../engine/sortStats';

interface WeeklyAutoSortChartProps {
  summary: WeeklySortSummary;
}

export function WeeklyAutoSortChart({ summary }: WeeklyAutoSortChartProps) {
  const [showManualComparison, setShowManualComparison] = useState(false);

  return (
    <section
      aria-label="Grafik sortir otomatis 7 hari terakhir"
      className="bg-white border border-slate-200 rounded-lg p-5"
    >
      <div className="flex flex-col lg:flex-row lg:items-center lg:justify-between gap-4 pb-4 border-b border-slate-200">
        <div className="flex items-start gap-2.5 min-w-0">
          <BarChart3 className="h-5 w-5 text-blue-600 shrink-0 mt-0.5" aria-hidden="true" />
          <div className="min-w-0">
            <h2 className="text-sm font-semibold text-slate-900">
              Bookmark Disortir Otomatis (7 Hari Terakhir)
            </h2>
            <p className="mt-0.5 text-xs text-slate-500">
              Jumlah bookmark yang berhasil diarahkan otomatis oleh aturan setiap harinya secara
              lokal.
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-6 shrink-0">
          <div className="flex items-center gap-5 text-xs">
            <div>
              <p className="text-slate-500">Total 7 Hari</p>
              <p className="mt-0.5 font-mono text-base font-semibold tabular-nums text-slate-900">
                {summary.totalAuto7d}
              </p>
            </div>
            <div>
              <p className="text-slate-500">Rata-rata / Hari</p>
              <p className="mt-0.5 font-mono text-base font-semibold tabular-nums text-slate-900">
                {summary.averageAutoPerDay}
              </p>
            </div>
            <div>
              <p className="text-slate-500">Hari Ini</p>
              <p className="mt-0.5 font-mono text-base font-semibold tabular-nums text-blue-600">
                {summary.todayAuto}
              </p>
            </div>
          </div>

          <label className="inline-flex items-center gap-2 text-xs text-slate-600 cursor-pointer select-none">
            <input
              type="checkbox"
              checked={showManualComparison}
              onChange={(e) => setShowManualComparison(e.target.checked)}
              className="h-3.5 w-3.5 rounded border-slate-300 text-blue-600 focus:ring-blue-500"
            />
            <span className="whitespace-nowrap">Bandingkan sortir manual</span>
          </label>
        </div>
      </div>

      <div className="mt-4 h-52 w-full" data-testid="weekly-autosort-chart">
        <ResponsiveContainer width="100%" height="100%">
          <BarChart
            data={summary.points}
            margin={{ top: 8, right: 8, left: -18, bottom: 0 }}
            barGap={4}
          >
            <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="#e2e8f0" />
            <XAxis
              dataKey="dayLabel"
              tick={{ fill: '#475569', fontSize: 12 }}
              axisLine={{ stroke: '#cbd5e1' }}
              tickLine={false}
              tickFormatter={(day: string, idx: number) => {
                const pt = summary.points[idx];
                return pt ? `${day} ${pt.shortDate}` : day;
              }}
            />
            <YAxis
              allowDecimals={false}
              tick={{ fill: '#64748b', fontSize: 11 }}
              axisLine={false}
              tickLine={false}
            />
            <Tooltip
              cursor={{ fill: '#f1f5f9' }}
              contentStyle={{
                backgroundColor: '#ffffff',
                borderColor: '#cbd5e1',
                borderRadius: '6px',
                fontSize: '12px',
                color: '#0f172a',
              }}
              labelFormatter={(_label, payload) => {
                const point = payload?.[0]?.payload as { fullLabel?: string; isToday?: boolean } | undefined;
                if (!point?.fullLabel) return '';
                return point.isToday ? `${point.fullLabel} (Hari ini)` : point.fullLabel;
              }}
              formatter={(value, name) => [
                `${value ?? 0} bookmark`,
                name === 'autoSorted' ? 'Sortir Otomatis' : 'Sortir Manual',
              ]}
            />
            <Bar
              dataKey="autoSorted"
              name="autoSorted"
              radius={[4, 4, 0, 0]}
              maxBarSize={40}
            >
              {summary.points.map((entry) => (
                <Cell
                  key={entry.date}
                  fill={entry.isToday ? '#2563eb' : '#60a5fa'}
                />
              ))}
            </Bar>
            {showManualComparison && (
              <Bar
                dataKey="manualSorted"
                name="manualSorted"
                fill="#cbd5e1"
                radius={[4, 4, 0, 0]}
                maxBarSize={24}
              />
            )}
          </BarChart>
        </ResponsiveContainer>
      </div>

      <div className="mt-3 flex flex-wrap items-center justify-between gap-2 text-xs text-slate-500">
        <div className="flex items-center gap-4">
          <span className="inline-flex items-center gap-1.5">
            <span className="inline-block h-2.5 w-2.5 rounded-sm bg-blue-600" aria-hidden="true" />
            <span>Hari ini (Sortir Otomatis)</span>
          </span>
          <span className="inline-flex items-center gap-1.5">
            <span className="inline-block h-2.5 w-2.5 rounded-sm bg-blue-400" aria-hidden="true" />
            <span>6 hari sebelumnya</span>
          </span>
          {showManualComparison && (
            <span className="inline-flex items-center gap-1.5">
              <span
                className="inline-block h-2.5 w-2.5 rounded-sm bg-slate-300"
                aria-hidden="true"
              />
              <span>Sortir Manual</span>
            </span>
          )}
        </div>
        {summary.peakDay && (
          <span className="font-mono tabular-nums text-slate-600">
            Puncak: {summary.peakDay.label} ({summary.peakDay.count} bookmark)
          </span>
        )}
      </div>
    </section>
  );
}
