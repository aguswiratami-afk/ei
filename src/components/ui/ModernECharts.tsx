import React, { useMemo } from 'react';
import * as echarts from 'echarts';
import { EChartCanvas, useIsDarkMode } from './EChartCanvas';

const PALETTE = {
  sky: '#0ea5e9',
  indigo: '#6366f1',
  emerald: '#10b981',
  amber: '#f59e0b',
  rose: '#f43f5e',
  violet: '#8b5cf6',
  cyan: '#06b6d4',
};

function makeThemeTokens(isDark: boolean) {
  return {
    text: isDark ? '#cbd5e1' : '#334155',
    muted: isDark ? '#94a3b8' : '#64748b',
    gridLine: isDark ? 'rgba(148, 163, 184, 0.14)' : 'rgba(15, 23, 42, 0.08)',
    tooltipBg: isDark ? '#0f172a' : '#ffffff',
    tooltipBorder: isDark ? '#334155' : '#e2e8f0',
    tooltipText: isDark ? '#f8fafc' : '#0f172a',
    track: isDark ? 'rgba(148, 163, 184, 0.16)' : 'rgba(15, 23, 42, 0.08)',
  };
}

function gradV(top: string, bottom: string) {
  return new echarts.graphic.LinearGradient(0, 0, 0, 1, [
    { offset: 0, color: top },
    { offset: 1, color: bottom },
  ]);
}

function gradH(left: string, right: string) {
  return new echarts.graphic.LinearGradient(0, 0, 1, 0, [
    { offset: 0, color: left },
    { offset: 1, color: right },
  ]);
}

/**
 * 1. Radial Segmented Arc / Progress Ring Gauge (Ref Images 1, 3, 4, 5)
 */
export function RadialGaugeEChart({
  title,
  value,
  max = 100,
  unit = '%',
  colorStart = '#0ea5e9',
  colorEnd = '#10b981',
  segmented = false,
  height = 175,
}: {
  title: string;
  value: number;
  max?: number;
  unit?: string;
  colorStart?: string;
  colorEnd?: string;
  segmented?: boolean;
  height?: number;
}) {
  const isDark = useIsDarkMode();
  const t = makeThemeTokens(isDark);
  const clamped = Math.max(0, Math.min(max, Number.isFinite(value) ? value : 0));

  const option = useMemo<echarts.EChartsCoreOption>(() => {
    if (segmented) {
      return {
        series: [
          {
            type: 'gauge',
            startAngle: 205,
            endAngle: -25,
            min: 0,
            max,
            splitNumber: 8,
            radius: '92%',
            center: ['50%', '62%'],
            progress: {
              show: true,
              width: 12,
              roundCap: true,
              itemStyle: { color: gradH(colorStart, colorEnd) },
            },
            pointer: { show: false },
            axisLine: {
              roundCap: true,
              lineStyle: { width: 12, color: [[1, t.track]] },
            },
            axisTick: {
              distance: -20,
              splitNumber: 3,
              lineStyle: { width: 1.5, color: t.muted },
            },
            splitLine: {
              distance: -22,
              length: 6,
              lineStyle: { width: 2, color: t.muted },
            },
            axisLabel: { show: false },
            title: {
              show: true,
              offsetCenter: [0, '30%'],
              color: t.muted,
              fontSize: 11,
              fontWeight: 500,
            },
            detail: {
              valueAnimation: true,
              offsetCenter: [0, '-4%'],
              fontSize: 18,
              fontWeight: 700,
              fontFamily: 'JetBrains Mono, monospace',
              color: t.text,
              formatter: (v: number) => `${v.toFixed(unit === 'x' ? 2 : 1)}${unit}`,
            },
            data: [{ value: clamped, name: title }],
          },
        ],
      };
    }

    return {
      series: [
        {
          type: 'gauge',
          startAngle: 90,
          endAngle: -270,
          min: 0,
          max,
          radius: '86%',
          center: ['50%', '50%'],
          pointer: { show: false },
          progress: {
            show: true,
            overlap: false,
            roundCap: true,
            clip: false,
            itemStyle: { color: gradH(colorStart, colorEnd) },
          },
          axisLine: {
            lineStyle: { width: 11, color: [[1, t.track]] },
          },
          splitLine: { show: false },
          axisTick: { show: false },
          axisLabel: { show: false },
          title: {
            show: true,
            offsetCenter: [0, '24%'],
            color: t.muted,
            fontSize: 11,
            fontWeight: 500,
          },
          detail: {
            valueAnimation: true,
            offsetCenter: [0, '-8%'],
            fontSize: 18,
            fontWeight: 700,
            fontFamily: 'JetBrains Mono, monospace',
            color: t.text,
            formatter: (v: number) => `${v.toFixed(1)}${unit}`,
          },
          data: [{ value: clamped, name: title }],
        },
      ],
    };
  }, [clamped, max, title, unit, colorStart, colorEnd, segmented, t]);

  return <EChartCanvas option={option} height={height} />;
}

/**
 * 2. Smooth Spline Gradient Area Chart (Ref Images 1, 2, 4, 5)
 */
export function SplineAreaEChart({
  labels,
  series,
  height = 240,
  valueFormatter,
}: {
  labels: string[];
  series: Array<{
    name: string;
    data: number[];
    color: string;
    dashed?: boolean;
    area?: boolean;
  }>;
  height?: number;
  valueFormatter?: (v: number) => string;
}) {
  const isDark = useIsDarkMode();
  const t = makeThemeTokens(isDark);

  const option = useMemo<echarts.EChartsCoreOption>(() => ({
    tooltip: {
      trigger: 'axis',
      backgroundColor: t.tooltipBg,
      borderColor: t.tooltipBorder,
      textStyle: { color: t.tooltipText, fontSize: 12 },
      valueFormatter: valueFormatter ? (v: any) => valueFormatter(Number(v)) : undefined,
    },
    legend: {
      top: 0,
      right: 0,
      textStyle: { color: t.muted, fontSize: 11 },
      itemWidth: 12,
      itemHeight: 8,
    },
    grid: { left: 12, right: 16, top: 34, bottom: 8, containLabel: true },
    xAxis: {
      type: 'category',
      boundaryGap: false,
      data: labels,
      axisLine: { lineStyle: { color: t.gridLine } },
      axisLabel: { color: t.muted, fontSize: 10, fontFamily: 'JetBrains Mono, monospace' },
    },
    yAxis: {
      type: 'value',
      splitLine: { lineStyle: { color: t.gridLine, type: 'dashed' } },
      axisLabel: {
        color: t.muted,
        fontSize: 10,
        fontFamily: 'JetBrains Mono, monospace',
        formatter: (v: number) => (valueFormatter ? valueFormatter(v) : v.toLocaleString('id-ID')),
      },
    },
    series: series.map((s) => ({
      name: s.name,
      type: 'line',
      smooth: 0.42,
      showSymbol: labels.length <= 16,
      symbolSize: 5,
      lineStyle: {
        width: 2.5,
        color: s.color,
        type: s.dashed ? 'dashed' : 'solid',
      },
      itemStyle: { color: s.color },
      areaStyle: s.area === false
        ? undefined
        : {
            color: gradV(`${s.color}48`, `${s.color}03`),
          },
      data: s.data,
    })),
  }), [labels, series, t, valueFormatter]);

  return <EChartCanvas option={option} height={height} />;
}

/**
 * 3. Combo Gradient Bar + Trend Line Chart (Ref Images 1, 2, 3, 5)
 */
export function ComboBarLineEChart({
  labels,
  bars,
  line,
  height = 240,
  barFormatter,
  lineFormatter,
}: {
  labels: string[];
  bars: Array<{
    name: string;
    data: number[];
    colorTop: string;
    colorBottom?: string;
  }>;
  line?: {
    name: string;
    data: number[];
    color: string;
    yAxisSuffix?: string;
    separateAxis?: boolean;
  };
  height?: number;
  barFormatter?: (v: number) => string;
  lineFormatter?: (v: number) => string;
}) {
  const isDark = useIsDarkMode();
  const t = makeThemeTokens(isDark);

  const option = useMemo<echarts.EChartsCoreOption>(() => {
    const yAxes: any[] = [
      {
        type: 'value',
        splitLine: { lineStyle: { color: t.gridLine, type: 'dashed' } },
        axisLabel: {
          color: t.muted,
          fontSize: 10,
          fontFamily: 'JetBrains Mono, monospace',
          formatter: (v: number) => (barFormatter ? barFormatter(v) : v.toLocaleString('id-ID')),
        },
      },
    ];

    if (line?.separateAxis) {
      yAxes.push({
        type: 'value',
        splitLine: { show: false },
        axisLabel: {
          color: line.color,
          fontSize: 10,
          fontFamily: 'JetBrains Mono, monospace',
          formatter: (v: number) => `${v}${line.yAxisSuffix || ''}`,
        },
      });
    }

    const seriesList: any[] = bars.map((b) => ({
      name: b.name,
      type: 'bar',
      barMaxWidth: 28,
      itemStyle: {
        borderRadius: [5, 5, 0, 0],
        color: gradV(b.colorTop, b.colorBottom || `${b.colorTop}55`),
      },
      data: b.data,
    }));

    if (line) {
      seriesList.push({
        name: line.name,
        type: 'line',
        yAxisIndex: line.separateAxis ? 1 : 0,
        smooth: 0.38,
        symbolSize: 6,
        lineStyle: { width: 2.5, color: line.color },
        itemStyle: { color: line.color },
        tooltip: {
          valueFormatter: lineFormatter ? (v: any) => lineFormatter(Number(v)) : undefined,
        },
        data: line.data,
      });
    }

    return {
      tooltip: {
        trigger: 'axis',
        axisPointer: { type: 'shadow' },
        backgroundColor: t.tooltipBg,
        borderColor: t.tooltipBorder,
        textStyle: { color: t.tooltipText, fontSize: 12 },
      },
      legend: {
        top: 0,
        right: 0,
        textStyle: { color: t.muted, fontSize: 11 },
        itemWidth: 12,
        itemHeight: 8,
      },
      grid: { left: 10, right: line?.separateAxis ? 14 : 10, top: 34, bottom: 8, containLabel: true },
      xAxis: {
        type: 'category',
        data: labels,
        axisLine: { lineStyle: { color: t.gridLine } },
        axisLabel: {
          color: t.muted,
          fontSize: 10,
          interval: 0,
          rotate: labels.length > 7 ? 20 : 0,
        },
      },
      yAxis: yAxes,
      series: seriesList,
    };
  }, [labels, bars, line, t, barFormatter, lineFormatter]);

  return <EChartCanvas option={option} height={height} />;
}

/**
 * 4. Pipeline / Financial Flow Funnel Chart (Ref Images 1, 2, 5)
 */
export function PipelineFunnelEChart({
  items,
  height = 240,
  valueFormatter,
}: {
  items: Array<{ name: string; value: number; color?: string }>;
  height?: number;
  valueFormatter?: (v: number) => string;
}) {
  const isDark = useIsDarkMode();
  const t = makeThemeTokens(isDark);
  const defaultColors = [PALETTE.indigo, PALETTE.sky, PALETTE.cyan, PALETTE.emerald, PALETTE.amber];

  const option = useMemo<echarts.EChartsCoreOption>(() => ({
    tooltip: {
      trigger: 'item',
      backgroundColor: t.tooltipBg,
      borderColor: t.tooltipBorder,
      textStyle: { color: t.tooltipText, fontSize: 12 },
      formatter: (p: any) =>
        `${p.name}: <strong>${valueFormatter ? valueFormatter(Number(p.value)) : Number(p.value).toLocaleString('id-ID')}</strong>`,
    },
    series: [
      {
        type: 'funnel',
        left: '8%',
        top: 12,
        bottom: 12,
        width: '72%',
        minSize: '18%',
        maxSize: '100%',
        sort: 'none',
        gap: 4,
        label: {
          show: true,
          position: 'inside',
          color: '#ffffff',
          fontSize: 11,
          fontWeight: 600,
          formatter: (p: any) =>
            `${p.name}\n${valueFormatter ? valueFormatter(Number(p.value)) : Number(p.value).toLocaleString('id-ID')}`,
        },
        itemStyle: {
          borderColor: 'transparent',
          borderRadius: 4,
        },
        data: items.map((item, idx) => ({
          name: item.name,
          value: Math.max(0, item.value),
          itemStyle: { color: item.color || defaultColors[idx % defaultColors.length] },
        })),
      },
    ],
  }), [items, t, valueFormatter]);

  return <EChartCanvas option={option} height={height} />;
}

/**
 * 5. Nightingale Rose / Multi-Segment Donut Chart (Ref Images 1, 2, 3, 4, 5)
 */
export function RoseOrDonutEChart({
  items,
  variant = 'rose',
  centerLabel,
  height = 240,
  valueFormatter,
}: {
  items: Array<{ name: string; value: number; color?: string }>;
  variant?: 'rose' | 'donut';
  centerLabel?: string;
  height?: number;
  valueFormatter?: (v: number) => string;
}) {
  const isDark = useIsDarkMode();
  const t = makeThemeTokens(isDark);
  const colors = [PALETTE.sky, PALETTE.indigo, PALETTE.emerald, PALETTE.amber, PALETTE.rose, PALETTE.violet, PALETTE.cyan];

  const option = useMemo<echarts.EChartsCoreOption>(() => ({
    tooltip: {
      trigger: 'item',
      backgroundColor: t.tooltipBg,
      borderColor: t.tooltipBorder,
      textStyle: { color: t.tooltipText, fontSize: 12 },
      formatter: (p: any) =>
        `${p.name}: <strong>${valueFormatter ? valueFormatter(Number(p.value)) : Number(p.value).toLocaleString('id-ID')}</strong> (${p.percent}%)`,
    },
    legend: {
      bottom: 0,
      textStyle: { color: t.muted, fontSize: 10 },
      itemWidth: 10,
      itemHeight: 10,
    },
    title: centerLabel && variant === 'donut'
      ? {
          text: centerLabel,
          left: 'center',
          top: '39%',
          textStyle: { color: t.text, fontSize: 13, fontWeight: 700, fontFamily: 'JetBrains Mono, monospace' },
        }
      : undefined,
    series: [
      {
        type: 'pie',
        radius: variant === 'rose' ? ['24%', '74%'] : ['52%', '76%'],
        center: ['50%', '44%'],
        roseType: variant === 'rose' ? 'radius' : undefined,
        padAngle: 2,
        itemStyle: { borderRadius: 5 },
        label: {
          color: t.text,
          fontSize: 10,
          formatter: '{b}\n{d}%',
        },
        data: items.map((item, idx) => ({
          name: item.name,
          value: Math.max(0.01, item.value),
          itemStyle: { color: item.color || colors[idx % colors.length] },
        })),
      },
    ],
  }), [items, variant, centerLabel, t, valueFormatter]);

  return <EChartCanvas option={option} height={height} />;
}

/**
 * 6. Cost / Allocation Treemap Chart (Ref Image 3)
 */
export function AllocationTreemapEChart({
  items,
  height = 230,
  valueFormatter,
}: {
  items: Array<{ name: string; value: number; color?: string }>;
  height?: number;
  valueFormatter?: (v: number) => string;
}) {
  const isDark = useIsDarkMode();
  const t = makeThemeTokens(isDark);
  const colors = ['#0284c7', '#4f46e5', '#0d9488', '#d97706', '#e11d48', '#7c3aed'];

  const option = useMemo<echarts.EChartsCoreOption>(() => ({
    tooltip: {
      backgroundColor: t.tooltipBg,
      borderColor: t.tooltipBorder,
      textStyle: { color: t.tooltipText, fontSize: 12 },
      formatter: (p: any) =>
        `${p.name}: <strong>${valueFormatter ? valueFormatter(Number(p.value)) : Number(p.value).toLocaleString('id-ID')}</strong>`,
    },
    series: [
      {
        type: 'treemap',
        roam: false,
        nodeClick: false,
        breadcrumb: { show: false },
        left: 0,
        right: 0,
        top: 4,
        bottom: 4,
        itemStyle: {
          borderColor: isDark ? '#090E1A' : '#ffffff',
          borderWidth: 2,
          gapWidth: 2,
          borderRadius: 6,
        },
        label: {
          show: true,
          fontSize: 11,
          fontWeight: 600,
          color: '#ffffff',
          formatter: (p: any) =>
            `${p.name}\n${valueFormatter ? valueFormatter(Number(p.value)) : Number(p.value).toLocaleString('id-ID')}`,
        },
        data: items.map((it, idx) => ({
          name: it.name,
          value: Math.max(0, it.value),
          itemStyle: { color: it.color || colors[idx % colors.length] },
        })),
      },
    ],
  }), [items, isDark, t, valueFormatter]);

  return <EChartCanvas option={option} height={height} />;
}

/**
 * 7. Stacked Horizontal Bar Chart (Ref Images 3 & 5)
 */
export function StackedHorizontalEChart({
  labels,
  segments,
  height = 220,
  valueFormatter,
}: {
  labels: string[];
  segments: Array<{ name: string; data: number[]; color: string }>;
  height?: number;
  valueFormatter?: (v: number) => string;
}) {
  const isDark = useIsDarkMode();
  const t = makeThemeTokens(isDark);

  const option = useMemo<echarts.EChartsCoreOption>(() => ({
    tooltip: {
      trigger: 'axis',
      axisPointer: { type: 'shadow' },
      backgroundColor: t.tooltipBg,
      borderColor: t.tooltipBorder,
      textStyle: { color: t.tooltipText, fontSize: 12 },
      valueFormatter: valueFormatter ? (v: any) => valueFormatter(Number(v)) : undefined,
    },
    legend: {
      top: 0,
      right: 0,
      textStyle: { color: t.muted, fontSize: 11 },
      itemWidth: 12,
      itemHeight: 8,
    },
    grid: { left: 8, right: 16, top: 32, bottom: 6, containLabel: true },
    xAxis: {
      type: 'value',
      splitLine: { lineStyle: { color: t.gridLine, type: 'dashed' } },
      axisLabel: {
        color: t.muted,
        fontSize: 10,
        fontFamily: 'JetBrains Mono, monospace',
        formatter: (v: number) => (valueFormatter ? valueFormatter(v) : v.toLocaleString('id-ID')),
      },
    },
    yAxis: {
      type: 'category',
      data: labels,
      axisLine: { lineStyle: { color: t.gridLine } },
      axisLabel: { color: t.text, fontSize: 11, fontFamily: 'JetBrains Mono, monospace' },
    },
    series: segments.map((seg, idx) => ({
      name: seg.name,
      type: 'bar',
      stack: 'total',
      barMaxWidth: 20,
      itemStyle: {
        color: seg.color,
        borderRadius: idx === segments.length - 1 ? [0, 4, 4, 0] : [0, 0, 0, 0],
      },
      data: seg.data,
    })),
  }), [labels, segments, t, valueFormatter]);

  return <EChartCanvas option={option} height={height} />;
}
