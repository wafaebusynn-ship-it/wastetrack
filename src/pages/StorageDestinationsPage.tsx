import React, { useMemo, useState } from 'react';
import {
  AlertTriangle,
  ArrowRightLeft,
  Edit2,
  Plus,
  Trash2,
  Warehouse,
  X,
} from 'lucide-react';
import { useAuth } from '../context/AuthContext.tsx';
import { StorageRecord, WorkspaceData } from '../types/wastetrack.ts';

interface StorageDestinationsPageProps {
  data: WorkspaceData;
  selectedSiteId: number | 'all';
  onRefresh: () => void;
}

const STORAGE_STATUSES: StorageRecord['status'][] = [
  'In storage',
  'Awaiting collection',
  'Scheduled for removal',
  'Removed',
  'Overdue',
];

export const StorageDestinationsPage: React.FC<StorageDestinationsPageProps> = ({
  data,
  selectedSiteId,
  onRefresh,
}) => {
  const { apiFetch } = useAuth();
  const [statusFilter, setStatusFilter] = useState('all');
  const [zoneFilter, setZoneFilter] = useState('all');

  const [modalOpen, setModalOpen] = useState(false);
  const [editing, setEditing] = useState<StorageRecord | null>(null);
  const [transferTarget, setTransferTarget] = useState<StorageRecord | null>(null);

  // Form states
  const [wasteRecordId, setWasteRecordId] = useState('');
  const [siteId, setSiteId] = useState('');
  const [storageZone, setStorageZone] = useState('');
  const [generatedQty, setGeneratedQty] = useState('');
  const [storedQty, setStoredQty] = useState('');
  const [unit, setUnit] = useState<'tonnes' | 'kg'>('tonnes');
  const [startDate, setStartDate] = useState('');
  const [plannedRemovalDate, setPlannedRemovalDate] = useState('');
  const [actualRemovalDate, setActualRemovalDate] = useState('');
  const [destination, setDestination] = useState('');
  const [providerId, setProviderId] = useState('');
  const [status, setStatus] = useState<StorageRecord['status']>('In storage');

  // Transfer states
  const [transferToZone, setTransferToZone] = useState('');
  const [transferQty, setTransferQty] = useState('');
  const [transferNote, setTransferNote] = useState('');

  const wasteMap = useMemo(
    () => new Map(data.wasteRecords.map((w) => [w.id, w])),
    [data.wasteRecords]
  );
  const siteMap = useMemo(
    () => new Map(data.sites.map((s) => [s.id, s.name])),
    [data.sites]
  );
  const providerMap = useMemo(
    () => new Map(data.providers.map((p) => [p.id, p.name])),
    [data.providers]
  );

  const siteScoped = useMemo(
    () =>
      data.storageRecords.filter(
        (st) => selectedSiteId === 'all' || st.siteId === selectedSiteId
      ),
    [data.storageRecords, selectedSiteId]
  );

  // KPIs (normalized to tonnes)
  const toTonnes = (qty: number, u: string) => (u === 'kg' ? qty / 1000 : qty);
  const activeStorage = siteScoped.filter((s) => s.status !== 'Removed');
  const totalStoredTonnes = activeStorage.reduce(
    (sum, s) => sum + toTonnes(s.storedQty, s.unit),
    0
  );
  const hazStoredTonnes = activeStorage
    .filter((s) => wasteMap.get(s.wasteRecordId)?.classification === 'Hazardous')
    .reduce((sum, s) => sum + toTonnes(s.storedQty, s.unit), 0);
  const nonHazStoredTonnes = activeStorage
    .filter((s) => wasteMap.get(s.wasteRecordId)?.classification !== 'Hazardous')
    .reduce((sum, s) => sum + toTonnes(s.storedQty, s.unit), 0);
  const activeZones = Array.from(new Set(activeStorage.map((s) => s.storageZone))).sort();

  const allZones = useMemo(
    () => Array.from(new Set(siteScoped.map((s) => s.storageZone))).sort(),
    [siteScoped]
  );

  // Zone overview aggregation
  const zoneBreakdown = useMemo(() => {
    const map = new Map<string, { haz: number; nonHaz: number; count: number; overdue: number }>();
    for (const s of activeStorage) {
      const curr = map.get(s.storageZone) || { haz: 0, nonHaz: 0, count: 0, overdue: 0 };
      const t = toTonnes(s.storedQty, s.unit);
      const isHaz = wasteMap.get(s.wasteRecordId)?.classification === 'Hazardous';
      if (isHaz) curr.haz += t;
      else curr.nonHaz += t;
      curr.count += 1;
      if (s.status === 'Overdue') curr.overdue += 1;
      map.set(s.storageZone, curr);
    }
    return Array.from(map.entries()).map(([zone, vals]) => ({
      zone,
      ...vals,
      total: vals.haz + vals.nonHaz,
    }));
  }, [activeStorage, wasteMap]);

  const maxZoneTonnes = Math.max(10, ...zoneBreakdown.map((z) => z.total));

  const overdueOrPending = siteScoped.filter(
    (s) => s.status === 'Overdue' || s.status === 'Awaiting collection'
  );

  const filtered = siteScoped.filter((s) => {
    if (statusFilter !== 'all' && s.status !== statusFilter) return false;
    if (zoneFilter !== 'all' && s.storageZone !== zoneFilter) return false;
    return true;
  });

  const computeDurationDays = (start: string, actual: string | null) => {
    const end = actual ? new Date(actual) : new Date('2026-12-07');
    const st = new Date(start);
    return Math.max(0, Math.round((end.getTime() - st.getTime()) / (1000 * 60 * 60 * 24)));
  };

  const openCreate = () => {
    setEditing(null);
    setWasteRecordId(data.wasteRecords[0] ? String(data.wasteRecords[0].id) : '');
    setSiteId(
      selectedSiteId !== 'all'
        ? String(selectedSiteId)
        : data.sites[0]
          ? String(data.sites[0].id)
          : ''
    );
    setStorageZone('Zone A - Flammable Solvents');
    setGeneratedQty('5');
    setStoredQty('5');
    setUnit('tonnes');
    setStartDate(new Date().toISOString().slice(0, 10));
    setPlannedRemovalDate(new Date(Date.now() + 21 * 86400000).toISOString().slice(0, 10));
    setActualRemovalDate('');
    setDestination('Authorized Treatment Facility');
    setProviderId(data.providers[0] ? String(data.providers[0].id) : '');
    setStatus('In storage');
    setModalOpen(true);
  };

  const openEdit = (rec: StorageRecord) => {
    setEditing(rec);
    setWasteRecordId(String(rec.wasteRecordId));
    setSiteId(String(rec.siteId));
    setStorageZone(rec.storageZone);
    setGeneratedQty(String(rec.generatedQty));
    setStoredQty(String(rec.storedQty));
    setUnit(rec.unit === 'kg' ? 'kg' : 'tonnes');
    setStartDate(rec.startDate);
    setPlannedRemovalDate(rec.plannedRemovalDate);
    setActualRemovalDate(rec.actualRemovalDate || '');
    setDestination(rec.destination);
    setProviderId(rec.providerId ? String(rec.providerId) : '');
    setStatus(rec.status);
    setModalOpen(true);
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    const payload = {
      mode: data.mode,
      wasteRecordId: Number(wasteRecordId),
      siteId: Number(siteId),
      storageZone,
      generatedQty: Number(generatedQty),
      storedQty: Number(storedQty),
      unit,
      startDate,
      plannedRemovalDate,
      actualRemovalDate: actualRemovalDate || null,
      destination,
      providerId: providerId ? Number(providerId) : null,
      status,
    };

    const res = await apiFetch(editing ? `/api/storage/${editing.id}` : '/api/storage', {
      method: editing ? 'PATCH' : 'POST',
      body: JSON.stringify(payload),
    });
    if (res.ok) {
      setModalOpen(false);
      onRefresh();
    }
  };

  const handleTransferSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!transferTarget) return;
    const res = await apiFetch(`/api/storage/${transferTarget.id}`, {
      method: 'PATCH',
      body: JSON.stringify({
        transferToZone,
        storedQty: Number(transferQty),
        transferNote,
      }),
    });
    if (res.ok) {
      setTransferTarget(null);
      onRefresh();
    }
  };

  const handleDelete = async (id: number) => {
    const res = await apiFetch(`/api/storage/${id}`, { method: 'DELETE' });
    if (res.ok) onRefresh();
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-semibold text-[#153D35] tracking-tight">
            Storage & Destinations
          </h1>
          <p className="text-sm text-[#5C706A]">
            On-site containment monitoring, storage duration limits, zone transfers, and removal scheduling
          </p>
        </div>
        <button
          type="button"
          onClick={openCreate}
          className="inline-flex items-center gap-1.5 rounded-lg bg-[#176B50] px-4 py-2 text-xs font-medium text-white hover:bg-[#153D35] whitespace-nowrap shrink-0"
        >
          <Plus className="h-3.5 w-3.5" />
          Add Storage Lot
        </button>
      </div>

      {/* 4 Storage KPIs */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="rounded-xl border border-[#E2E8E5] bg-white p-4">
          <div className="text-xs font-medium text-[#5C706A]">Total Stored Waste</div>
          <div className="mt-2 text-2xl font-semibold font-mono tabular-nums text-[#153D35]">
            {totalStoredTonnes.toFixed(1)} t
          </div>
          <div className="mt-1 text-xs text-[#5C706A]">
            {activeStorage.length} active lots awaiting removal
          </div>
        </div>

        <div className="rounded-xl border border-[#E2E8E5] bg-white p-4">
          <div className="text-xs font-medium text-[#5C706A]">Hazardous Stored</div>
          <div className="mt-2 text-2xl font-semibold font-mono tabular-nums text-[#E65B50]">
            {hazStoredTonnes.toFixed(1)} t
          </div>
          <div className="mt-1 text-xs text-[#5C706A]">Requires bunded containment & BSD</div>
        </div>

        <div className="rounded-xl border border-[#E2E8E5] bg-white p-4">
          <div className="text-xs font-medium text-[#5C706A]">Non-Hazardous Stored</div>
          <div className="mt-2 text-2xl font-semibold font-mono tabular-nums text-[#239B62]">
            {nonHazStoredTonnes.toFixed(1)} t
          </div>
          <div className="mt-1 text-xs text-[#5C706A]">Sorted for recovery & recycling</div>
        </div>

        <div className="rounded-xl border border-[#E2E8E5] bg-white p-4">
          <div className="text-xs font-medium text-[#5C706A]">Active Storage Areas</div>
          <div className="mt-2 text-2xl font-semibold font-mono tabular-nums text-[#153D35]">
            {activeZones.length}
          </div>
          <div className="mt-1 text-xs text-[#5C706A]">Zones currently holding inventory</div>
        </div>
      </div>

      {/* Overdue & Pending Collection Alert Strip */}
      {overdueOrPending.length > 0 && (
        <div className="rounded-xl border border-[#E65B50]/30 bg-[#E65B50]/5 p-4 flex items-start gap-3">
          <AlertTriangle className="h-5 w-5 text-[#E65B50] shrink-0 mt-0.5" />
          <div className="text-xs space-y-1">
            <div className="font-semibold text-[#153D35]">
              Storage Compliance Attention Required ({overdueOrPending.length} lots)
            </div>
            <p className="text-[#5C706A]">
              {overdueOrPending
                .map(
                  (s) =>
                    `${wasteMap.get(s.wasteRecordId)?.reference || 'Lot'} in ${s.storageZone} (${s.status})`
                )
                .join(' · ')}
            </p>
          </div>
        </div>
      )}

      {/* Visual Storage Zone Overview */}
      <div className="rounded-xl border border-[#E2E8E5] bg-white p-5">
        <div className="flex items-center justify-between mb-4">
          <div className="flex items-center gap-2">
            <Warehouse className="h-4 w-4 text-[#176B50]" />
            <h2 className="text-base font-semibold text-[#153D35]">
              Storage Zones Inventory Overview
            </h2>
          </div>
          <div className="flex items-center gap-4 text-xs text-[#5C706A]">
            <span className="flex items-center gap-1.5">
              <span className="w-2.5 h-2.5 rounded-sm bg-[#E65B50]" /> Hazardous
            </span>
            <span className="flex items-center gap-1.5">
              <span className="w-2.5 h-2.5 rounded-sm bg-[#239B62]" /> Non-Hazardous
            </span>
          </div>
        </div>

        {zoneBreakdown.length === 0 ? (
          <p className="text-sm text-[#5C706A] py-4">
            All storage zones are currently empty (all lots removed).
          </p>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            {zoneBreakdown.map((z) => {
              const hazPct = (z.haz / maxZoneTonnes) * 100;
              const nonHazPct = (z.nonHaz / maxZoneTonnes) * 100;
              return (
                <div
                  key={z.zone}
                  className="rounded-lg border border-[#E2E8E5] bg-[#F7F9F8] p-3.5 space-y-2"
                >
                  <div className="flex items-center justify-between text-xs">
                    <span className="font-semibold text-[#153D35]">{z.zone}</span>
                    <span className="font-mono font-medium text-[#153D35]">
                      {z.total.toFixed(1)} t · {z.count} lot{z.count > 1 ? 's' : ''}
                    </span>
                  </div>
                  <div className="h-2.5 w-full rounded-full bg-[#E2E8E5] overflow-hidden flex">
                    <div style={{ width: `${hazPct}%` }} className="bg-[#E65B50] h-full" />
                    <div style={{ width: `${nonHazPct}%` }} className="bg-[#239B62] h-full" />
                  </div>
                  {z.overdue > 0 && (
                    <div className="text-[11px] font-medium text-[#E65B50]">
                      {z.overdue} overdue lot requiring immediate dispatch
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        )}
      </div>

      {/* Filters & Storage Register */}
      <div className="rounded-xl border border-[#E2E8E5] bg-white overflow-hidden">
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[#E2E8E5] p-4">
          <h2 className="text-base font-semibold text-[#153D35]">
            Storage & Removal Register ({filtered.length})
          </h2>
          <div className="flex flex-wrap items-center gap-2">
            <select
              value={zoneFilter}
              onChange={(e) => setZoneFilter(e.target.value)}
              className="rounded-lg border border-[#D4DFDA] px-3 py-1.5 text-xs bg-white focus:border-[#176B50] focus:outline-none"
            >
              <option value="all">All Storage Zones</option>
              {allZones.map((z) => (
                <option key={z} value={z}>
                  {z}
                </option>
              ))}
            </select>
            <select
              value={statusFilter}
              onChange={(e) => setStatusFilter(e.target.value)}
              className="rounded-lg border border-[#D4DFDA] px-3 py-1.5 text-xs bg-white focus:border-[#176B50] focus:outline-none"
            >
              <option value="all">All Statuses</option>
              {STORAGE_STATUSES.map((st) => (
                <option key={st} value={st}>
                  {st}
                </option>
              ))}
            </select>
          </div>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead className="bg-[#F7F9F8] text-[#5C706A] border-b border-[#E2E8E5]">
              <tr>
                <th className="py-3 px-3 font-medium">Waste Ref & Code</th>
                <th className="py-3 px-3 font-medium">Designation</th>
                <th className="py-3 px-3 font-medium">Zone & Site</th>
                <th className="py-3 px-3 font-medium text-right">Stored / Gen Qty</th>
                <th className="py-3 px-3 font-medium">Dates (Start → Planned)</th>
                <th className="py-3 px-3 font-medium text-right">Duration</th>
                <th className="py-3 px-3 font-medium">Destination & Provider</th>
                <th className="py-3 px-3 font-medium">Status</th>
                <th className="py-3 px-3 font-medium text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#E2E8E5]">
              {filtered.map((s) => {
                const waste = wasteMap.get(s.wasteRecordId);
                const duration = computeDurationDays(s.startDate, s.actualRemovalDate);
                return (
                  <tr key={s.id} className="hover:bg-[#F7F9F8]">
                    <td className="py-3 px-3 whitespace-nowrap">
                      <div className="font-mono font-medium text-[#153D35]">
                        {waste?.reference || `#${s.wasteRecordId}`}
                      </div>
                      <div className="font-mono text-[11px] text-[#5C706A]">
                        {waste?.wasteCode} · {waste?.classification}
                      </div>
                    </td>
                    <td className="py-3 px-3 max-w-[190px]">
                      <div className="text-[#153D35] font-medium truncate">
                        {waste?.designation || 'Waste Stream'}
                      </div>
                      {s.transferHistory?.length > 0 && (
                        <div className="text-[11px] text-[#3B82F6]">
                          {s.transferHistory.length} zone transfer(s)
                        </div>
                      )}
                    </td>
                    <td className="py-3 px-3 max-w-[180px]">
                      <div className="text-[#153D35] truncate">{s.storageZone}</div>
                      <div className="text-[11px] text-[#5C706A] truncate">
                        {siteMap.get(s.siteId)}
                      </div>
                    </td>
                    <td className="py-3 px-3 font-mono tabular-nums text-right whitespace-nowrap">
                      <span className="font-semibold text-[#153D35]">
                        {s.storedQty} {s.unit}
                      </span>
                      <span className="text-[#5C706A]"> / {s.generatedQty}</span>
                    </td>
                    <td className="py-3 px-3 font-mono text-[#5C706A] whitespace-nowrap">
                      <div>{s.startDate} → {s.plannedRemovalDate}</div>
                      {s.actualRemovalDate && (
                        <div className="text-[11px] text-[#16A34A]">
                          Removed: {s.actualRemovalDate}
                        </div>
                      )}
                    </td>
                    <td className="py-3 px-3 font-mono text-right text-[#153D35]">
                      {duration}d
                    </td>
                    <td className="py-3 px-3 max-w-[180px]">
                      <div className="text-[#153D35] truncate">{s.destination}</div>
                      <div className="text-[11px] text-[#5C706A] truncate">
                        {providerMap.get(s.providerId || -1) || 'Unassigned'}
                      </div>
                    </td>
                    <td className="py-3 px-3 whitespace-nowrap">
                      <span
                        className={`inline-block px-2 py-0.5 rounded text-[11px] font-medium ${
                          s.status === 'Removed'
                            ? 'bg-[#16A34A]/12 text-[#16A34A]'
                            : s.status === 'Overdue'
                              ? 'bg-[#E65B50]/12 text-[#E65B50]'
                              : s.status === 'Scheduled for removal'
                                ? 'bg-[#3B82F6]/12 text-[#2563EB]'
                                : 'bg-[#F59E0B]/12 text-[#B45309]'
                        }`}
                      >
                        {s.status}
                      </span>
                    </td>
                    <td className="py-3 px-3 text-right whitespace-nowrap">
                      <div className="inline-flex items-center gap-1">
                        <button
                          type="button"
                          onClick={() => {
                            setTransferTarget(s);
                            setTransferToZone(s.storageZone);
                            setTransferQty(String(s.storedQty));
                            setTransferNote('');
                          }}
                          title="Transfer Zone / Adjust Quantity"
                          className="p-1.5 rounded hover:bg-[#E7EFEA] text-[#3B82F6]"
                        >
                          <ArrowRightLeft className="h-3.5 w-3.5" />
                        </button>
                        <button
                          type="button"
                          onClick={() => openEdit(s)}
                          title="Edit Storage Lot"
                          className="p-1.5 rounded hover:bg-[#E7EFEA] text-[#153D35]"
                        >
                          <Edit2 className="h-3.5 w-3.5" />
                        </button>
                        <button
                          type="button"
                          onClick={() => handleDelete(s.id)}
                          title="Delete"
                          className="p-1.5 rounded hover:bg-[#E65B50]/10 text-[#E65B50]"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </button>
                      </div>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </div>

      {/* Add/Edit Storage Modal */}
      {modalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4">
          <div className="w-full max-w-2xl rounded-xl border border-[#E2E8E5] bg-white shadow-xl">
            <div className="flex items-center justify-between border-b border-[#E2E8E5] px-6 py-4">
              <h3 className="text-base font-semibold text-[#153D35]">
                {editing ? 'Update Storage Record' : 'Create Storage Record'}
              </h3>
              <button type="button" onClick={() => setModalOpen(false)}>
                <X className="h-5 w-5 text-[#5C706A]" />
              </button>
            </div>
            <form onSubmit={handleSave} className="p-6 space-y-4 text-xs">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label className="block font-medium text-[#5C706A] mb-1">Waste Record</label>
                  <select
                    required
                    disabled={Boolean(editing)}
                    value={wasteRecordId}
                    onChange={(e) => setWasteRecordId(e.target.value)}
                    className="w-full rounded-lg border border-[#D4DFDA] px-3 py-2 bg-white"
                  >
                    {data.wasteRecords.map((w) => (
                      <option key={w.id} value={w.id}>
                        {w.reference} — {w.designation}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block font-medium text-[#5C706A] mb-1">Site</label>
                  <select
                    required
                    value={siteId}
                    onChange={(e) => setSiteId(e.target.value)}
                    className="w-full rounded-lg border border-[#D4DFDA] px-3 py-2 bg-white"
                  >
                    {data.sites.map((s) => (
                      <option key={s.id} value={s.id}>
                        {s.name}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                <div>
                  <label className="block font-medium text-[#5C706A] mb-1">Storage Zone</label>
                  <input
                    type="text"
                    required
                    value={storageZone}
                    onChange={(e) => setStorageZone(e.target.value)}
                    className="w-full rounded-lg border border-[#D4DFDA] px-3 py-2"
                  />
                </div>
                <div>
                  <label className="block font-medium text-[#5C706A] mb-1">Stored Qty</label>
                  <input
                    type="number"
                    step="0.01"
                    min="0"
                    required
                    value={storedQty}
                    onChange={(e) => setStoredQty(e.target.value)}
                    className="w-full rounded-lg border border-[#D4DFDA] px-3 py-2 font-mono"
                  />
                </div>
                <div>
                  <label className="block font-medium text-[#5C706A] mb-1">Status</label>
                  <select
                    value={status}
                    onChange={(e) => setStatus(e.target.value as StorageRecord['status'])}
                    className="w-full rounded-lg border border-[#D4DFDA] px-3 py-2 bg-white"
                  >
                    {STORAGE_STATUSES.map((st) => (
                      <option key={st} value={st}>
                        {st}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                <div>
                  <label className="block font-medium text-[#5C706A] mb-1">Start Date</label>
                  <input
                    type="date"
                    required
                    value={startDate}
                    onChange={(e) => setStartDate(e.target.value)}
                    className="w-full rounded-lg border border-[#D4DFDA] px-3 py-2 font-mono"
                  />
                </div>
                <div>
                  <label className="block font-medium text-[#5C706A] mb-1">Planned Removal</label>
                  <input
                    type="date"
                    required
                    value={plannedRemovalDate}
                    onChange={(e) => setPlannedRemovalDate(e.target.value)}
                    className="w-full rounded-lg border border-[#D4DFDA] px-3 py-2 font-mono"
                  />
                </div>
                <div>
                  <label className="block font-medium text-[#5C706A] mb-1">Actual Removal</label>
                  <input
                    type="date"
                    value={actualRemovalDate}
                    onChange={(e) => setActualRemovalDate(e.target.value)}
                    className="w-full rounded-lg border border-[#D4DFDA] px-3 py-2 font-mono"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label className="block font-medium text-[#5C706A] mb-1">Destination</label>
                  <input
                    type="text"
                    required
                    value={destination}
                    onChange={(e) => setDestination(e.target.value)}
                    className="w-full rounded-lg border border-[#D4DFDA] px-3 py-2"
                  />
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

              <div className="flex justify-end gap-2 pt-3 border-t border-[#E2E8E5]">
                <button
                  type="button"
                  onClick={() => setModalOpen(false)}
                  className="rounded-lg border border-[#D4DFDA] px-4 py-2 font-medium text-[#153D35]"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="rounded-lg bg-[#176B50] px-5 py-2 font-medium text-white hover:bg-[#153D35]"
                >
                  Save Storage Lot
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Zone Transfer Modal */}
      {transferTarget && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4">
          <div className="w-full max-w-lg rounded-xl border border-[#E2E8E5] bg-white p-6 shadow-xl space-y-4">
            <div className="flex items-center justify-between border-b border-[#E2E8E5] pb-3">
              <h3 className="text-base font-semibold text-[#153D35]">
                Zone Transfer & Quantity Adjustment
              </h3>
              <button type="button" onClick={() => setTransferTarget(null)}>
                <X className="h-4 w-4 text-[#5C706A]" />
              </button>
            </div>
            <form onSubmit={handleTransferSubmit} className="space-y-4 text-xs">
              <div>
                <label className="block font-medium text-[#5C706A] mb-1">
                  Target Storage Zone (Current: {transferTarget.storageZone})
                </label>
                <input
                  type="text"
                  required
                  value={transferToZone}
                  onChange={(e) => setTransferToZone(e.target.value)}
                  className="w-full rounded-lg border border-[#D4DFDA] px-3 py-2"
                />
              </div>
              <div>
                <label className="block font-medium text-[#5C706A] mb-1">
                  Updated Stored Quantity ({transferTarget.unit})
                </label>
                <input
                  type="number"
                  step="0.01"
                  min="0"
                  required
                  value={transferQty}
                  onChange={(e) => setTransferQty(e.target.value)}
                  className="w-full rounded-lg border border-[#D4DFDA] px-3 py-2 font-mono"
                />
              </div>
              <div>
                <label className="block font-medium text-[#5C706A] mb-1">Transfer Reason</label>
                <input
                  type="text"
                  value={transferNote}
                  onChange={(e) => setTransferNote(e.target.value)}
                  placeholder="e.g. Consolidation before scheduled pickup"
                  className="w-full rounded-lg border border-[#D4DFDA] px-3 py-2"
                />
              </div>
              {transferTarget.transferHistory?.length > 0 && (
                <div className="rounded-lg bg-[#F7F9F8] p-3 border border-[#E2E8E5] space-y-1">
                  <div className="font-semibold text-[#153D35]">Previous Transfers</div>
                  {transferTarget.transferHistory.map((th, i) => (
                    <div key={i} className="text-[11px] text-[#5C706A]">
                      {th.date}: {th.fromZone} → {th.toZone} ({th.quantity}) — {th.note}
                    </div>
                  ))}
                </div>
              )}
              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setTransferTarget(null)}
                  className="rounded-lg border border-[#D4DFDA] px-4 py-2 font-medium"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="rounded-lg bg-[#176B50] px-4 py-2 font-medium text-white"
                >
                  Record Transfer
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
};
