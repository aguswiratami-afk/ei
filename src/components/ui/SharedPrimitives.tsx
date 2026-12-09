import React from 'react';
import { AlertTriangle, CheckCircle2, Info, X, RefreshCw } from 'lucide-react';

export function PageHeader({
  domainLabel,
  title,
  subtitle,
  actions,
}: {
  domainLabel: string;
  title: string;
  subtitle: string;
  actions?: React.ReactNode;
}) {
  return (
    <div className="flex flex-col gap-2 sm:flex-row sm:items-end sm:justify-between pb-3.5 border-b border-slate-200 dark:border-slate-800">
      <div className="space-y-0.5 min-w-0">
        <div className="text-[11px] font-medium text-sky-700 dark:text-sky-400 tracking-tight truncate">
          {domainLabel}
        </div>
        <h1 className="text-lg sm:text-xl font-semibold tracking-tight text-slate-900 dark:text-slate-50 text-balance leading-tight">
          {title}
        </h1>
        <p className="text-xs text-slate-500 dark:text-slate-400 max-w-2xl leading-snug">
          {subtitle}
        </p>
      </div>
      {actions && <div className="flex flex-wrap items-center gap-1.5 shrink-0">{actions}</div>}
    </div>
  );
}

export function KpiCard({
  label,
  value,
  meta,
  tone = 'neutral',
  onClick,
}: {
  label: string;
  value: string;
  meta: string;
  tone?: 'neutral' | 'positive' | 'warning' | 'danger';
  onClick?: () => void;
}) {
  const toneText =
    tone === 'positive'
      ? 'text-emerald-700 dark:text-emerald-400'
      : tone === 'warning'
      ? 'text-amber-700 dark:text-amber-400'
      : tone === 'danger'
      ? 'text-rose-700 dark:text-rose-400'
      : 'text-slate-500 dark:text-slate-400';

  const Tag = onClick ? 'button' : 'div';
  return (
    <Tag
      onClick={onClick}
      className={`text-left w-full rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#111827] px-3.5 py-2.5 transition-colors ${
        onClick ? 'hover:border-sky-500/60 dark:hover:border-sky-400/50 cursor-pointer' : ''
      }`}
    >
      <div className="text-[11px] font-medium text-slate-500 dark:text-slate-400 truncate">{label}</div>
      <div className="mt-1 text-lg font-semibold font-mono tabular-nums text-slate-900 dark:text-slate-50 leading-tight">
        {value}
      </div>
      <div className={`mt-0.5 text-[11px] ${toneText} truncate`}>{meta}</div>
    </Tag>
  );
}

export function Panel({
  title,
  subtitle,
  rightSlot,
  children,
  className = '',
}: {
  title: string;
  subtitle?: string;
  rightSlot?: React.ReactNode;
  children: React.ReactNode;
  className?: string;
}) {
  return (
    <section
      className={`rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#111827] ${className}`}
    >
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-1.5 px-4 py-2.5 border-b border-slate-200 dark:border-slate-800">
        <div className="min-w-0">
          <h2 className="text-xs font-semibold text-slate-900 dark:text-slate-100 truncate">
            {title}
          </h2>
          {subtitle && (
            <p className="text-[11px] text-slate-500 dark:text-slate-400 truncate">{subtitle}</p>
          )}
        </div>
        {rightSlot && <div className="flex items-center gap-2 shrink-0">{rightSlot}</div>}
      </div>
      <div className="p-3.5 sm:p-4">{children}</div>
    </section>
  );
}

export function StatusLabel({
  status,
  tone,
}: {
  status: string;
  tone?: 'success' | 'warning' | 'danger' | 'info' | 'neutral';
}) {
  let resolvedTone = tone;
  if (!resolvedTone) {
    const s = status.toUpperCase();
    if (['APPROVED', 'POSTED', 'COMPLETED', 'ACTIVE', 'HEALTHY', 'COMPLIANT', 'EFFECTIVE', 'PUBLISHED', 'THREE_WAY_MATCHED', 'FAVORABLE', 'LOW', 'GOOD', 'PASSED', 'CONVERTED_TO_DECISION'].some((k) => s.includes(k))) {
      resolvedTone = 'success';
    } else if (['PENDING', 'IN_REVIEW', 'IN_PROGRESS', 'PARTIAL', 'WARNING', 'MITIGATING', 'MEDIUM', 'FAIR', 'PREPARED', 'VALIDATED', 'UNDER_REVIEW'].some((k) => s.includes(k))) {
      resolvedTone = 'warning';
    } else if (['CRITICAL', 'HIGH', 'REJECTED', 'EXCEPTION', 'DEFICIENT', 'UNFAVORABLE', 'PRICE_VARIANCE', 'LOCKED', 'DISPOSED', 'OPEN'].some((k) => s.includes(k))) {
      resolvedTone = s === 'OPEN' ? 'info' : 'danger';
    } else {
      resolvedTone = 'neutral';
    }
  }

  const cls =
    resolvedTone === 'success'
      ? 'bg-emerald-500/10 text-emerald-700 dark:text-emerald-400 border-emerald-500/20'
      : resolvedTone === 'warning'
      ? 'bg-amber-500/10 text-amber-700 dark:text-amber-400 border-amber-500/20'
      : resolvedTone === 'danger'
      ? 'bg-rose-500/10 text-rose-700 dark:text-rose-400 border-rose-500/20'
      : resolvedTone === 'info'
      ? 'bg-sky-500/10 text-sky-700 dark:text-sky-400 border-sky-500/20'
      : 'bg-slate-500/10 text-slate-700 dark:text-slate-300 border-slate-500/20';

  return (
    <span className={`inline-flex items-center px-1.5 py-0.5 text-[10px] font-medium rounded border whitespace-nowrap ${cls}`}>
      {status.replace(/_/g, ' ')}
    </span>
  );
}

export function FeedbackBanner({
  type,
  message,
  onClose,
}: {
  type: 'error' | 'success' | 'info';
  message: string;
  onClose?: () => void;
}) {
  const styles =
    type === 'error'
      ? 'border-rose-500/30 bg-rose-500/10 text-rose-800 dark:text-rose-200'
      : type === 'success'
      ? 'border-emerald-500/30 bg-emerald-500/10 text-emerald-800 dark:text-emerald-200'
      : 'border-sky-500/30 bg-sky-500/10 text-sky-800 dark:text-sky-200';

  const Icon = type === 'error' ? AlertTriangle : type === 'success' ? CheckCircle2 : Info;

  return (
    <div className={`flex items-start justify-between gap-2.5 rounded-lg border px-3.5 py-2 text-xs ${styles}`}>
      <div className="flex items-start gap-2">
        <Icon className="w-3.5 h-3.5 mt-0.5 shrink-0" />
        <span>{message}</span>
      </div>
      {onClose && (
        <button onClick={onClose} className="p-0.5 opacity-70 hover:opacity-100" aria-label="Tutup notifikasi">
          <X className="w-3.5 h-3.5" />
        </button>
      )}
    </div>
  );
}

export function LoadingState({ label = 'Memuat data...' }: { label?: string }) {
  return (
    <div className="flex items-center justify-center gap-2 py-10 text-xs text-slate-500 dark:text-slate-400">
      <RefreshCw className="w-3.5 h-3.5 animate-spin" />
      <span>{label}</span>
    </div>
  );
}

export function EmptyState({
  title,
  description,
  message,
  action,
}: {
  title: string;
  description?: string;
  message?: string;
  action?: React.ReactNode;
}) {
  return (
    <div className="flex flex-col items-center justify-center text-center py-8 px-4 border border-dashed border-slate-300 dark:border-slate-700 rounded-lg">
      <div className="text-xs font-semibold text-slate-900 dark:text-slate-100">{title}</div>
      <p className="mt-1 text-[11px] text-slate-500 dark:text-slate-400 max-w-md">{description || message}</p>
      {action && <div className="mt-3">{action}</div>}
    </div>
  );
}

export function ActionMessage({
  tone,
  message,
  onClose,
}: {
  tone: 'error' | 'success' | 'info' | 'warning';
  message: string;
  onClose?: () => void;
}) {
  const mappedType = tone === 'warning' ? 'info' : tone;
  return <FeedbackBanner type={mappedType} message={message} onClose={onClose} />;
}

export function LoadingBlock({ label = 'Memuat data...' }: { label?: string }) {
  return <LoadingState label={label} />;
}

export interface DataTableColumn<T = any> {
  key: string;
  label: string;
  align?: 'left' | 'right' | 'center';
  render?: (row: T) => React.ReactNode;
}

export function DataTable<T extends Record<string, any> = any>({
  columns,
  rows,
}: {
  columns: DataTableColumn<T>[];
  rows: T[];
}) {
  if (!rows || rows.length === 0) {
    return (
      <div className="text-center py-6 text-xs text-slate-500 dark:text-slate-400">
        Tidak ada baris data untuk ditampilkan.
      </div>
    );
  }
  return (
    <div className="overflow-x-auto">
      <table className="w-full text-xs border-collapse">
        <thead>
          <tr className="border-b border-slate-200 dark:border-slate-800 text-[11px] font-semibold text-slate-500 dark:text-slate-400">
            {columns.map((col) => (
              <th
                key={col.key}
                className={`py-2 px-2.5 whitespace-nowrap ${
                  col.align === 'right' ? 'text-right' : col.align === 'center' ? 'text-center' : 'text-left'
                }`}
              >
                {col.label}
              </th>
            ))}
          </tr>
        </thead>
        <tbody className="divide-y divide-slate-100 dark:divide-slate-800/80">
          {rows.map((row, rIdx) => (
            <tr key={row.id || rIdx} className="hover:bg-slate-50/70 dark:hover:bg-slate-800/30">
              {columns.map((col) => (
                <td
                  key={col.key}
                  className={`py-2 px-2.5 text-slate-700 dark:text-slate-300 ${
                    col.align === 'right' ? 'text-right' : col.align === 'center' ? 'text-center' : 'text-left'
                  }`}
                >
                  {col.render ? col.render(row) : row[col.key] ?? '-'}
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

export function DrillDownDrawer({
  open,
  title,
  subtitle,
  onClose,
  children,
}: {
  open: boolean;
  title: string;
  subtitle?: string;
  onClose: () => void;
  children: React.ReactNode;
}) {
  if (!open) return null;
  return (
    <div className="fixed inset-0 z-50 flex justify-end bg-slate-950/50 backdrop-blur-[1px]">
      <div className="w-full max-w-2xl h-full bg-white dark:bg-[#0F172A] border-l border-slate-200 dark:border-slate-800 flex flex-col shadow-2xl">
        <div className="flex items-start justify-between gap-4 px-6 py-4 border-b border-slate-200 dark:border-slate-800">
          <div className="min-w-0">
            <h3 className="text-base font-semibold text-slate-900 dark:text-slate-50 truncate">{title}</h3>
            {subtitle && <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">{subtitle}</p>}
          </div>
          <button
            onClick={onClose}
            className="p-1.5 rounded-md border border-slate-200 dark:border-slate-700 text-slate-500 hover:text-slate-900 dark:hover:text-slate-100"
            aria-label="Tutup panel detail"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
        <div className="flex-1 overflow-y-auto p-6 space-y-5">{children}</div>
      </div>
    </div>
  );
}

export function SimpleBarChart({
  data,
  height = 180,
}: {
  data: Array<{ label: string; primary: number; secondary?: number; primaryLabel?: string; secondaryLabel?: string }>;
  height?: number;
}) {
  if (!data.length) return null;
  const maxVal = Math.max(
    1,
    ...data.flatMap((d) => [Math.abs(d.primary), Math.abs(d.secondary ?? 0)])
  );

  return (
    <div className="w-full space-y-2">
      <div className="flex items-end gap-3 px-2 pt-4" style={{ height }}>
        {data.map((item, idx) => {
          const h1 = Math.max(4, Math.round((Math.abs(item.primary) / maxVal) * (height - 32)));
          const h2 = item.secondary !== undefined
            ? Math.max(4, Math.round((Math.abs(item.secondary) / maxVal) * (height - 32)))
            : null;
          return (
            <div key={idx} className="flex-1 flex flex-col items-center gap-1.5 min-w-0">
              <div className="w-full flex items-end justify-center gap-1" style={{ height: height - 28 }}>
                <div
                  title={`${item.primaryLabel || 'Utama'}: ${item.primary.toLocaleString('id-ID')}`}
                  className={`w-full max-w-[24px] rounded-t transition-all ${
                    item.primary >= 0 ? 'bg-sky-600 dark:bg-sky-500' : 'bg-rose-600 dark:bg-rose-500'
                  }`}
                  style={{ height: h1 }}
                />
                {h2 !== null && (
                  <div
                    title={`${item.secondaryLabel || 'Pembanding'}: ${(item.secondary ?? 0).toLocaleString('id-ID')}`}
                    className="w-full max-w-[24px] rounded-t bg-slate-300 dark:bg-slate-600 transition-all"
                    style={{ height: h2 }}
                  />
                )}
              </div>
              <div className="text-[11px] text-slate-600 dark:text-slate-400 truncate w-full text-center">
                {item.label}
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
}
