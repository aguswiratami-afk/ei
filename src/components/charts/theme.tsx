import React from 'react';
import { useIsDarkMode } from '../ui/EChartCanvas';

/**
 * Consistent, high-contrast enterprise color system shared across all EIOS Recharts components.
 */
export const ENTERPRISE_PALETTE = {
  primary: '#0ea5e9', // Sky 500 — primary revenue / asset anchor
  secondary: '#6366f1', // Indigo 500 — comparative series / subtotal
  positive: '#10b981', // Emerald 500 — favorable delta / profit / OTD
  warning: '#f59e0b', // Amber 500 — tax / threshold / fiscal book
  negative: '#f43f5e', // Rose 500 — expense / unfavorable delta / risk
  accent: '#06b6d4', // Cyan 500 — liquidity / auxiliary metric
  violet: '#8b5cf6', // Violet 500 — secondary category
  neutral: '#64748b', // Slate 500 — baseline comparison
} as const;

export const ENTERPRISE_SERIES_COLORS = [
  ENTERPRISE_PALETTE.primary,
  ENTERPRISE_PALETTE.secondary,
  ENTERPRISE_PALETTE.positive,
  ENTERPRISE_PALETTE.warning,
  ENTERPRISE_PALETTE.negative,
  ENTERPRISE_PALETTE.accent,
  ENTERPRISE_PALETTE.violet,
];

export interface StandardChartDatum {
  label: string;
  [key: string]: string | number | boolean | null | undefined;
}

export interface ChartSeriesConfig {
  key: string;
  label: string;
  color?: string;
  dashed?: boolean;
  stackId?: string;
}

export interface WaterfallStepDatum {
  label: string;
  value: number;
  stepType?: 'start' | 'delta' | 'total';
  description?: string;
}

export interface StandardChartProps {
  height?: number;
  className?: string;
  valueFormatter?: (value: number) => string;
  secondaryValueFormatter?: (value: number) => string;
  showLegend?: boolean;
  showGrid?: boolean;
  emptyMessage?: string;
}

export function useChartPaletteTheme() {
  const isDark = useIsDarkMode();
  return {
    isDark,
    axisText: isDark ? '#94a3b8' : '#64748b',
    labelText: isDark ? '#cbd5e1' : '#334155',
    gridLine: isDark ? 'rgba(148, 163, 184, 0.14)' : 'rgba(15, 23, 42, 0.08)',
    cursorFill: isDark ? 'rgba(148, 163, 184, 0.08)' : 'rgba(15, 23, 42, 0.04)',
    zeroLine: isDark ? 'rgba(148, 163, 184, 0.35)' : 'rgba(15, 23, 42, 0.25)',
    barTrack: isDark ? 'rgba(30, 41, 59, 0.4)' : 'rgba(241, 245, 249, 0.8)',
  };
}

export interface TooltipEntry {
  name?: string;
  dataKey?: string | number;
  value?: number | string | Array<number | string>;
  color?: string;
  payload?: Record<string, any>;
}

export function EnterpriseChartTooltip({
  active,
  payload,
  label,
  valueFormatter,
  secondaryValueFormatter,
  secondaryKeys,
}: {
  active?: boolean;
  payload?: TooltipEntry[];
  label?: string | number;
  valueFormatter?: (value: number) => string;
  secondaryValueFormatter?: (value: number) => string;
  secondaryKeys?: string[];
}) {
  if (!active || !payload || payload.length === 0) return null;

  const visibleItems = payload.filter((item) => item.dataKey !== '__spacer');
  if (visibleItems.length === 0) return null;

  return (
    <div className="rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 py-2.5 shadow-lg text-xs max-w-[260px]">
      {label !== undefined && label !== '' && (
        <div className="font-semibold text-slate-900 dark:text-slate-100 mb-1.5 border-b border-slate-100 dark:border-slate-800 pb-1">
          {String(label)}
        </div>
      )}
      <div className="space-y-1">
        {visibleItems.map((entry, idx) => {
          const numericVal = Array.isArray(entry.value)
            ? Number(entry.value[1] ?? 0) - Number(entry.value[0] ?? 0)
            : Number(entry.value ?? 0);
          const isSecondary =
            secondaryKeys && entry.dataKey !== undefined && secondaryKeys.includes(String(entry.dataKey));
          const formatted =
            isSecondary && secondaryValueFormatter
              ? secondaryValueFormatter(numericVal)
              : valueFormatter
              ? valueFormatter(numericVal)
              : numericVal.toLocaleString('id-ID');

          return (
            <div key={`${String(entry.dataKey)}-${idx}`} className="flex items-center justify-between gap-4">
              <span className="inline-flex items-center gap-1.5 text-slate-600 dark:text-slate-300 truncate">
                <span
                  className="w-2 h-2 rounded-xs shrink-0"
                  style={{ backgroundColor: entry.color || ENTERPRISE_PALETTE.primary }}
                />
                <span className="truncate">{entry.name}</span>
              </span>
              <span className="font-mono tabular-nums font-semibold text-slate-900 dark:text-slate-50 shrink-0">
                {formatted}
              </span>
            </div>
          );
        })}
      </div>
    </div>
  );
}
