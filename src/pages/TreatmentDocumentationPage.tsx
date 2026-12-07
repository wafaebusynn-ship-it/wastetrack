import React, { useMemo, useState } from 'react';
import {
  AlertTriangle,
  ChevronDown,
  ChevronRight,
  Download,
  FileText,
  FolderOpen,
  Plus,
  RefreshCw,
  Search,
  ShieldCheck,
  Trash2,
  X,
} from 'lucide-react';
import { useAuth } from '../context/AuthContext.tsx';
import { CircularProgressRing, DonutChart } from '../components/Charts.tsx';
import { DocumentManagerModal } from '../components/DocumentManagerModal.tsx';
import { exportRecordsToExcel } from '../utils/exportExcel.ts';
import { TreatmentRecord, WorkspaceData } from '../types/wastetrack.ts';

interface TreatmentDocumentationPageProps {
  data: WorkspaceData;
  selectedSiteId: number | 'all';
  onRefresh: () => void;
}

const TREATMENT_TYPES: TreatmentRecord['treatmentType'][] = [
  'Recycling',
  'Reuse',
  'Regeneration',
  'Energy Recovery',
  'Incineration',
  'Controlled Landfill',
  'Other',
];

const TREATMENT_COLORS: Record<string, string> = {
  Recycling: '#16A34A',
  Reuse: '#0D9488',
  Regeneration: '#176B50',
  'Energy Recovery': '#3B82F6',
  Incineration: '#F59E0B',
  'Controlled Landfill': '#E65B50',
  Other: '#64748B',
};

const MANDATORY_DOCS_HAZ = [
  'BSD / Trackdéchets',
  'Weighing ticket',
  'Waste reception confirmation',
  'Final treatment/recovery certificate',
];
const MANDATORY_DOCS_NONHAZ = [
  'Weighing ticket',
  'Waste reception confirmation',
  'Final treatment/recovery certificate',
];

export const TreatmentDocumentationPage: React.FC<TreatmentDocumentationPageProps> = ({
  data,
  selectedSiteId,
  onRefresh,
}) => {
  const { apiFetch } = useAuth();
  const [siteFilter, setSiteFilter] = useState<string>(
    selectedSiteId === 'all' ? 'all' : String(selectedSiteId)
  );
  const [yearFilter, setYearFilter] = useState('2026');
  const [monthFilter, setMonthFilter] = useState('all');
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState('all');

  const [expandedId, setExpandedId] = useState<number | null>(null);
  const [docModalTreatment, setDocModalTreatment] = useState<TreatmentRecord | null>(null);
  const [addModalOpen, setAddModalOpen] = useState(false);
  const [showComparison, setShowComparison] = useState(true);
  const [notice, setNotice] = useState<string | null>(null);

  // Add treatment state
  const [wasteRecordId, setWasteRecordId] = useState('');
  const [treatmentType, setTreatmentType] = useState<TreatmentRecord['treatmentType']>('Recycling');
  const [providerId, setProviderId] = useState('');
  const [quantityTonnes, setQuantityTonnes] = useState('');
  const [treatmentDate, setTreatmentDate] = useState('2026-12-07');
  const [treatmentCost, setTreatmentCost] = useState('0');
  const [transportCost, setTransportCost] = useState('0');
  const [salesRevenue, setSalesRevenue] = useState('0');
  const [bsdReference, setBsdReference] = useState('');

  const wasteMap = useMemo(
    () => new Map(data.wasteRecords.map((w) => [w.id, w])),
    [data.wasteRecords]
  );
  const providerMap = useMemo(
    () => new Map(data.providers.map((p) => [p.id, p.name])),
    [data.providers]
  );
  const siteMap = useMemo(
    () => new Map(data.sites.map((s) => [s.id, s.name])),
    [data.sites]
  );

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return data.treatments.filter((t) => {
      const effSite = siteFilter !== 'all' ? Number(siteFilter) : selectedSiteId;
      if (effSite !== 'all' && t.siteId !== effSite) return false;
      if (!t.treatmentDate.startsWith(yearFilter)) return false;
      if (monthFilter !== 'all' && t.treatmentDate.slice(5, 7) !== monthFilter) return false;
      if (statusFilter !== 'all' && t.documentationStatus !== statusFilter) return false;
      if (q) {
        const w = wasteMap.get(t.wasteRecordId);
        const hay = [
          t.collectionRef,
          t.bsdReference || '',
          t.treatmentType,
          w?.reference || '',
          w?.designation || '',
          providerMap.get(t.providerId || -1) || '',
        ]
          .join(' ')
          .toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [
    data.treatments,
    siteFilter,
    selectedSiteId,
    yearFilter,
    monthFilter,
    statusFilter,
    search,
    wasteMap,
    providerMap,
  ]);

  // 4 Financial KPIs: Net cost = Treatment costs + Transport costs - Sales revenue
  const totalTreatmentCost = filtered.reduce((s, t) => s + t.treatmentCost, 0);
  const totalTransportCost = filtered.reduce((s, t) => s + t.transportCost, 0);
  const totalRevenue = filtered.reduce((s, t) => s + t.salesRevenue, 0);
  const netCost = totalTreatmentCost + totalTransportCost - totalRevenue;

  const totalTonnes = filtered.reduce((s, t) => s + t.quantityTonnes, 0);
  const recoveredTonnes = filtered
    .filter((t) => ['Recycling', 'Reuse', 'Regeneration'].includes(t.treatmentType))
    .reduce((s, t) => s + t.quantityTonnes, 0);
  const recoveryPct = totalTonnes > 0 ? (recoveredTonnes / totalTonnes) * 100 : 0;

  const donutSlices = TREATMENT_TYPES.map((type) => ({
    label: type,
    value: filtered
      .filter((t) => t.treatmentType === type)
      .reduce((s, t) => s + t.quantityTonnes, 0),
    color: TREATMENT_COLORS[type],
  })).filter((s) => s.value > 0);

  const missingMandatoryCount = filtered.filter((t) =>
    ['Missing documents', 'BSD pending', 'Awaiting confirmation', 'Partially complete'].includes(
      t.documentationStatus
    )
  ).length;

  // Comparison aggregation by Provider + Treatment Type
  const comparisonRows = useMemo(() => {
    const groups = new Map<
      string,
      {
        providerName: string;
        treatmentType: string;
        tonnes: number;
        treatmentCost: number;
        transportCost: number;
        revenue: number;
        netCost: number;
        avgRecovery: number;
        count: number;
      }
    >();

    for (const t of filtered) {
      const pName = providerMap.get(t.providerId || -1) || 'Unassigned';
      const key = `${pName}::${t.treatmentType}`;
      const cur = groups.get(key) || {
        providerName: pName,
        treatmentType: t.treatmentType,
        tonnes: 0,
        treatmentCost: 0,
        transportCost: 0,
        revenue: 0,
        netCost: 0,
        avgRecovery: 0,
        count: 0,
      };
      cur.tonnes += t.quantityTonnes;
      cur.treatmentCost += t.treatmentCost;
      cur.transportCost += t.transportCost;
      cur.revenue += t.salesRevenue;
      cur.netCost += t.treatmentCost + t.transportCost - t.salesRevenue;
      cur.avgRecovery += t.recoveryRatePct;
      cur.count += 1;
      groups.set(key, cur);
    }

    return Array.from(groups.values()).map((g) => ({
      ...g,
      avgRecovery: g.count > 0 ? g.avgRecovery / g.count : 0,
    }));
  }, [filtered, providerMap]);

  const handleValidateStatus = async (t: TreatmentRecord) => {
    setNotice(null);
    const res = await apiFetch(`/api/treatments/${t.id}`, {
      method: 'PATCH',
      body: JSON.stringify({ documentationStatus: 'Validated' }),
    });
    const payload = await res.json();
    if (!res.ok) {
      setNotice(payload.error || 'Cannot validate treatment.');
      return;
    }
    onRefresh();
  };

  const handleSyncBsd = async (t: TreatmentRecord) => {
    if (!t.bsdReference) {
      setNotice(`No BSD reference set on ${t.collectionRef}.`);
      return;
    }
    const res = await apiFetch('/api/trackdechets/sync', {
      method: 'POST',
      body: JSON.stringify({ bsdReference: t.bsdReference, wasteRecordId: t.wasteRecordId }),
    });
    const payload = await res.json();
    setNotice(payload.message);
    if (payload.synced) onRefresh();
  };

  const handleDeleteTreatment = async (id: number) => {
    const res = await apiFetch(`/api/treatments/${id}`, { method: 'DELETE' });
    if (res.ok) onRefresh();
  };

  const handleCreateTreatment = async (e: React.FormEvent) => {
    e.preventDefault();
    const w = wasteMap.get(Number(wasteRecordId));
    if (!w) return;
    const res = await apiFetch('/api/treatments', {
      method: 'POST',
      body: JSON.stringify({
        mode: data.mode,
        wasteRecordId: w.id,
        siteId: w.siteId,
        providerId: providerId ? Number(providerId) : w.providerId,
        bsdReference: bsdReference || w.bsdReference,
        treatmentType,
        quantityTonnes: Number(quantityTonnes),
        treatmentDate,
        treatmentCost: Number(treatmentCost || 0),
        transportCost: Number(transportCost || 0),
        salesRevenue: Number(salesRevenue || 0),
      }),
    });
    if (res.ok) {
      setAddModalOpen(false);
      onRefresh();
    }
  };

  const handleExport = () => {
    exportRecordsToExcel(
      filtered.map((t) => {
        const w = wasteMap.get(t.wasteRecordId);
        return {
          'Collection Ref': t.collectionRef,
          'Waste Ref': w?.reference || '',
          Designation: w?.designation || '',
          'BSD Reference': t.bsdReference || '',
          'Treatment Type': t.treatmentType,
          'Quantity (t)': t.quantityTonnes,
          Provider: providerMap.get(t.providerId || -1) || '',
          Date: t.treatmentDate,
          'Treatment Cost (€)': t.treatmentCost,
          'Transport Cost (€)': t.transportCost,
          'Sales Revenue (€)': t.salesRevenue,
          'Net Cost (€)': t.netCost,
          'Documentation Status': t.documentationStatus,
        };
      }),
      `WasteTrack_Treatments_${yearFilter}.xlsx`,
      'Treatments'
    );
  };

  return (
    <div className="space-y-6">
      {/* Header & Filters */}
      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-semibold text-[#153D35] tracking-tight">
            Treatment & Compliance Documentation
          </h1>
          <p className="text-sm text-[#5C706A]">
            Financial net-cost ledger, mandatory BSD/certificate verification, and environmental recovery outcomes
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <select
            value={siteFilter}
            onChange={(e) => setSiteFilter(e.target.value)}
            className="rounded-lg border border-[#D4DFDA] bg-white px-3 py-2 text-xs font-medium text-[#153D35]"
          >
            <option value="all">All Sites</option>
            {data.sites.map((s) => (
              <option key={s.id} value={String(s.id)}>
                {s.name}
              </option>
            ))}
          </select>
          <select
            value={monthFilter}
            onChange={(e) => setMonthFilter(e.target.value)}
            className="rounded-lg border border-[#D4DFDA] bg-white px-3 py-2 text-xs font-medium text-[#153D35]"
          >
            <option value="all">Full Year</option>
            {['01','02','03','04','05','06','07','08','09','10','11','12'].map((m) => (
              <option key={m} value={m}>
                Month {m}
              </option>
            ))}
          </select>
          <select
            value={yearFilter}
            onChange={(e) => setYearFilter(e.target.value)}
            className="rounded-lg border border-[#D4DFDA] bg-white px-3 py-2 text-xs font-mono font-medium text-[#153D35]"
          >
            <option value="2026">2026</option>
            <option value="2025">2025</option>
          </select>
          <button
            type="button"
            onClick={handleExport}
            className="inline-flex items-center gap-1.5 rounded-lg border border-[#D4DFDA] bg-white px-3 py-2 text-xs font-medium text-[#153D35] hover:bg-[#F7F9F8]"
          >
            <Download className="h-3.5 w-3.5" />
            Export Excel
          </button>
          <button
            type="button"
            onClick={() => {
              const firstW = data.wasteRecords[0];
              setWasteRecordId(firstW ? String(firstW.id) : '');
              setQuantityTonnes(firstW ? String(firstW.quantityTonnes) : '1');
              setProviderId(data.providers[0] ? String(data.providers[0].id) : '');
              setAddModalOpen(true);
            }}
            className="inline-flex items-center gap-1.5 rounded-lg bg-[#176B50] px-4 py-2 text-xs font-medium text-white hover:bg-[#153D35]"
          >
            <Plus className="h-3.5 w-3.5" />
            Add Treatment
          </button>
        </div>
      </div>

      {notice && (
        <div className="flex items-center justify-between rounded-lg border border-[#F59E0B]/40 bg-[#F59E0B]/10 px-4 py-2.5 text-xs text-[#92400E]">
          <span>{notice}</span>
          <button type="button" onClick={() => setNotice(null)} className="underline font-medium">
            Dismiss
          </button>
        </div>
      )}

      {/* 4 Financial KPIs */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="rounded-xl border border-[#E2E8E5] bg-white p-4">
          <div className="text-xs font-medium text-[#5C706A]">Treatment Expenses</div>
          <div className="mt-2 text-2xl font-semibold font-mono tabular-nums text-[#F59E0B]">
            €{Math.round(totalTreatmentCost).toLocaleString()}
          </div>
          <div className="mt-1 text-xs text-[#5C706A]">Gate & processing fees</div>
        </div>
        <div className="rounded-xl border border-[#E2E8E5] bg-white p-4">
          <div className="text-xs font-medium text-[#5C706A]">Transport Costs</div>
          <div className="mt-2 text-2xl font-semibold font-mono tabular-nums text-[#153D35]">
            €{Math.round(totalTransportCost).toLocaleString()}
          </div>
          <div className="mt-1 text-xs text-[#5C706A]">ADR & bulk haulage</div>
        </div>
        <div className="rounded-xl border border-[#E2E8E5] bg-white p-4">
          <div className="text-xs font-medium text-[#5C706A]">Waste Sales Revenue</div>
          <div className="mt-2 text-2xl font-semibold font-mono tabular-nums text-[#0D9488]">
            €{Math.round(totalRevenue).toLocaleString()}
          </div>
          <div className="mt-1 text-xs text-[#5C706A]">Secondary raw material rebates</div>
        </div>
        <div className="rounded-xl border border-[#E2E8E5] bg-white p-4">
          <div className="text-xs font-medium text-[#5C706A]">Net Management Cost</div>
          <div className="mt-2 text-2xl font-semibold font-mono tabular-nums text-[#153D35]">
            €{Math.round(netCost).toLocaleString()}
          </div>
          <div className="mt-1 text-xs text-[#5C706A]">
            Treatment + Transport − Sales Revenue
          </div>
        </div>
      </div>

      {/* Charts + Missing Docs Alert */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
        <div className="lg:col-span-7 rounded-xl border border-[#E2E8E5] bg-white p-5">
          <h2 className="text-base font-semibold text-[#153D35] mb-1">
            Treatment Distribution ({yearFilter})
          </h2>
          <p className="text-xs text-[#5C706A] mb-4">
            Breakdown across Recycling, Reuse, Regeneration, Energy Recovery, Incineration & Landfill
          </p>
          <DonutChart
            slices={donutSlices}
            centerLabel="Processed"
            centerValue={`${totalTonnes.toFixed(1)}t`}
          />
        </div>

        <div className="lg:col-span-5 rounded-xl border border-[#E2E8E5] bg-white p-5 flex flex-col justify-between">
          <div>
            <h2 className="text-base font-semibold text-[#153D35]">
              Recycling & Material Recovery Rate
            </h2>
            <p className="text-xs text-[#5C706A] mb-3">
              Share diverted from incineration and landfill
            </p>
          </div>
          <CircularProgressRing
            percentage={recoveryPct}
            label="Recovery Rate"
            sublabel={`${recoveredTonnes.toFixed(1)} t recovered out of ${totalTonnes.toFixed(1)} t`}
          />
          {missingMandatoryCount > 0 && (
            <div className="mt-4 rounded-lg border border-[#E65B50]/25 bg-[#E65B50]/5 px-3 py-2 text-xs text-[#B91C1C] flex items-center gap-2">
              <AlertTriangle className="h-4 w-4 shrink-0 text-[#E65B50]" />
              <span>
                {missingMandatoryCount} treatment record(s) have outstanding mandatory compliance documents.
              </span>
            </div>
          )}
        </div>
      </div>

      {/* Expandable Treatment & Documentation Register */}
      <div className="rounded-xl border border-[#E2E8E5] bg-white overflow-hidden">
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[#E2E8E5] p-4">
          <h2 className="text-base font-semibold text-[#153D35]">
            Treatment Register & Document Folders ({filtered.length})
          </h2>
          <div className="flex flex-wrap items-center gap-2">
            <div className="relative">
              <Search className="h-3.5 w-3.5 text-[#5C706A] absolute left-2.5 top-2" />
              <input
                type="text"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Search collection, BSD, waste..."
                className="rounded-lg border border-[#D4DFDA] pl-8 pr-3 py-1.5 text-xs focus:border-[#176B50] focus:outline-none"
              />
            </div>
            <select
              value={statusFilter}
              onChange={(e) => setStatusFilter(e.target.value)}
              className="rounded-lg border border-[#D4DFDA] px-3 py-1.5 text-xs bg-white"
            >
              <option value="all">All Doc Statuses</option>
              <option value="Complete">Complete</option>
              <option value="Validated">Validated</option>
              <option value="Partially complete">Partially complete</option>
              <option value="Awaiting confirmation">Awaiting confirmation</option>
              <option value="BSD pending">BSD pending</option>
              <option value="Missing documents">Missing documents</option>
            </select>
          </div>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead className="bg-[#F7F9F8] text-[#5C706A] border-b border-[#E2E8E5]">
              <tr>
                <th className="py-3 px-3 font-medium w-8"></th>
                <th className="py-3 px-3 font-medium">Collection / Waste</th>
                <th className="py-3 px-3 font-medium">BSD Ref</th>
                <th className="py-3 px-3 font-medium">Treatment Type</th>
                <th className="py-3 px-3 font-medium text-right">Qty (t)</th>
                <th className="py-3 px-3 font-medium">Provider & Date</th>
                <th className="py-3 px-3 font-medium text-right">Net Cost (€)</th>
                <th className="py-3 px-3 font-medium">Documentation Status</th>
                <th className="py-3 px-3 font-medium text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#E2E8E5]">
              {filtered.map((t) => {
                const waste = wasteMap.get(t.wasteRecordId);
                const trDocs = data.documents.filter(
                  (d) => d.entityType === 'treatment' && d.entityId === t.id
                );
                const mandatoryReq =
                  waste?.classification === 'Hazardous'
                    ? MANDATORY_DOCS_HAZ
                    : MANDATORY_DOCS_NONHAZ;
                const presentTypes = new Set(trDocs.map((d) => d.documentType));
                const mandatoryDone = mandatoryReq.filter((m) => presentTypes.has(m)).length;
                const isExpanded = expandedId === t.id;

                return (
                  <React.Fragment key={t.id}>
                    <tr className="hover:bg-[#F7F9F8]">
                      <td className="py-3 px-3">
                        <button
                          type="button"
                          onClick={() => setExpandedId(isExpanded ? null : t.id)}
                          className="p-1 rounded hover:bg-[#E7EFEA] text-[#5C706A]"
                        >
                          {isExpanded ? (
                            <ChevronDown className="h-3.5 w-3.5" />
                          ) : (
                            <ChevronRight className="h-3.5 w-3.5" />
                          )}
                        </button>
                      </td>
                      <td className="py-3 px-3">
                        <div className="font-mono font-medium text-[#153D35]">
                          {t.collectionRef} · {waste?.reference}
                        </div>
                        <div className="text-[11px] text-[#5C706A] max-w-[200px] truncate">
                          {waste?.designation}
                        </div>
                      </td>
                      <td className="py-3 px-3 font-mono whitespace-nowrap">
                        {t.bsdReference ? (
                          <div className="inline-flex items-center gap-1">
                            <span>{t.bsdReference}</span>
                            <button
                              type="button"
                              onClick={() => handleSyncBsd(t)}
                              title="Sync BSD with Trackdéchets"
                              className="p-0.5 text-[#3B82F6] hover:bg-[#E7EFEA] rounded"
                            >
                              <RefreshCw className="h-3 w-3" />
                            </button>
                          </div>
                        ) : (
                          <span className="text-[#5C706A]">—</span>
                        )}
                      </td>
                      <td className="py-3 px-3 whitespace-nowrap font-medium text-[#153D35]">
                        {t.treatmentType}
                      </td>
                      <td className="py-3 px-3 font-mono tabular-nums text-right">
                        {t.quantityTonnes.toFixed(1)} t
                      </td>
                      <td className="py-3 px-3">
                        <div className="text-[#153D35]">
                          {providerMap.get(t.providerId || -1) || 'Unassigned'}
                        </div>
                        <div className="font-mono text-[11px] text-[#5C706A]">
                          {t.treatmentDate} · {siteMap.get(t.siteId)}
                        </div>
                      </td>
                      <td className="py-3 px-3 font-mono tabular-nums text-right font-semibold text-[#153D35]">
                        €{Math.round(t.netCost).toLocaleString()}
                      </td>
                      <td className="py-3 px-3 whitespace-nowrap">
                        <div className="flex flex-col gap-0.5">
                          <span
                            className={`inline-block w-fit px-2 py-0.5 rounded text-[11px] font-medium ${
                              t.documentationStatus === 'Complete' ||
                              t.documentationStatus === 'Validated'
                                ? 'bg-[#16A34A]/12 text-[#16A34A]'
                                : t.documentationStatus === 'Missing documents' ||
                                    t.documentationStatus === 'BSD pending'
                                  ? 'bg-[#E65B50]/12 text-[#E65B50]'
                                  : 'bg-[#F59E0B]/12 text-[#B45309]'
                            }`}
                          >
                            {t.documentationStatus}
                          </span>
                          <span className="text-[10px] font-mono text-[#5C706A]">
                            Mandatory: {mandatoryDone}/{mandatoryReq.length} · Total: {trDocs.length}
                          </span>
                        </div>
                      </td>
                      <td className="py-3 px-3 text-right whitespace-nowrap">
                        <div className="inline-flex items-center gap-1">
                          <button
                            type="button"
                            onClick={() => setDocModalTreatment(t)}
                            title="Open Document Folder"
                            className="inline-flex items-center gap-1 px-2 py-1 rounded border border-[#D4DFDA] hover:bg-[#E7EFEA] text-[#176B50] font-medium"
                          >
                            <FolderOpen className="h-3.5 w-3.5" />
                            Docs
                          </button>
                          {t.documentationStatus === 'Complete' && (
                            <button
                              type="button"
                              onClick={() => handleValidateStatus(t)}
                              title="Mark Validated"
                              className="p-1.5 rounded hover:bg-[#16A34A]/10 text-[#16A34A]"
                            >
                              <ShieldCheck className="h-3.5 w-3.5" />
                            </button>
                          )}
                          <button
                            type="button"
                            onClick={() => handleDeleteTreatment(t.id)}
                            title="Delete"
                            className="p-1.5 rounded hover:bg-[#E65B50]/10 text-[#E65B50]"
                          >
                            <Trash2 className="h-3.5 w-3.5" />
                          </button>
                        </div>
                      </td>
                    </tr>

                    {isExpanded && (
                      <tr className="bg-[#F7F9F8]">
                        <td colSpan={9} className="p-4">
                          <div className="grid grid-cols-1 md:grid-cols-3 gap-4 text-xs">
                            <div className="rounded-lg border border-[#E2E8E5] bg-white p-3 space-y-1.5">
                              <div className="font-semibold text-[#153D35]">Financial Breakdown</div>
                              <div className="flex justify-between">
                                <span className="text-[#5C706A]">Treatment Cost:</span>
                                <span className="font-mono">€{t.treatmentCost.toLocaleString()}</span>
                              </div>
                              <div className="flex justify-between">
                                <span className="text-[#5C706A]">Transport Cost:</span>
                                <span className="font-mono">€{t.transportCost.toLocaleString()}</span>
                              </div>
                              <div className="flex justify-between">
                                <span className="text-[#5C706A]">Sales Revenue:</span>
                                <span className="font-mono text-[#0D9488]">
                                  −€{t.salesRevenue.toLocaleString()}
                                </span>
                              </div>
                              <div className="flex justify-between border-t border-[#E2E8E5] pt-1 font-semibold">
                                <span>Net Cost:</span>
                                <span className="font-mono">€{t.netCost.toLocaleString()}</span>
                              </div>
                            </div>

                            <div className="md:col-span-2 rounded-lg border border-[#E2E8E5] bg-white p-3 space-y-2">
                              <div className="flex items-center justify-between">
                                <span className="font-semibold text-[#153D35]">
                                  Mandatory Compliance Folder ({mandatoryDone}/{mandatoryReq.length})
                                </span>
                                <button
                                  type="button"
                                  onClick={() => setDocModalTreatment(t)}
                                  className="text-[#176B50] font-medium hover:underline"
                                >
                                  Upload / Manage Files
                                </button>
                              </div>
                              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                                {mandatoryReq.map((mType) => {
                                  const match = trDocs.find((d) => d.documentType === mType);
                                  return (
                                    <div
                                      key={mType}
                                      className="flex items-center justify-between rounded border border-[#E2E8E5] px-2.5 py-1.5"
                                    >
                                      <span className="truncate">{mType}</span>
                                      {match ? (
                                        <span className="text-[#16A34A] font-mono text-[11px]">
                                          v{match.version} · {match.documentRef}
                                        </span>
                                      ) : (
                                        <span className="text-[#E65B50] font-medium text-[11px]">
                                          Missing
                                        </span>
                                      )}
                                    </div>
                                  );
                                })}
                              </div>
                            </div>
                          </div>
                        </td>
                      </tr>
                    )}
                  </React.Fragment>
                );
              })}
            </tbody>
          </table>
        </div>
      </div>

      {/* Collection History */}
      <div className="rounded-xl border border-[#E2E8E5] bg-white overflow-hidden">
        <div className="border-b border-[#E2E8E5] p-4">
          <h2 className="text-base font-semibold text-[#153D35]">
            Collection History ({data.collections.length})
          </h2>
          <p className="text-xs text-[#5C706A]">
            Chronological pickup & transport log linked to BSD manifests and documentation status
          </p>
        </div>
        <div className="overflow-x-auto max-h-72">
          <table className="w-full text-left text-xs">
            <thead className="sticky top-0 bg-[#F7F9F8] text-[#5C706A] border-b border-[#E2E8E5]">
              <tr>
                <th className="py-2.5 px-3 font-medium">Collection Ref</th>
                <th className="py-2.5 px-3 font-medium">Date</th>
                <th className="py-2.5 px-3 font-medium">Provider</th>
                <th className="py-2.5 px-3 font-medium">Waste Stream</th>
                <th className="py-2.5 px-3 font-medium text-right">Qty (t)</th>
                <th className="py-2.5 px-3 font-medium">BSD</th>
                <th className="py-2.5 px-3 font-medium">Destination</th>
                <th className="py-2.5 px-3 font-medium">Status</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#E2E8E5]">
              {data.collections.slice(0, 15).map((c) => {
                const w = wasteMap.get(c.wasteRecordId);
                return (
                  <tr key={c.id} className="hover:bg-[#F7F9F8]">
                    <td className="py-2.5 px-3 font-mono font-medium text-[#153D35]">
                      {c.collectionRef}
                    </td>
                    <td className="py-2.5 px-3 font-mono text-[#5C706A]">{c.collectionDate}</td>
                    <td className="py-2.5 px-3">
                      {providerMap.get(c.providerId || -1) || 'Unassigned'}
                    </td>
                    <td className="py-2.5 px-3 max-w-[190px] truncate">
                      {w?.reference} · {w?.designation}
                    </td>
                    <td className="py-2.5 px-3 font-mono text-right">{c.quantityTonnes.toFixed(1)}</td>
                    <td className="py-2.5 px-3 font-mono">{c.bsdReference || '—'}</td>
                    <td className="py-2.5 px-3 max-w-[180px] truncate">{c.destination}</td>
                    <td className="py-2.5 px-3">
                      <span
                        className={`inline-block px-2 py-0.5 rounded text-[11px] font-medium ${
                          c.status === 'Completed'
                            ? 'bg-[#16A34A]/12 text-[#16A34A]'
                            : c.status === 'Missed'
                              ? 'bg-[#E65B50]/12 text-[#E65B50]'
                              : 'bg-[#3B82F6]/12 text-[#2563EB]'
                        }`}
                      >
                        {c.status}
                      </span>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </div>

      {/* Expandable Treatment & Provider Environmental vs Financial Comparison */}
      <div className="rounded-xl border border-[#E2E8E5] bg-white overflow-hidden">
        <button
          type="button"
          onClick={() => setShowComparison(!showComparison)}
          className="w-full flex items-center justify-between border-b border-[#E2E8E5] p-4 text-left hover:bg-[#F7F9F8]"
        >
          <div>
            <h2 className="text-base font-semibold text-[#153D35]">
              Provider & Treatment Comparison (Financial vs Environmental Recovery)
            </h2>
            <p className="text-xs text-[#5C706A]">
              Compares net cost alongside actual material recovery rate — higher recovery pathways are highlighted independently of lowest gate price
            </p>
          </div>
          {showComparison ? (
            <ChevronDown className="h-4 w-4 text-[#5C706A]" />
          ) : (
            <ChevronRight className="h-4 w-4 text-[#5C706A]" />
          )}
        </button>

        {showComparison && (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="bg-[#F7F9F8] text-[#5C706A] border-b border-[#E2E8E5]">
                <tr>
                  <th className="py-2.5 px-3 font-medium">Provider</th>
                  <th className="py-2.5 px-3 font-medium">Treatment Type</th>
                  <th className="py-2.5 px-3 font-medium text-right">Volume (t)</th>
                  <th className="py-2.5 px-3 font-medium text-right">Treatment (€)</th>
                  <th className="py-2.5 px-3 font-medium text-right">Transport (€)</th>
                  <th className="py-2.5 px-3 font-medium text-right">Revenue (€)</th>
                  <th className="py-2.5 px-3 font-medium text-right">Net Cost (€/t)</th>
                  <th className="py-2.5 px-3 font-medium text-right">Recovery Outcome</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#E2E8E5]">
                {comparisonRows.map((row) => (
                  <tr key={`${row.providerName}-${row.treatmentType}`} className="hover:bg-[#F7F9F8]">
                    <td className="py-2.5 px-3 font-medium text-[#153D35]">{row.providerName}</td>
                    <td className="py-2.5 px-3">{row.treatmentType}</td>
                    <td className="py-2.5 px-3 font-mono text-right">{row.tonnes.toFixed(1)}</td>
                    <td className="py-2.5 px-3 font-mono text-right">
                      €{Math.round(row.treatmentCost).toLocaleString()}
                    </td>
                    <td className="py-2.5 px-3 font-mono text-right">
                      €{Math.round(row.transportCost).toLocaleString()}
                    </td>
                    <td className="py-2.5 px-3 font-mono text-right text-[#0D9488]">
                      €{Math.round(row.revenue).toLocaleString()}
                    </td>
                    <td className="py-2.5 px-3 font-mono text-right font-semibold text-[#153D35]">
                      €{row.tonnes > 0 ? Math.round(row.netCost / row.tonnes) : 0}/t
                    </td>
                    <td className="py-2.5 px-3 text-right">
                      <span
                        className={`inline-block px-2 py-0.5 rounded font-mono text-[11px] font-medium ${
                          row.avgRecovery >= 80
                            ? 'bg-[#16A34A]/12 text-[#16A34A]'
                            : row.avgRecovery >= 40
                              ? 'bg-[#3B82F6]/12 text-[#2563EB]'
                              : 'bg-[#E65B50]/12 text-[#E65B50]'
                        }`}
                      >
                        {row.avgRecovery.toFixed(0)}% Recovery
                      </span>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {docModalTreatment && (
        <DocumentManagerModal
          open={true}
          onClose={() => setDocModalTreatment(null)}
          onUpdated={onRefresh}
          mode={data.mode}
          entityType="treatment"
          entityId={docModalTreatment.id}
          title={`Treatment Folder · ${docModalTreatment.collectionRef}`}
          subtitle={`${wasteMap.get(docModalTreatment.wasteRecordId)?.reference || ''} — ${docModalTreatment.treatmentType}`}
          classification={wasteMap.get(docModalTreatment.wasteRecordId)?.classification}
          documents={data.documents}
        />
      )}

      {addModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4">
          <div className="w-full max-w-xl rounded-xl border border-[#E2E8E5] bg-white shadow-xl">
            <div className="flex items-center justify-between border-b border-[#E2E8E5] px-6 py-4">
              <h3 className="text-base font-semibold text-[#153D35]">Record New Treatment</h3>
              <button type="button" onClick={() => setAddModalOpen(false)}>
                <X className="h-5 w-5 text-[#5C706A]" />
              </button>
            </div>
            <form onSubmit={handleCreateTreatment} className="p-6 space-y-4 text-xs">
              <div>
                <label className="block font-medium text-[#5C706A] mb-1">Linked Waste Record</label>
                <select
                  required
                  value={wasteRecordId}
                  onChange={(e) => setWasteRecordId(e.target.value)}
                  className="w-full rounded-lg border border-[#D4DFDA] px-3 py-2 bg-white"
                >
                  {data.wasteRecords.map((w) => (
                    <option key={w.id} value={w.id}>
                      {w.reference} — {w.designation} ({w.quantity} {w.unit})
                    </option>
                  ))}
                </select>
              </div>
              <div className="grid grid-cols-2 gap-4">
                <div>
                  <label className="block font-medium text-[#5C706A] mb-1">Treatment Type</label>
                  <select
                    value={treatmentType}
                    onChange={(e) =>
                      setTreatmentType(e.target.value as TreatmentRecord['treatmentType'])
                    }
                    className="w-full rounded-lg border border-[#D4DFDA] px-3 py-2 bg-white"
                  >
                    {TREATMENT_TYPES.map((t) => (
                      <option key={t} value={t}>
                        {t}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block font-medium text-[#5C706A] mb-1">Provider</label>
                  <select
                    value={providerId}
                    onChange={(e) => setProviderId(e.target.value)}
                    className="w-full rounded-lg border border-[#D4DFDA] px-3 py-2 bg-white"
                  >
                    <option value="">Unassigned</option>
                    {data.providers.map((p) => (
                      <option key={p.id} value={p.id}>
                        {p.name}
                      </option>
                    ))}
                  </select>
                </div>
              </div>
              <div className="grid grid-cols-3 gap-4">
                <div>
                  <label className="block font-medium text-[#5C706A] mb-1">Quantity (tonnes)</label>
                  <input
                    type="number"
                    step="0.01"
                    min="0.01"
                    required
                    value={quantityTonnes}
                    onChange={(e) => setQuantityTonnes(e.target.value)}
                    className="w-full rounded-lg border border-[#D4DFDA] px-3 py-2 font-mono"
                  />
                </div>
                <div>
                  <label className="block font-medium text-[#5C706A] mb-1">Treatment Date</label>
                  <input
                    type="date"
                    required
                    value={treatmentDate}
                    onChange={(e) => setTreatmentDate(e.target.value)}
                    className="w-full rounded-lg border border-[#D4DFDA] px-3 py-2 font-mono"
                  />
                </div>
                <div>
                  <label className="block font-medium text-[#5C706A] mb-1">BSD Reference</label>
                  <input
                    type="text"
                    value={bsdReference}
                    onChange={(e) => setBsdReference(e.target.value)}
                    className="w-full rounded-lg border border-[#D4DFDA] px-3 py-2 font-mono"
                  />
                </div>
              </div>
              <div className="grid grid-cols-3 gap-4">
                <div>
                  <label className="block font-medium text-[#5C706A] mb-1">Treatment Cost (€)</label>
                  <input
                    type="number"
                    min="0"
                    step="0.01"
                    value={treatmentCost}
                    onChange={(e) => setTreatmentCost(e.target.value)}
                    className="w-full rounded-lg border border-[#D4DFDA] px-3 py-2 font-mono"
                  />
                </div>
                <div>
                  <label className="block font-medium text-[#5C706A] mb-1">Transport Cost (€)</label>
                  <input
                    type="number"
                    min="0"
                    step="0.01"
                    value={transportCost}
                    onChange={(e) => setTransportCost(e.target.value)}
                    className="w-full rounded-lg border border-[#D4DFDA] px-3 py-2 font-mono"
                  />
                </div>
                <div>
                  <label className="block font-medium text-[#5C706A] mb-1">Sales Revenue (€)</label>
                  <input
                    type="number"
                    min="0"
                    step="0.01"
                    value={salesRevenue}
                    onChange={(e) => setSalesRevenue(e.target.value)}
                    className="w-full rounded-lg border border-[#D4DFDA] px-3 py-2 font-mono"
                  />
                </div>
              </div>
              <div className="flex justify-end gap-2 pt-3 border-t border-[#E2E8E5]">
                <button
                  type="button"
                  onClick={() => setAddModalOpen(false)}
                  className="rounded-lg border border-[#D4DFDA] px-4 py-2 font-medium"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="rounded-lg bg-[#176B50] px-5 py-2 font-medium text-white"
                >
                  Create Treatment
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
};
