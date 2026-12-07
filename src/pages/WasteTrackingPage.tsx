import React, { useMemo, useState } from 'react';
import {
  ArrowUpDown,
  Download,
  Edit2,
  FileText,
  History,
  Plus,
  RefreshCw,
  Search,
  Trash2,
} from 'lucide-react';
import { useAuth } from '../context/AuthContext.tsx';
import { DocumentManagerModal } from '../components/DocumentManagerModal.tsx';
import { exportRecordsToCsv, exportRecordsToExcel } from '../utils/exportExcel.ts';
import { WasteRecord, WorkspaceData } from '../types/wastetrack.ts';

interface WasteTrackingPageProps {
  data: WorkspaceData;
  selectedSiteId: number | 'all';
  onAddWaste: () => void;
  onEditWaste: (record: WasteRecord) => void;
  onRefresh: () => void;
}

type SortKey =
  | 'reference'
  | 'wasteCode'
  | 'designation'
  | 'classification'
  | 'quantityTonnes'
  | 'generationDate'
  | 'treatmentStatus';

export const WasteTrackingPage: React.FC<WasteTrackingPageProps> = ({
  data,
  selectedSiteId,
  onAddWaste,
  onEditWaste,
  onRefresh,
}) => {
  const { apiFetch, trackdechetsConfigured } = useAuth();
  const [search, setSearch] = useState('');
  const [siteFilter, setSiteFilter] = useState<string>(
    selectedSiteId === 'all' ? 'all' : String(selectedSiteId)
  );
  const [monthFilter, setMonthFilter] = useState('all');
  const [classFilter, setClassFilter] = useState('all');
  const [categoryFilter, setCategoryFilter] = useState('all');
  const [statusFilter, setStatusFilter] = useState('all');

  const [sortKey, setSortKey] = useState<SortKey>('generationDate');
  const [sortAsc, setSortAsc] = useState(false);
  const [page, setPage] = useState(1);
  const pageSize = 10;

  const [docTarget, setDocTarget] = useState<{
    entityType: 'treatment' | 'waste';
    entityId: number;
    title: string;
    subtitle: string;
    classification: string;
  } | null>(null);
  const [auditTarget, setAuditTarget] = useState<WasteRecord | null>(null);
  const [syncNotice, setSyncNotice] = useState<string | null>(null);

  const siteMap = useMemo(
    () => new Map(data.sites.map((s) => [s.id, s.name])),
    [data.sites]
  );
  const providerMap = useMemo(
    () => new Map(data.providers.map((p) => [p.id, p.name])),
    [data.providers]
  );
  const treatmentByWasteId = useMemo(
    () => new Map(data.treatments.map((t) => [t.wasteRecordId, t])),
    [data.treatments]
  );

  const categories = useMemo(
    () => Array.from(new Set(data.wasteRecords.map((w) => w.category))).sort(),
    [data.wasteRecords]
  );
  const statuses = useMemo(
    () => Array.from(new Set(data.wasteRecords.map((w) => w.treatmentStatus))).sort(),
    [data.wasteRecords]
  );

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return data.wasteRecords
      .filter((w) => {
        const effectiveSite = siteFilter !== 'all' ? Number(siteFilter) : selectedSiteId;
        if (effectiveSite !== 'all' && w.siteId !== effectiveSite) return false;
        if (monthFilter !== 'all' && w.generationDate.slice(5, 7) !== monthFilter) return false;
        if (classFilter !== 'all' && w.classification !== classFilter) return false;
        if (categoryFilter !== 'all' && w.category !== categoryFilter) return false;
        if (statusFilter !== 'all' && w.treatmentStatus !== statusFilter) return false;
        if (q) {
          const hay = [
            w.reference,
            w.wasteCode,
            w.designation,
            w.bsdReference || '',
            w.storageLocation,
            w.treatmentDestination,
            providerMap.get(w.providerId || -1) || '',
          ]
            .join(' ')
            .toLowerCase();
          if (!hay.includes(q)) return false;
        }
        return true;
      })
      .sort((a, b) => {
        const av = a[sortKey];
        const bv = b[sortKey];
        if (typeof av === 'number' && typeof bv === 'number') {
          return sortAsc ? av - bv : bv - av;
        }
        return sortAsc
          ? String(av).localeCompare(String(bv))
          : String(bv).localeCompare(String(av));
      });
  }, [
    data.wasteRecords,
    search,
    siteFilter,
    selectedSiteId,
    monthFilter,
    classFilter,
    categoryFilter,
    statusFilter,
    sortKey,
    sortAsc,
    providerMap,
  ]);

  const totalPages = Math.max(1, Math.ceil(filtered.length / pageSize));
  const paged = filtered.slice((page - 1) * pageSize, page * pageSize);

  const handleSort = (key: SortKey) => {
    if (sortKey === key) setSortAsc(!sortAsc);
    else {
      setSortKey(key);
      setSortAsc(true);
    }
  };

  const handleDelete = async (w: WasteRecord) => {
    const res = await apiFetch(`/api/waste/${w.id}`, { method: 'DELETE' });
    if (res.ok) onRefresh();
  };

  const handleTrackdechetsSync = async (w: WasteRecord) => {
    if (!w.bsdReference) {
      setSyncNotice(`No BSD reference assigned to ${w.reference}. Add a BSD reference first.`);
      return;
    }
    const res = await apiFetch('/api/trackdechets/sync', {
      method: 'POST',
      body: JSON.stringify({ bsdReference: w.bsdReference, wasteRecordId: w.id }),
    });
    const payload = await res.json();
    setSyncNotice(payload.message);
    if (payload.synced) onRefresh();
  };

  const handleExport = (type: 'xlsx' | 'csv') => {
    const rows = filtered.map((w) => ({
      Reference: w.reference,
      'Waste Code': w.wasteCode,
      Designation: w.designation,
      Classification: w.classification,
      Category: w.category,
      Quantity: w.quantity,
      Unit: w.unit,
      'Quantity (Tonnes)': w.quantityTonnes,
      'Generation Date': w.generationDate,
      Site: siteMap.get(w.siteId) || '',
      'Storage Location': w.storageLocation,
      Destination: w.treatmentDestination,
      Provider: providerMap.get(w.providerId || -1) || '',
      'BSD Reference': w.bsdReference || '',
      'BSD Status': w.bsdStatus || '',
      'Treatment Status': w.treatmentStatus,
      Comments: w.comments || '',
    }));
    if (type === 'xlsx') {
      exportRecordsToExcel(rows, `WasteTrack_Register_${new Date().toISOString().slice(0, 10)}.xlsx`, 'WasteRegister');
    } else {
      exportRecordsToCsv(rows, `WasteTrack_Register_${new Date().toISOString().slice(0, 10)}.csv`);
    }
  };

  return (
    <div className="space-y-5">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-semibold text-[#153D35] tracking-tight">
            Waste Tracking Register
          </h1>
          <p className="text-sm text-[#5C706A]">
            End-to-end traceability from generation to storage, collection, BSD manifest, and final treatment
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => handleExport('xlsx')}
            className="inline-flex items-center gap-1.5 rounded-lg border border-[#D4DFDA] bg-white px-3 py-2 text-xs font-medium text-[#153D35] hover:bg-[#F7F9F8] whitespace-nowrap shrink-0"
          >
            <Download className="h-3.5 w-3.5" />
            Export Excel
          </button>
          <button
            type="button"
            onClick={() => handleExport('csv')}
            className="inline-flex items-center gap-1.5 rounded-lg border border-[#D4DFDA] bg-white px-3 py-2 text-xs font-medium text-[#153D35] hover:bg-[#F7F9F8] whitespace-nowrap shrink-0"
          >
            <Download className="h-3.5 w-3.5" />
            CSV
          </button>
          <button
            type="button"
            onClick={onAddWaste}
            className="inline-flex items-center gap-1.5 rounded-lg bg-[#176B50] px-4 py-2 text-xs font-medium text-white hover:bg-[#153D35] whitespace-nowrap shrink-0"
          >
            <Plus className="h-3.5 w-3.5" />
            Add Waste
          </button>
        </div>
      </div>

      {syncNotice && (
        <div className="flex items-center justify-between rounded-lg border border-[#3B82F6]/30 bg-[#3B82F6]/10 px-4 py-2.5 text-xs text-[#1E3A8A]">
          <span>{syncNotice}</span>
          <button
            type="button"
            onClick={() => setSyncNotice(null)}
            className="font-medium underline ml-4"
          >
            Dismiss
          </button>
        </div>
      )}

      {/* Search & Filter Toolbar */}
      <div className="rounded-xl border border-[#E2E8E5] bg-white p-4 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-6 gap-3">
        <div className="lg:col-span-2 relative">
          <Search className="h-4 w-4 text-[#5C706A] absolute left-3 top-2.5" />
          <input
            type="text"
            value={search}
            onChange={(e) => {
              setSearch(e.target.value);
              setPage(1);
            }}
            placeholder="Search reference, EWC code, designation, BSD..."
            className="w-full rounded-lg border border-[#D4DFDA] pl-9 pr-3 py-2 text-xs focus:border-[#176B50] focus:outline-none"
          />
        </div>

        <select
          value={siteFilter}
          onChange={(e) => {
            setSiteFilter(e.target.value);
            setPage(1);
          }}
          className="rounded-lg border border-[#D4DFDA] px-3 py-2 text-xs bg-white focus:border-[#176B50] focus:outline-none"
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
          onChange={(e) => {
            setMonthFilter(e.target.value);
            setPage(1);
          }}
          className="rounded-lg border border-[#D4DFDA] px-3 py-2 text-xs bg-white focus:border-[#176B50] focus:outline-none"
        >
          <option value="all">All Months</option>
          {['01','02','03','04','05','06','07','08','09','10','11','12'].map((m) => (
            <option key={m} value={m}>
              Month {m}
            </option>
          ))}
        </select>

        <select
          value={classFilter}
          onChange={(e) => {
            setClassFilter(e.target.value);
            setPage(1);
          }}
          className="rounded-lg border border-[#D4DFDA] px-3 py-2 text-xs bg-white focus:border-[#176B50] focus:outline-none"
        >
          <option value="all">All Classifications</option>
          <option value="Hazardous">Hazardous</option>
          <option value="Non-Hazardous">Non-Hazardous</option>
        </select>

        <div className="flex gap-2">
          <select
            value={categoryFilter}
            onChange={(e) => {
              setCategoryFilter(e.target.value);
              setPage(1);
            }}
            className="w-1/2 rounded-lg border border-[#D4DFDA] px-2 py-2 text-xs bg-white focus:border-[#176B50] focus:outline-none"
          >
            <option value="all">Category</option>
            {categories.map((c) => (
              <option key={c} value={c}>
                {c}
              </option>
            ))}
          </select>
          <select
            value={statusFilter}
            onChange={(e) => {
              setStatusFilter(e.target.value);
              setPage(1);
            }}
            className="w-1/2 rounded-lg border border-[#D4DFDA] px-2 py-2 text-xs bg-white focus:border-[#176B50] focus:outline-none"
          >
            <option value="all">Status</option>
            {statuses.map((st) => (
              <option key={st} value={st}>
                {st}
              </option>
            ))}
          </select>
        </div>
      </div>

      {/* Data Table */}
      <div className="rounded-xl border border-[#E2E8E5] bg-white overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead className="bg-[#F7F9F8] text-[#5C706A] border-b border-[#E2E8E5]">
              <tr>
                <th className="py-3 px-3 font-medium">
                  <button type="button" onClick={() => handleSort('reference')} className="inline-flex items-center gap-1 hover:text-[#153D35]">
                    Reference <ArrowUpDown className="h-3 w-3" />
                  </button>
                </th>
                <th className="py-3 px-3 font-medium">
                  <button type="button" onClick={() => handleSort('wasteCode')} className="inline-flex items-center gap-1 hover:text-[#153D35]">
                    EWC Code <ArrowUpDown className="h-3 w-3" />
                  </button>
                </th>
                <th className="py-3 px-3 font-medium">
                  <button type="button" onClick={() => handleSort('designation')} className="inline-flex items-center gap-1 hover:text-[#153D35]">
                    Designation & Stream <ArrowUpDown className="h-3 w-3" />
                  </button>
                </th>
                <th className="py-3 px-3 font-medium">Classification</th>
                <th className="py-3 px-3 font-medium text-right">
                  <button type="button" onClick={() => handleSort('quantityTonnes')} className="inline-flex items-center gap-1 hover:text-[#153D35]">
                    Quantity <ArrowUpDown className="h-3 w-3" />
                  </button>
                </th>
                <th className="py-3 px-3 font-medium">
                  <button type="button" onClick={() => handleSort('generationDate')} className="inline-flex items-center gap-1 hover:text-[#153D35]">
                    Date <ArrowUpDown className="h-3 w-3" />
                  </button>
                </th>
                <th className="py-3 px-3 font-medium">Site & Storage</th>
                <th className="py-3 px-3 font-medium">Provider & Destination</th>
                <th className="py-3 px-3 font-medium">BSD</th>
                <th className="py-3 px-3 font-medium">Status</th>
                <th className="py-3 px-3 font-medium text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#E2E8E5]">
              {paged.length === 0 ? (
                <tr>
                  <td colSpan={11} className="py-10 text-center text-sm text-[#5C706A]">
                    No waste records match your active filters.
                  </td>
                </tr>
              ) : (
                paged.map((w) => {
                  const linkedTreatment = treatmentByWasteId.get(w.id);
                  const docCount = data.documents.filter(
                    (d) =>
                      (d.entityType === 'treatment' && d.entityId === linkedTreatment?.id) ||
                      (d.entityType === 'waste' && d.entityId === w.id)
                  ).length;
                  return (
                    <tr key={w.id} className="hover:bg-[#F7F9F8] transition-colors">
                      <td className="py-3 px-3 font-mono font-medium text-[#153D35] whitespace-nowrap">
                        {w.reference}
                      </td>
                      <td className="py-3 px-3 font-mono text-[#153D35] whitespace-nowrap">
                        {w.wasteCode}
                      </td>
                      <td className="py-3 px-3 max-w-[220px]">
                        <div className="font-medium text-[#153D35] truncate">{w.designation}</div>
                        <div className="text-[11px] text-[#5C706A]">{w.category}</div>
                      </td>
                      <td className="py-3 px-3 whitespace-nowrap">
                        <span
                          className={`inline-block px-2 py-0.5 rounded text-[11px] font-medium ${
                            w.classification === 'Hazardous'
                              ? 'bg-[#E65B50]/12 text-[#C8372D]'
                              : 'bg-[#239B62]/12 text-[#176B50]'
                          }`}
                        >
                          {w.classification}
                        </span>
                      </td>
                      <td className="py-3 px-3 font-mono tabular-nums text-right text-[#153D35] whitespace-nowrap">
                        {w.quantity.toLocaleString()} {w.unit}
                      </td>
                      <td className="py-3 px-3 font-mono text-[#5C706A] whitespace-nowrap">
                        {w.generationDate}
                      </td>
                      <td className="py-3 px-3 max-w-[170px]">
                        <div className="text-[#153D35] truncate">
                          {siteMap.get(w.siteId) || 'Site'}
                        </div>
                        <div className="text-[11px] text-[#5C706A] truncate">
                          {w.storageLocation}
                        </div>
                      </td>
                      <td className="py-3 px-3 max-w-[180px]">
                        <div className="text-[#153D35] truncate">
                          {providerMap.get(w.providerId || -1) || 'Unassigned'}
                        </div>
                        <div className="text-[11px] text-[#5C706A] truncate">
                          {w.treatmentDestination}
                        </div>
                      </td>
                      <td className="py-3 px-3 whitespace-nowrap">
                        {w.bsdReference ? (
                          <div className="flex items-center gap-1">
                            <span className="font-mono text-[#153D35]">{w.bsdReference}</span>
                            <button
                              type="button"
                              onClick={() => handleTrackdechetsSync(w)}
                              title={
                                trackdechetsConfigured
                                  ? 'Sync live status with Trackdéchets'
                                  : 'Check Trackdéchets sync configuration'
                              }
                              className="p-1 rounded hover:bg-[#E7EFEA] text-[#3B82F6]"
                            >
                              <RefreshCw className="h-3 w-3" />
                            </button>
                          </div>
                        ) : (
                          <span className="text-[#5C706A]">—</span>
                        )}
                      </td>
                      <td className="py-3 px-3 whitespace-nowrap">
                        <span
                          className={`inline-block px-2 py-0.5 rounded text-[11px] font-medium ${
                            w.treatmentStatus === 'Recycled' || w.treatmentStatus === 'Treated'
                              ? 'bg-[#16A34A]/12 text-[#16A34A]'
                              : w.treatmentStatus === 'In Treatment' || w.treatmentStatus === 'Collected'
                                ? 'bg-[#3B82F6]/12 text-[#2563EB]'
                                : 'bg-[#F59E0B]/12 text-[#B45309]'
                          }`}
                        >
                          {w.treatmentStatus}
                        </span>
                      </td>
                      <td className="py-3 px-3 text-right whitespace-nowrap">
                        <div className="inline-flex items-center gap-1">
                          <button
                            type="button"
                            onClick={() =>
                              setDocTarget({
                                entityType: linkedTreatment ? 'treatment' : 'waste',
                                entityId: linkedTreatment ? linkedTreatment.id : w.id,
                                title: `Compliance Documents · ${w.reference}`,
                                subtitle: `${w.designation} (${w.wasteCode})`,
                                classification: w.classification,
                              })
                            }
                            title={`Documents (${docCount})`}
                            className="inline-flex items-center gap-1 px-1.5 py-1 rounded hover:bg-[#E7EFEA] text-[#176B50]"
                          >
                            <FileText className="h-3.5 w-3.5" />
                            <span className="font-mono text-[11px]">{docCount}</span>
                          </button>
                          <button
                            type="button"
                            onClick={() => setAuditTarget(w)}
                            title="Traceability & Audit Trail"
                            className="p-1.5 rounded hover:bg-[#E7EFEA] text-[#5C706A]"
                          >
                            <History className="h-3.5 w-3.5" />
                          </button>
                          <button
                            type="button"
                            onClick={() => onEditWaste(w)}
                            title="Edit Record"
                            className="p-1.5 rounded hover:bg-[#E7EFEA] text-[#153D35]"
                          >
                            <Edit2 className="h-3.5 w-3.5" />
                          </button>
                          <button
                            type="button"
                            onClick={() => handleDelete(w)}
                            title="Delete Record"
                            className="p-1.5 rounded hover:bg-[#E65B50]/10 text-[#E65B50]"
                          >
                            <Trash2 className="h-3.5 w-3.5" />
                          </button>
                        </div>
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>

        {/* Pagination */}
        <div className="flex items-center justify-between border-t border-[#E2E8E5] px-4 py-3 text-xs text-[#5C706A]">
          <span>
            Showing {filtered.length === 0 ? 0 : (page - 1) * pageSize + 1}–
            {Math.min(page * pageSize, filtered.length)} of {filtered.length} records
          </span>
          <div className="flex items-center gap-2">
            <button
              type="button"
              disabled={page <= 1}
              onClick={() => setPage((p) => p - 1)}
              className="rounded border border-[#D4DFDA] px-2.5 py-1 hover:bg-[#F7F9F8] disabled:opacity-40"
            >
              Previous
            </button>
            <span className="font-mono">
              {page} / {totalPages}
            </span>
            <button
              type="button"
              disabled={page >= totalPages}
              onClick={() => setPage((p) => p + 1)}
              className="rounded border border-[#D4DFDA] px-2.5 py-1 hover:bg-[#F7F9F8] disabled:opacity-40"
            >
              Next
            </button>
          </div>
        </div>
      </div>

      {docTarget && (
        <DocumentManagerModal
          open={true}
          onClose={() => setDocTarget(null)}
          onUpdated={onRefresh}
          mode={data.mode}
          entityType={docTarget.entityType}
          entityId={docTarget.entityId}
          title={docTarget.title}
          subtitle={docTarget.subtitle}
          classification={docTarget.classification}
          documents={data.documents}
        />
      )}

      {auditTarget && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4">
          <div className="w-full max-w-xl rounded-xl border border-[#E2E8E5] bg-white p-6 shadow-xl space-y-4">
            <div className="flex items-center justify-between border-b border-[#E2E8E5] pb-3">
              <div>
                <h3 className="text-base font-semibold text-[#153D35]">
                  Chain of Custody & Audit Trail · {auditTarget.reference}
                </h3>
                <p className="text-xs text-[#5C706A]">{auditTarget.designation}</p>
              </div>
              <button
                type="button"
                onClick={() => setAuditTarget(null)}
                className="text-xs font-medium text-[#5C706A] hover:text-[#153D35]"
              >
                Close
              </button>
            </div>

            <div className="space-y-2 text-xs">
              <div className="rounded-lg bg-[#F7F9F8] p-3 border border-[#E2E8E5] space-y-1">
                <div>
                  <span className="text-[#5C706A]">Storage Zone:</span>{' '}
                  <span className="font-medium text-[#153D35]">{auditTarget.storageLocation}</span>
                </div>
                <div>
                  <span className="text-[#5C706A]">Provider & Destination:</span>{' '}
                  <span className="font-medium text-[#153D35]">
                    {providerMap.get(auditTarget.providerId || -1) || 'Unassigned'} →{' '}
                    {auditTarget.treatmentDestination}
                  </span>
                </div>
                <div>
                  <span className="text-[#5C706A]">BSD Reference / Status:</span>{' '}
                  <span className="font-mono text-[#153D35]">
                    {auditTarget.bsdReference || 'None'} ({auditTarget.bsdStatus || 'N/A'})
                  </span>
                </div>
              </div>

              <h4 className="font-semibold text-[#153D35] pt-2">Activity History</h4>
              <div className="max-h-48 overflow-y-auto divide-y divide-[#E2E8E5] border border-[#E2E8E5] rounded-lg">
                {data.auditLogs
                  .filter(
                    (log) =>
                      (log.entityType === 'waste' && log.entityId === auditTarget.id) ||
                      log.summary.includes(auditTarget.reference)
                  )
                  .map((log) => (
                    <div key={log.id} className="p-2.5">
                      <div className="font-medium text-[#153D35]">{log.summary}</div>
                      <div className="text-[11px] text-[#5C706A] font-mono">
                        {log.actorEmail} · {log.timestamp.slice(0, 19).replace('T', ' ')}
                      </div>
                    </div>
                  ))}
                {data.auditLogs.filter(
                  (log) =>
                    (log.entityType === 'waste' && log.entityId === auditTarget.id) ||
                    log.summary.includes(auditTarget.reference)
                ).length === 0 && (
                  <div className="p-3 text-[#5C706A]">
                    Initial record logged on {auditTarget.generationDate}.
                  </div>
                )}
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
