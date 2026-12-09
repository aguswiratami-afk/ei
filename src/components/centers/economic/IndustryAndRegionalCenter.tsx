import React, { useCallback, useEffect, useState } from 'react';
import { Factory, MapPin, PlusCircle, AlertCircle } from 'lucide-react';
import { apiRequest } from '../../../lib/api';
import { CenterId } from '../../../types/eios';
import {
  ActionMessage,
  DataTable,
  EmptyState,
  KpiCard,
  LoadingBlock,
  PageHeader,
  Panel,
  StatusLabel,
} from '../../ui/SharedPrimitives';
import { EnterpriseBarChart, ENTERPRISE_PALETTE } from '../../charts';

interface IndustryProfile {
  code: string;
  name: string;
  sectorGroup: string;
  keyMacroDrivers: string[];
  costStructure: { materialPct: number; laborPct: number; energyPct: number; logisticsPct: number; financingPct: number; overheadPct: number };
  fxSensitivity: string;
  rateSensitivity: string;
  commodityDependency: string[];
  typicalGrossMarginBand: string;
  primaryRisks: string[];
}

interface RegionRow {
  code: string;
  country_iso3: string;
  parent_code: string | null;
  level: string;
  name: string;
  bps_area_code: string;
  economic_profile: string;
  keySectors: string[];
}

export function IndustryAndRegionalCenter({
  role,
  onNavigate,
}: {
  role: string;
  onNavigate: (c: CenterId) => void;
}) {
  const [selectedRegion, setSelectedRegion] = useState('IDN-KS-BJB');
  const [selectedIndustryCode, setSelectedIndustryCode] = useState('IND-COAL');
  const [data, setData] = useState<{
    industries: IndustryProfile[];
    regions: RegionRow[];
    selectedRegion: RegionRow | null;
    regionObservations: any[];
    regionalCoverage: Array<{ region_code: string; obs_count: number; latest_date: string }>;
  } | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await apiRequest<any>(`/economic/industries-and-regional?region=${encodeURIComponent(selectedRegion)}`, { role });
      setData(res);
    } catch (err: any) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  }, [selectedRegion, role]);

  useEffect(() => {
    load();
  }, [load]);

  const activeIndustry = data?.industries.find((i) => i.code === selectedIndustryCode) || data?.industries[0];
  const coverageMap = new Map((data?.regionalCoverage || []).map((c) => [c.region_code, c]));

  const costStructureData = activeIndustry
    ? [
        { label: 'Material', pct: activeIndustry.costStructure.materialPct },
        { label: 'Tenaga Kerja', pct: activeIndustry.costStructure.laborPct },
        { label: 'Energi/BBM', pct: activeIndustry.costStructure.energyPct },
        { label: 'Logistik', pct: activeIndustry.costStructure.logisticsPct },
        { label: 'Pembiayaan', pct: activeIndustry.costStructure.financingPct },
        { label: 'Overhead', pct: activeIndustry.costStructure.overheadPct },
      ]
    : [];

  return (
    <div className="space-y-4">
      <PageHeader
        domainLabel="Economic Intelligence · Sectoral & Sub-National Drilldown"
        title="Industry & Regional Economic Intelligence (Incl. Kalsel & Banjarbaru)"
        subtitle="Struktur biaya 20+ sektor industri utama Indonesia serta kerangka data regional bertingkat: Nasional -> Koridor Kalimantan -> Kalimantan Selatan -> Kota Banjarbaru."
        actions={
          <button
            onClick={() => onNavigate('econ-connectors')}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md bg-sky-600 hover:bg-sky-700 text-white text-xs font-medium cursor-pointer"
          >
            <PlusCircle className="w-3.5 h-3.5" />
            Input Observasi BPS Daerah
          </button>
        }
      />

      {error && <ActionMessage tone="error" message={error} />}
      {loading && !data ? (
        <LoadingBlock label="Memuat profil industri & hirarki wilayah..." />
      ) : (
        <>
          <div className="grid grid-cols-1 xl:grid-cols-2 gap-4">
            {/* Regional Drilldown */}
            <Panel
              title="Hierarki Ekonomi Regional & Kesiapan Data Lokal"
              subtitle="Pemisahan tegas antara profil struktural wilayah dan observasi statistik aktual BPS"
              rightSlot={
                <select
                  value={selectedRegion}
                  onChange={(e) => setSelectedRegion(e.target.value)}
                  className="px-2.5 py-1 rounded-md border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs font-medium"
                >
                  {(data?.regions || []).map((r) => (
                    <option key={r.code} value={r.code}>
                      [{r.level}] {r.name}
                    </option>
                  ))}
                </select>
              }
            >
              <div className="space-y-3">
                {data?.selectedRegion && (
                  <div className="rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-900/60 p-3 space-y-2">
                    <div className="flex items-center justify-between gap-2">
                      <div className="flex items-center gap-1.5 text-xs font-semibold text-slate-900 dark:text-slate-100">
                        <MapPin className="w-3.5 h-3.5 text-sky-600" />
                        {data.selectedRegion.name}
                      </div>
                      <span className="text-[11px] font-mono text-slate-500">Kode BPS: {data.selectedRegion.bps_area_code}</span>
                    </div>
                    <p className="text-[11px] text-slate-600 dark:text-slate-300 leading-relaxed">
                      {data.selectedRegion.economic_profile}
                    </p>
                    <div className="text-[11px] text-slate-500">
                      <span className="font-medium text-slate-700 dark:text-slate-300">Sektor Penopang: </span>
                      {data.selectedRegion.keySectors.join(' · ')}
                    </div>
                  </div>
                )}

                {data && data.regionObservations.length > 0 ? (
                  <DataTable
                    columns={[
                      { key: 'indicator_name', label: 'Indikator Wilayah' },
                      { key: 'period_code', label: 'Periode' },
                      {
                        key: 'value',
                        label: 'Nilai',
                        align: 'right',
                        render: (r) => <span className="font-mono font-semibold">{r.value.toLocaleString('id-ID')} {r.unit}</span>,
                      },
                      { key: 'data_classification', label: 'Status', render: (r) => <StatusLabel status={r.data_classification} /> },
                      { key: 'source_name', label: 'Sumber' },
                    ]}
                    rows={data.regionObservations}
                  />
                ) : (
                  <div className="rounded-lg border border-amber-200 dark:border-amber-900/60 bg-amber-50/50 dark:bg-amber-950/20 p-3.5 text-xs space-y-2">
                    <div className="flex items-center gap-1.5 font-semibold text-amber-800 dark:text-amber-300">
                      <AlertCircle className="w-4 h-4 shrink-0" />
                      Belum Ada Observasi Statistik Aktual Tersimpan untuk {data?.selectedRegion?.name}
                    </div>
                    <p className="text-[11px] text-amber-700 dark:text-amber-200/90 leading-relaxed">
                      EIOS menjaga integritas dengan TIDAK mengarang angka PDRB, inflasi IHK kota, atau UMP untuk wilayah sub-nasional (seperti Kalimantan Selatan / Kota Banjarbaru). Masukkan data rilis resmi BPS Daerah atau konfigurasikan BPS WebAPI Key.
                    </p>
                    <button
                      onClick={() => onNavigate('econ-connectors')}
                      className="px-2.5 py-1 rounded-md bg-amber-600 hover:bg-amber-700 text-white text-[11px] font-medium cursor-pointer"
                    >
                      Input Data Resmi BPS {data?.selectedRegion?.bps_area_code}
                    </button>
                  </div>
                )}
              </div>
            </Panel>

            {/* Industry Structural Analyzer */}
            <Panel
              title="Struktur Biaya & Sensitivitas Industri (20 Sektor)"
              subtitle="Peta transmisi bahan baku, energi, logistik, upah, dan eksposur suku bunga/valas"
              rightSlot={
                <select
                  value={selectedIndustryCode}
                  onChange={(e) => setSelectedIndustryCode(e.target.value)}
                  className="px-2.5 py-1 rounded-md border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs font-medium max-w-[230px]"
                >
                  {(data?.industries || []).map((ind) => (
                    <option key={ind.code} value={ind.code}>
                      {ind.name}
                    </option>
                  ))}
                </select>
              }
            >
              {activeIndustry ? (
                <div className="space-y-3">
                  <div className="grid grid-cols-3 gap-2.5">
                    <KpiCard label="Margin Kotor Lazim" value={activeIndustry.typicalGrossMarginBand} meta={activeIndustry.sectorGroup} />
                    <KpiCard label="Sensitivitas Kurs" value={activeIndustry.fxSensitivity} meta="Paparan USD/IDR" tone={activeIndustry.fxSensitivity === 'HIGH' ? 'warning' : 'neutral'} />
                    <KpiCard label="Sensitivitas Bunga" value={activeIndustry.rateSensitivity} meta="BI Rate & Leverage" tone={activeIndustry.rateSensitivity === 'HIGH' ? 'warning' : 'neutral'} />
                  </div>
                  <EnterpriseBarChart
                    data={costStructureData}
                    series={[{ key: 'pct', label: 'Porsi Biaya (%)', color: ENTERPRISE_PALETTE.primary }]}
                    height={190}
                    valueFormatter={(v) => `${v}%`}
                  />
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 text-[11px]">
                    <div className="rounded-md border border-slate-200 dark:border-slate-800 p-2.5">
                      <div className="font-semibold text-slate-800 dark:text-slate-200 mb-1">Penggerak Makro Utama</div>
                      <ul className="list-disc list-inside text-slate-600 dark:text-slate-400 space-y-0.5">
                        {activeIndustry.keyMacroDrivers.map((d) => <li key={d}>{d}</li>)}
                      </ul>
                    </div>
                    <div className="rounded-md border border-slate-200 dark:border-slate-800 p-2.5">
                      <div className="font-semibold text-slate-800 dark:text-slate-200 mb-1">Risiko Struktural Industri</div>
                      <ul className="list-disc list-inside text-slate-600 dark:text-slate-400 space-y-0.5">
                        {activeIndustry.primaryRisks.map((d) => <li key={d}>{d}</li>)}
                      </ul>
                    </div>
                  </div>
                </div>
              ) : (
                <EmptyState title="Pilih Industri" message="Belum ada profil industri termuat." />
              )}
            </Panel>
          </div>

          <Panel title="Direktori Cakupan Wilayah & Sektor Indonesia" subtitle="Status observasi per wilayah administratif">
            <DataTable
              columns={[
                { key: 'code', label: 'Kode Wilayah' },
                { key: 'level', label: 'Tingkat' },
                { key: 'name', label: 'Nama Wilayah', render: (r) => (
                  <button onClick={() => setSelectedRegion(r.code)} className="text-sky-600 dark:text-sky-400 hover:underline font-medium text-left cursor-pointer">
                    {r.name}
                  </button>
                ) },
                { key: 'bps_area_code', label: 'Kode BPS' },
                {
                  key: 'obs',
                  label: 'Observasi Aktual',
                  align: 'right',
                  render: (r) => {
                    const cov = coverageMap.get(r.code);
                    return <span className="font-mono">{cov ? `${cov.obs_count} titik (${cov.latest_date.slice(0, 4)})` : '0 (Belum Diinput)'}</span>;
                  },
                },
              ]}
              rows={data?.regions || []}
            />
          </Panel>
        </>
      )}
    </div>
  );
}
