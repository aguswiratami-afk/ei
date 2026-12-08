import React, { useId } from 'react';
import {
  Area,
  CartesianGrid,
  ComposedChart,
  Legend,
  Line,
  ReferenceLine,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import {
  ChartSeriesConfig,
  ENTERPRISE_PALETTE,
  ENTERPRISE_SERIES_COLORS,
  EnterpriseChartTooltip,
  StandardChartDatum,
  StandardChartProps,
  useChartPaletteTheme,
} from './theme';

export interface TrendLineChartProps extends StandardChartProps {
  data: StandardChartDatum[];
  series: ChartSeriesConfig[];
  secondarySeries?: ChartSeriesConfig & { unitSuffix?: string };
  labelKey?: string;
  variant?: 'line' | 'area';
  smooth?: boolean;
  showDots?: boolean;
  showZeroLine?: boolean;
}

export function TrendLineChart({
  data,
  series,
  secondarySeries,
  labelKey = 'label',
  variant = 'area',
  smooth = true,
  showDots,
  showZeroLine = false,
  height = 230,
  className = '',
  valueFormatter,
  secondaryValueFormatter,
  showLegend = true,
  showGrid = true,
  emptyMessage = 'Belum ada data tren untuk divisualisasikan.',
}: TrendLineChartProps) {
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

  const curveType = smooth ? 'monotone' : 'linear';
  const renderDots = showDots ?? data.length <= 16;
  const formatPrimary = (v: number) => (valueFormatter ? valueFormatter(v) : v.toLocaleString('id-ID'));
  const formatSecondary = (v: number) =>
    secondaryValueFormatter
      ? secondaryValueFormatter(v)
      : `${v.toLocaleString('id-ID')}${secondarySeries?.unitSuffix || ''}`;

  return (
    <div style={{ height }} className={`w-full min-w-0 ${className}`}>
      <ResponsiveContainer width="100%" height="100%" minWidth={0}>
        <ComposedChart data={data} margin={{ top: 10, right: secondarySeries ? 10 : 14, left: 4, bottom: 4 }}>
          <defs>
            {series.map((s, idx) => {
              const color = s.color || ENTERPRISE_SERIES_COLORS[idx % ENTERPRISE_SERIES_COLORS.length];
              return (
                <linearGradient key={s.key} id={`${uid}-trend-${s.key}`} x1="0" y1="0" x2="0" y2="1">
                  <stop offset="5%" stopColor={color} stopOpacity={0.3} />
                  <stop offset="95%" stopColor={color} stopOpacity={0.02} />
                </linearGradient>
              );
            })}
          </defs>

          {showGrid && <CartesianGrid strokeDasharray="3 3" vertical={false} stroke={t.gridLine} />}

          <XAxis
            dataKey={labelKey}
            tick={{ fill: t.axisText, fontSize: 10, fontFamily: 'JetBrains Mono, monospace' }}
            axisLine={{ stroke: t.gridLine }}
            tickLine={false}
          />
          <YAxis
            yAxisId="left"
            tick={{ fill: t.axisText, fontSize: 10, fontFamily: 'JetBrains Mono, monospace' }}
            axisLine={false}
            tickLine={false}
            width={74}
            tickFormatter={(v) => formatPrimary(Number(v))}
          />
          {secondarySeries && (
            <YAxis
              yAxisId="right"
              orientation="right"
              tick={{
                fill: secondarySeries.color || ENTERPRISE_PALETTE.warning,
                fontSize: 10,
                fontFamily: 'JetBrains Mono, monospace',
              }}
              axisLine={false}
              tickLine={false}
              width={48}
              tickFormatter={(v) => formatSecondary(Number(v))}
            />
          )}

          <Tooltip
            content={(props: any) => (
              <EnterpriseChartTooltip
                {...props}
                valueFormatter={valueFormatter}
                secondaryValueFormatter={formatSecondary}
                secondaryKeys={secondarySeries ? [secondarySeries.key] : undefined}
              />
            )}
          />

          {showLegend && (series.length > 1 || Boolean(secondarySeries)) && (
            <Legend
              verticalAlign="top"
              align="right"
              iconType="plainline"
              iconSize={12}
              wrapperStyle={{ fontSize: 11, color: t.axisText, paddingBottom: 8 }}
            />
          )}

          {showZeroLine && <ReferenceLine yAxisId="left" y={0} stroke={t.zeroLine} strokeDasharray="2 2" />}

          {series.map((s, idx) => {
            const color = s.color || ENTERPRISE_SERIES_COLORS[idx % ENTERPRISE_SERIES_COLORS.length];
            if (variant === 'area') {
              return (
                <Area
                  key={s.key}
                  yAxisId="left"
                  type={curveType}
                  dataKey={s.key}
                  name={s.label}
                  stroke={color}
                  strokeWidth={2.25}
                  strokeDasharray={s.dashed ? '4 4' : undefined}
                  fill={`url(#${uid}-trend-${s.key})`}
                  dot={renderDots ? { r: 2.5, fill: color, strokeWidth: 0 } : false}
                  activeDot={{ r: 4.5, strokeWidth: 0 }}
                />
              );
            }
            return (
              <Line
                key={s.key}
                yAxisId="left"
                type={curveType}
                dataKey={s.key}
                name={s.label}
                stroke={color}
                strokeWidth={2.25}
                strokeDasharray={s.dashed ? '4 4' : undefined}
                dot={renderDots ? { r: 3, fill: color, strokeWidth: 0 } : false}
                activeDot={{ r: 5, strokeWidth: 0 }}
              />
            );
          })}

          {secondarySeries && (
            <Line
              yAxisId="right"
              type={curveType}
              dataKey={secondarySeries.key}
              name={secondarySeries.label}
              stroke={secondarySeries.color || ENTERPRISE_PALETTE.warning}
              strokeWidth={2.25}
              strokeDasharray={secondarySeries.dashed ? '4 4' : undefined}
              dot={renderDots ? { r: 3, fill: secondarySeries.color || ENTERPRISE_PALETTE.warning, strokeWidth: 0 } : false}
              activeDot={{ r: 5, strokeWidth: 0 }}
            />
          )}
        </ComposedChart>
      </ResponsiveContainer>
    </div>
  );
}
