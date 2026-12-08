import React, { useMemo } from 'react';
import {
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  ReferenceLine,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import {
  ENTERPRISE_PALETTE,
  StandardChartProps,
  useChartPaletteTheme,
  WaterfallStepDatum,
} from './theme';

export interface FinancialWaterfallProps extends StandardChartProps {
  data: WaterfallStepDatum[];
  showZeroLine?: boolean;
  startColor?: string;
  positiveColor?: string;
  negativeColor?: string;
  totalColor?: string;
}

interface ComputedWaterfallRow {
  label: string;
  rawValue: number;
  stepType: 'start' | 'delta' | 'total';
  description?: string;
  range: [number, number];
  runningTotal: number;
  fill: string;
}

export function FinancialWaterfall({
  data,
  height = 240,
  className = '',
  valueFormatter,
  showGrid = true,
  showZeroLine = true,
  startColor = ENTERPRISE_PALETTE.primary,
  positiveColor = ENTERPRISE_PALETTE.positive,
  negativeColor = ENTERPRISE_PALETTE.negative,
  totalColor = ENTERPRISE_PALETTE.secondary,
  emptyMessage = 'Belum ada data jembatan finansial untuk ditampilkan.',
}: FinancialWaterfallProps) {
  const t = useChartPaletteTheme();

  const rows = useMemo<ComputedWaterfallRow[]>(() => {
    let running = 0;
    return (data || []).map((item, idx) => {
      const stepType: 'start' | 'delta' | 'total' =
        item.stepType ?? (idx === 0 ? 'start' : idx === data.length - 1 ? 'total' : 'delta');

      if (stepType === 'start') {
        running = item.value;
        const lo = Math.min(0, item.value);
        const hi = Math.max(0, item.value);
        return {
          label: item.label,
          rawValue: item.value,
          stepType,
          description: item.description,
          range: [lo, hi],
          runningTotal: running,
          fill: startColor,
        };
      }

      if (stepType === 'total') {
        // Use explicit value when provided (e.g. Gross Profit / Net Profit subtotal), syncing running total
        const targetTotal = Number.isFinite(item.value) ? item.value : running;
        running = targetTotal;
        const lo = Math.min(0, targetTotal);
        const hi = Math.max(0, targetTotal);
        return {
          label: item.label,
          rawValue: targetTotal,
          stepType,
          description: item.description,
          range: [lo, hi],
          runningTotal: targetTotal,
          fill: targetTotal < 0 ? negativeColor : totalColor,
        };
      }

      const prev = running;
      const next = prev + item.value;
      running = next;
      const lo = Math.min(prev, next);
      const hi = Math.max(prev, next);
      return {
        label: item.label,
        rawValue: item.value,
        stepType,
        description: item.description,
        range: [lo, hi],
        runningTotal: next,
        fill: item.value >= 0 ? positiveColor : negativeColor,
      };
    });
  }, [data, startColor, positiveColor, negativeColor, totalColor]);

  if (!rows.length) {
    return (
      <div
        style={{ height }}
        className={`flex items-center justify-center text-xs text-slate-500 dark:text-slate-400 border border-dashed border-slate-200 dark:border-slate-800 rounded-lg ${className}`}
      >
        {emptyMessage}
      </div>
    );
  }

  const fmt = (v: number) => (valueFormatter ? valueFormatter(v) : v.toLocaleString('id-ID'));

  return (
    <div className={`w-full space-y-2.5 ${className}`}>
      <div style={{ height }} className="w-full min-w-0">
        <ResponsiveContainer width="100%" height="100%" minWidth={0}>
          <BarChart data={rows} margin={{ top: 10, right: 12, left: 4, bottom: 4 }} barCategoryGap="22%">
            {showGrid && <CartesianGrid strokeDasharray="3 3" vertical={false} stroke={t.gridLine} />}
            <XAxis
              dataKey="label"
              tick={{ fill: t.axisText, fontSize: 10 }}
              axisLine={{ stroke: t.gridLine }}
              tickLine={false}
              interval={0}
              angle={rows.length > 5 ? -14 : 0}
              textAnchor={rows.length > 5 ? 'end' : 'middle'}
              height={rows.length > 5 ? 42 : 26}
            />
            <YAxis
              tick={{ fill: t.axisText, fontSize: 10, fontFamily: 'JetBrains Mono, monospace' }}
              axisLine={false}
              tickLine={false}
              width={74}
              tickFormatter={(v) => fmt(Number(v))}
            />
            {showZeroLine && <ReferenceLine y={0} stroke={t.zeroLine} strokeDasharray="2 2" />}
            <Tooltip
              cursor={{ fill: t.cursorFill }}
              content={({ active, payload }: any) => {
                if (!active || !payload || !payload.length) return null;
                const row: ComputedWaterfallRow | undefined = payload[0]?.payload;
                if (!row) return null;
                const sign = row.stepType === 'delta' && row.rawValue > 0 ? '+' : '';
                return (
                  <div className="rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 py-2.5 shadow-lg text-xs max-w-[260px]">
                    <div className="font-semibold text-slate-900 dark:text-slate-100 border-b border-slate-100 dark:border-slate-800 pb-1 mb-1.5">
                      {row.label}
                    </div>
                    {row.description && (
                      <div className="text-[11px] text-slate-500 dark:text-slate-400 mb-1.5">
                        {row.description}
                      </div>
                    )}
                    <div className="space-y-1">
                      <div className="flex items-center justify-between gap-4">
                        <span className="text-slate-600 dark:text-slate-300">
                          {row.stepType === 'delta' ? 'Perubahan' : 'Nilai Posisi'}
                        </span>
                        <span
                          className="font-mono tabular-nums font-semibold"
                          style={{ color: row.fill }}
                        >
                          {sign}
                          {fmt(row.rawValue)}
                        </span>
                      </div>
                      <div className="flex items-center justify-between gap-4">
                        <span className="text-slate-600 dark:text-slate-300">Saldo Kumulatif</span>
                        <span className="font-mono tabular-nums font-semibold text-slate-900 dark:text-slate-50">
                          {fmt(row.runningTotal)}
                        </span>
                      </div>
                    </div>
                  </div>
                );
              }}
            />
            <Bar dataKey="range" maxBarSize={38} radius={[4, 4, 4, 4]}>
              {rows.map((row, idx) => (
                <Cell key={`wf-${idx}`} fill={row.fill} />
              ))}
            </Bar>
          </BarChart>
        </ResponsiveContainer>
      </div>

      {/* Compact unboxed waterfall legend */}
      <div className="flex flex-wrap items-center justify-end gap-4 text-[11px] text-slate-500 dark:text-slate-400 px-1">
        <span className="inline-flex items-center gap-1.5">
          <span className="w-2.5 h-2.5 rounded-xs" style={{ backgroundColor: startColor }} />
          Basis Awal
        </span>
        <span className="inline-flex items-center gap-1.5">
          <span className="w-2.5 h-2.5 rounded-xs" style={{ backgroundColor: positiveColor }} />
          Penambahan
        </span>
        <span className="inline-flex items-center gap-1.5">
          <span className="w-2.5 h-2.5 rounded-xs" style={{ backgroundColor: negativeColor }} />
          Pengurangan
        </span>
        <span className="inline-flex items-center gap-1.5">
          <span className="w-2.5 h-2.5 rounded-xs" style={{ backgroundColor: totalColor }} />
          Subtotal / Hasil Akhir
        </span>
      </div>
    </div>
  );
}
