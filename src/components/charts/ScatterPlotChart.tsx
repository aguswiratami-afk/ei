import React from 'react';
import {
  CartesianGrid,
  Legend,
  ResponsiveContainer,
  Scatter,
  ScatterChart,
  Tooltip,
  XAxis,
  YAxis,
  ZAxis,
} from 'recharts';
import { ENTERPRISE_PALETTE, StandardChartProps, useChartPaletteTheme } from './theme';

export interface ScatterDatum {
  x: number;
  y: number;
  label?: string;
}

export interface EnterpriseScatterChartProps extends StandardChartProps {
  data: ScatterDatum[];
  xLabel?: string;
  yLabel?: string;
  seriesName?: string;
  color?: string;
  referencePoints?: ScatterDatum[];
  referenceName?: string;
}

export function EnterpriseScatterChart({
  data,
  xLabel = 'Observed (X)',
  yLabel = 'Fitted / Model (Y)',
  seriesName = 'Observed vs Fitted',
  color = ENTERPRISE_PALETTE.primary,
  referencePoints,
  referenceName = 'Garis Ideal 45°',
  height = 240,
  className = '',
  valueFormatter,
  showLegend = true,
  showGrid = true,
  emptyMessage = 'Belum ada titik pasangan regresi untuk divisualisasikan.',
}: EnterpriseScatterChartProps) {
  const t = useChartPaletteTheme();

  if (!data || data.length === 0) {
    return (
      <div
        style={{ height }}
        className={`flex items-center justify-center text-xs text-slate-500 dark:text-slate-400 border border-dashed border-slate-200 dark:border-slate-800 rounded-lg ${className}`}
      >
        {emptyMessage}
      </div>
    );
  }

  const fmt = (v: number) => (valueFormatter ? valueFormatter(v) : Number(v).toLocaleString('id-ID', { maximumFractionDigits: 3 }));

  return (
    <div style={{ height }} className={`w-full min-w-0 ${className}`}>
      <ResponsiveContainer width="100%" height="100%" minWidth={0}>
        <ScatterChart margin={{ top: 12, right: 16, left: 6, bottom: 16 }}>
          {showGrid && <CartesianGrid strokeDasharray="3 3" stroke={t.gridLine} />}
          <XAxis
            type="number"
            dataKey="x"
            name={xLabel}
            tick={{ fill: t.axisText, fontSize: 10, fontFamily: 'JetBrains Mono, monospace' }}
            axisLine={{ stroke: t.gridLine }}
            tickLine={false}
            tickFormatter={(v) => fmt(Number(v))}
            label={{ value: xLabel, position: 'insideBottom', offset: -8, fill: t.axisText, fontSize: 10 }}
          />
          <YAxis
            type="number"
            dataKey="y"
            name={yLabel}
            width={62}
            tick={{ fill: t.axisText, fontSize: 10, fontFamily: 'JetBrains Mono, monospace' }}
            axisLine={false}
            tickLine={false}
            tickFormatter={(v) => fmt(Number(v))}
          />
          <ZAxis range={[55, 55]} />
          <Tooltip
            cursor={{ strokeDasharray: '3 3', stroke: t.zeroLine }}
            content={({ active, payload }) => {
              if (!active || !payload || payload.length === 0) return null;
              const pt = payload[0]?.payload as ScatterDatum | undefined;
              if (!pt) return null;
              return (
                <div className="rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 py-2 shadow-lg text-xs">
                  {pt.label && (
                    <div className="font-semibold text-slate-900 dark:text-slate-100 mb-1 border-b border-slate-100 dark:border-slate-800 pb-0.5">
                      {pt.label}
                    </div>
                  )}
                  <div className="flex justify-between gap-4 text-slate-600 dark:text-slate-300">
                    <span>{xLabel}:</span>
                    <span className="font-mono font-semibold text-slate-900 dark:text-slate-100">{fmt(pt.x)}</span>
                  </div>
                  <div className="flex justify-between gap-4 text-slate-600 dark:text-slate-300">
                    <span>{yLabel}:</span>
                    <span className="font-mono font-semibold text-sky-600 dark:text-sky-400">{fmt(pt.y)}</span>
                  </div>
                </div>
              );
            }}
          />
          {showLegend && (
            <Legend
              verticalAlign="top"
              align="right"
              iconSize={9}
              wrapperStyle={{ fontSize: 11, color: t.axisText, paddingBottom: 6 }}
            />
          )}
          {referencePoints && referencePoints.length > 0 && (
            <Scatter name={referenceName} data={referencePoints} fill={ENTERPRISE_PALETTE.neutral} line={{ stroke: ENTERPRISE_PALETTE.neutral, strokeDasharray: '4 4' }} shape={() => <g />} />
          )}
          <Scatter name={seriesName} data={data} fill={color} />
        </ScatterChart>
      </ResponsiveContainer>
    </div>
  );
}
