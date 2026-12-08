import React, { useId } from 'react';
import {
  Area,
  AreaChart,
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  ComposedChart,
  Legend,
  Line,
  ReferenceLine,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { useIsDarkMode } from './EChartCanvas';

export const RECHARTS_PALETTE = {
  sky: '#0ea5e9',
  indigo: '#6366f1',
  emerald: '#10b981',
  amber: '#f59e0b',
  rose: '#f43f5e',
  violet: '#8b5cf6',
  cyan: '#06b6d4',
};

function useChartTheme() {
  const isDark = useIsDarkMode();
  return {
    isDark,
    axisText: isDark ? '#94a3b8' : '#64748b',
    labelText: isDark ? '#cbd5e1' : '#334155',
    gridLine: isDark ? 'rgba(148, 163, 184, 0.14)' : 'rgba(15, 23, 42, 0.08)',
    cursorFill: isDark ? 'rgba(148, 163, 184, 0.08)' : 'rgba(15, 23, 42, 0.04)',
    zeroLine: isDark ? 'rgba(148, 163, 184, 0.35)' : 'rgba(15, 23, 42, 0.25)',
  };
}

interface CustomTooltipPayloadItem {
  name?: string;
  dataKey?: string | number;
  value?: number | string;
  color?: string;
  payload?: Record<string, any>;
}

function EnterpriseTooltip({
  active,
  payload,
  label,
  valueFormatter,
  secondaryFormatter,
  secondaryKeys,
}: {
  active?: boolean;
  payload?: CustomTooltipPayloadItem[];
  label?: string | number;
  valueFormatter?: (v: number) => string;
  secondaryFormatter?: (v: number) => string;
  secondaryKeys?: string[];
}) {
  if (!active || !payload || payload.length === 0) return null;

  return (
    <div className="rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 py-2 shadow-lg text-xs">
      {label !== undefined && label !== '' && (
        <div className="font-semibold text-slate-900 dark:text-slate-100 mb-1.5 border-b border-slate-100 dark:border-slate-800 pb-1">
          {String(label)}
        </div>
      )}
      <div className="space-y-1">
        {payload.map((entry, idx) => {
          const rawVal = Number(entry.value ?? 0);
          const isSecondary =
            secondaryKeys && entry.dataKey !== undefined && secondaryKeys.includes(String(entry.dataKey));
          const formatted =
            isSecondary && secondaryFormatter
              ? secondaryFormatter(rawVal)
              : valueFormatter
              ? valueFormatter(rawVal)
              : rawVal.toLocaleString('id-ID');

          return (
            <div key={`${String(entry.dataKey)}-${idx}`} className="flex items-center justify-between gap-4">
              <span className="inline-flex items-center gap-1.5 text-slate-600 dark:text-slate-300">
                <span
                  className="w-2 h-2 rounded-xs shrink-0"
                  style={{ backgroundColor: entry.color || RECHARTS_PALETTE.sky }}
                />
                <span>{entry.name}</span>
              </span>
              <span className="font-mono tabular-nums font-semibold text-slate-900 dark:text-slate-50">
                {formatted}
              </span>
            </div>
          );
        })}
      </div>
    </div>
  );
}

/**
 * 1. Grouped / Single-Series Rounded Bar Comparison Chart (supports per-bar colors & negative reference line)
 */
export function RechartsBarComparisonChart({
  data,
  xKey = 'label',
  bars,
  height = 220,
  valueFormatter,
  showZeroLine = false,
  perPointColors,
}: {
  data: Array<Record<string, any>>;
  xKey?: string;
  bars: Array<{
    key: string;
    name: string;
    color: string;
    stackId?: string;
  }>;
  height?: number;
  valueFormatter?: (v: number) => string;
  showZeroLine?: boolean;
  perPointColors?: string[];
}) {
  const uid = useId().replace(/:/g, '');
  const t = useChartTheme();

  if (!data.length) return null;

  return (
    <div style={{ height }} className="w-full min-w-0">
      <ResponsiveContainer width="100%" height="100%" minWidth={0}>
        <BarChart data={data} margin={{ top: 10, right: 12, left: 4, bottom: 4 }} barCategoryGap="24%">
          <defs>
            {bars.map((b) => (
              <linearGradient key={b.key} id={`${uid}-bar-${b.key}`} x1="0" y1="0" x2="0" y2="1">
                <stop offset="0%" stopColor={b.color} stopOpacity={0.95} />
                <stop offset="100%" stopColor={b.color} stopOpacity={0.45} />
              </linearGradient>
            ))}
          </defs>
          <CartesianGrid strokeDasharray="3 3" vertical={false} stroke={t.gridLine} />
          <XAxis
            dataKey={xKey}
            tick={{ fill: t.axisText, fontSize: 10 }}
            axisLine={{ stroke: t.gridLine }}
            tickLine={false}
            interval={0}
            angle={data.length > 6 ? -15 : 0}
            textAnchor={data.length > 6 ? 'end' : 'middle'}
            height={data.length > 6 ? 44 : 26}
          />
          <YAxis
            tick={{ fill: t.axisText, fontSize: 10, fontFamily: 'JetBrains Mono, monospace' }}
            axisLine={false}
            tickLine={false}
            width={72}
            tickFormatter={(v) => (valueFormatter ? valueFormatter(Number(v)) : Number(v).toLocaleString('id-ID'))}
          />
          <Tooltip
            cursor={{ fill: t.cursorFill }}
            content={(props: any) => <EnterpriseTooltip {...props} valueFormatter={valueFormatter} />}
          />
          {bars.length > 1 && (
            <Legend
              verticalAlign="top"
              align="right"
              iconType="square"
              iconSize={9}
              wrapperStyle={{ fontSize: 11, color: t.axisText, paddingBottom: 8 }}
            />
          )}
          {showZeroLine && <ReferenceLine y={0} stroke={t.zeroLine} strokeDasharray="2 2" />}
          {bars.map((b) => (
            <Bar
              key={b.key}
              dataKey={b.key}
              name={b.name}
              stackId={b.stackId}
              fill={perPointColors ? b.color : `url(#${uid}-bar-${b.key})`}
              radius={[5, 5, 0, 0]}
              maxBarSize={34}
            >
              {perPointColors &&
                data.map((_, idx) => (
                  <Cell key={`cell-${idx}`} fill={perPointColors[idx % perPointColors.length]} />
                ))}
            </Bar>
          ))}
        </BarChart>
      </ResponsiveContainer>
    </div>
  );
}

/**
 * 2. Smooth Multi-Series Gradient Area Chart (Depreciation curves, PSAK 116 amortization, P&L trends)
 */
export function RechartsTrendAreaChart({
  data,
  xKey = 'label',
  series,
  height = 220,
  valueFormatter,
}: {
  data: Array<Record<string, any>>;
  xKey?: string;
  series: Array<{
    key: string;
    name: string;
    color: string;
    dashed?: boolean;
  }>;
  height?: number;
  valueFormatter?: (v: number) => string;
}) {
  const uid = useId().replace(/:/g, '');
  const t = useChartTheme();

  if (!data.length) return null;

  return (
    <div style={{ height }} className="w-full min-w-0">
      <ResponsiveContainer width="100%" height="100%" minWidth={0}>
        <AreaChart data={data} margin={{ top: 10, right: 12, left: 4, bottom: 4 }}>
          <defs>
            {series.map((s) => (
              <linearGradient key={s.key} id={`${uid}-area-${s.key}`} x1="0" y1="0" x2="0" y2="1">
                <stop offset="5%" stopColor={s.color} stopOpacity={0.32} />
                <stop offset="95%" stopColor={s.color} stopOpacity={0.02} />
              </linearGradient>
            ))}
          </defs>
          <CartesianGrid strokeDasharray="3 3" vertical={false} stroke={t.gridLine} />
          <XAxis
            dataKey={xKey}
            tick={{ fill: t.axisText, fontSize: 10, fontFamily: 'JetBrains Mono, monospace' }}
            axisLine={{ stroke: t.gridLine }}
            tickLine={false}
          />
          <YAxis
            tick={{ fill: t.axisText, fontSize: 10, fontFamily: 'JetBrains Mono, monospace' }}
            axisLine={false}
            tickLine={false}
            width={72}
            tickFormatter={(v) => (valueFormatter ? valueFormatter(Number(v)) : Number(v).toLocaleString('id-ID'))}
          />
          <Tooltip
            content={(props: any) => <EnterpriseTooltip {...props} valueFormatter={valueFormatter} />}
          />
          <Legend
            verticalAlign="top"
            align="right"
            iconType="plainline"
            iconSize={12}
            wrapperStyle={{ fontSize: 11, color: t.axisText, paddingBottom: 8 }}
          />
          {series.map((s) => (
            <Area
              key={s.key}
              type="monotone"
              dataKey={s.key}
              name={s.name}
              stroke={s.color}
              strokeWidth={2.25}
              strokeDasharray={s.dashed ? '4 4' : undefined}
              fill={`url(#${uid}-area-${s.key})`}
              dot={data.length <= 14 ? { r: 2.5, fill: s.color, strokeWidth: 0 } : false}
              activeDot={{ r: 4.5, strokeWidth: 0 }}
            />
          ))}
        </AreaChart>
      </ResponsiveContainer>
    </div>
  );
}

/**
 * 3. Composed Dual-Axis Chart (Spend / Volume Bars + % Rate / OTD Line)
 */
export function RechartsComboChart({
  data,
  xKey = 'label',
  bar,
  line,
  height = 230,
  barFormatter,
  lineFormatter,
}: {
  data: Array<Record<string, any>>;
  xKey?: string;
  bar: {
    key: string;
    name: string;
    color: string;
  };
  line: {
    key: string;
    name: string;
    color: string;
    unitSuffix?: string;
  };
  height?: number;
  barFormatter?: (v: number) => string;
  lineFormatter?: (v: number) => string;
}) {
  const uid = useId().replace(/:/g, '');
  const t = useChartTheme();

  if (!data.length) return null;

  return (
    <div style={{ height }} className="w-full min-w-0">
      <ResponsiveContainer width="100%" height="100%" minWidth={0}>
        <ComposedChart data={data} margin={{ top: 10, right: 8, left: 4, bottom: 4 }}>
          <defs>
            <linearGradient id={`${uid}-combo-bar`} x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stopColor={bar.color} stopOpacity={0.92} />
              <stop offset="100%" stopColor={bar.color} stopOpacity={0.38} />
            </linearGradient>
          </defs>
          <CartesianGrid strokeDasharray="3 3" vertical={false} stroke={t.gridLine} />
          <XAxis
            dataKey={xKey}
            tick={{ fill: t.axisText, fontSize: 10 }}
            axisLine={{ stroke: t.gridLine }}
            tickLine={false}
            interval={0}
            angle={data.length > 5 ? -14 : 0}
            textAnchor={data.length > 5 ? 'end' : 'middle'}
            height={data.length > 5 ? 42 : 26}
          />
          <YAxis
            yAxisId="left"
            tick={{ fill: t.axisText, fontSize: 10, fontFamily: 'JetBrains Mono, monospace' }}
            axisLine={false}
            tickLine={false}
            width={72}
            tickFormatter={(v) => (barFormatter ? barFormatter(Number(v)) : Number(v).toLocaleString('id-ID'))}
          />
          <YAxis
            yAxisId="right"
            orientation="right"
            domain={[0, 100]}
            tick={{ fill: line.color, fontSize: 10, fontFamily: 'JetBrains Mono, monospace' }}
            axisLine={false}
            tickLine={false}
            width={42}
            tickFormatter={(v) => `${v}${line.unitSuffix || '%'}`}
          />
          <Tooltip
            cursor={{ fill: t.cursorFill }}
            content={(props: any) => (
              <EnterpriseTooltip
                {...props}
                valueFormatter={barFormatter}
                secondaryFormatter={lineFormatter || ((v) => `${v}${line.unitSuffix || '%'}`)}
                secondaryKeys={[line.key]}
              />
            )}
          />
          <Legend
            verticalAlign="top"
            align="right"
            iconSize={10}
            wrapperStyle={{ fontSize: 11, color: t.axisText, paddingBottom: 8 }}
          />
          <Bar
            yAxisId="left"
            dataKey={bar.key}
            name={bar.name}
            fill={`url(#${uid}-combo-bar)`}
            radius={[5, 5, 0, 0]}
            maxBarSize={34}
          />
          <Line
            yAxisId="right"
            type="monotone"
            dataKey={line.key}
            name={line.name}
            stroke={line.color}
            strokeWidth={2.5}
            dot={{ r: 3.5, fill: line.color, strokeWidth: 0 }}
            activeDot={{ r: 5 }}
          />
        </ComposedChart>
      </ResponsiveContainer>
    </div>
  );
}
