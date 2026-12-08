import React, { useId } from 'react';
import {
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  Legend,
  ReferenceLine,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import {
  ChartSeriesConfig,
  ENTERPRISE_SERIES_COLORS,
  EnterpriseChartTooltip,
  StandardChartDatum,
  StandardChartProps,
  useChartPaletteTheme,
} from './theme';

export interface EnterpriseBarChartProps extends StandardChartProps {
  data: StandardChartDatum[];
  series: ChartSeriesConfig[];
  labelKey?: string;
  layout?: 'horizontal' | 'vertical';
  stacked?: boolean;
  showZeroLine?: boolean;
  barColors?: string[];
  maxBarSize?: number;
}

export function EnterpriseBarChart({
  data,
  series,
  labelKey = 'label',
  layout = 'horizontal',
  stacked = false,
  showZeroLine = false,
  barColors,
  maxBarSize = 36,
  height = 230,
  className = '',
  valueFormatter,
  showLegend = true,
  showGrid = true,
  emptyMessage = 'Belum ada data untuk divisualisasikan.',
}: EnterpriseBarChartProps) {
  const uid = useId().replace(/:/g, '');
  const t = useChartPaletteTheme();

  if (!data || data.length === 0 || series.length === 0) {
    return (
      <div
        style={{ height }}
        className={`flex items-center justify-center text-xs text-slate-500 dark:text-slate-400 border border-dashed border-slate-200 dark:border-slate-800 rounded-lg ${className}`}
      >
        {emptyMessage}
      </div>
    );
  }

  const isVerticalLayout = layout === 'vertical';
  const formatVal = (v: number) => (valueFormatter ? valueFormatter(v) : v.toLocaleString('id-ID'));

  return (
    <div style={{ height }} className={`w-full min-w-0 ${className}`}>
      <ResponsiveContainer width="100%" height="100%" minWidth={0}>
        <BarChart
          data={data}
          layout={isVerticalLayout ? 'vertical' : 'horizontal'}
          margin={{ top: 10, right: 14, left: isVerticalLayout ? 8 : 4, bottom: 4 }}
          barCategoryGap="22%"
        >
          <defs>
            {series.map((s, idx) => {
              const color = s.color || ENTERPRISE_SERIES_COLORS[idx % ENTERPRISE_SERIES_COLORS.length];
              return (
                <linearGradient
                  key={s.key}
                  id={`${uid}-bar-${s.key}`}
                  x1="0"
                  y1="0"
                  x2={isVerticalLayout ? '1' : '0'}
                  y2={isVerticalLayout ? '0' : '1'}
                >
                  <stop offset="0%" stopColor={color} stopOpacity={0.95} />
                  <stop offset="100%" stopColor={color} stopOpacity={0.48} />
                </linearGradient>
              );
            })}
          </defs>

          {showGrid && (
            <CartesianGrid
              strokeDasharray="3 3"
              vertical={isVerticalLayout}
              horizontal={!isVerticalLayout}
              stroke={t.gridLine}
            />
          )}

          {isVerticalLayout ? (
            <>
              <XAxis
                type="number"
                tick={{ fill: t.axisText, fontSize: 10, fontFamily: 'JetBrains Mono, monospace' }}
                axisLine={false}
                tickLine={false}
                tickFormatter={(v) => formatVal(Number(v))}
              />
              <YAxis
                type="category"
                dataKey={labelKey}
                width={108}
                tick={{ fill: t.labelText, fontSize: 11 }}
                axisLine={{ stroke: t.gridLine }}
                tickLine={false}
              />
            </>
          ) : (
            <>
              <XAxis
                dataKey={labelKey}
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
                width={74}
                tickFormatter={(v) => formatVal(Number(v))}
              />
            </>
          )}

          <Tooltip
            cursor={{ fill: t.cursorFill }}
            content={(props: any) => <EnterpriseChartTooltip {...props} valueFormatter={valueFormatter} />}
          />

          {showLegend && series.length > 1 && (
            <Legend
              verticalAlign="top"
              align="right"
              iconType="square"
              iconSize={9}
              wrapperStyle={{ fontSize: 11, color: t.axisText, paddingBottom: 8 }}
            />
          )}

          {showZeroLine &&
            (isVerticalLayout ? (
              <ReferenceLine x={0} stroke={t.zeroLine} strokeDasharray="2 2" />
            ) : (
              <ReferenceLine y={0} stroke={t.zeroLine} strokeDasharray="2 2" />
            ))}

          {series.map((s, idx) => {
            const fallbackColor = s.color || ENTERPRISE_SERIES_COLORS[idx % ENTERPRISE_SERIES_COLORS.length];
            const stackId = stacked ? s.stackId || 'stack' : s.stackId;
            return (
              <Bar
                key={s.key}
                dataKey={s.key}
                name={s.label}
                stackId={stackId}
                fill={barColors ? fallbackColor : `url(#${uid}-bar-${s.key})`}
                radius={isVerticalLayout ? [0, 4, 4, 0] : [5, 5, 0, 0]}
                maxBarSize={maxBarSize}
              >
                {barColors &&
                  data.map((_, rowIdx) => (
                    <Cell key={`cell-${rowIdx}`} fill={barColors[rowIdx % barColors.length]} />
                  ))}
              </Bar>
            );
          })}
        </BarChart>
      </ResponsiveContainer>
    </div>
  );
}
