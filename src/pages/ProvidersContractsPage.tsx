import React, { useMemo, useState } from 'react';
import {
  AlertTriangle,
  Building2,
  CheckCircle2,
  Edit2,
  FileText,
  FolderOpen,
  Plus,
  RefreshCw,
  ShieldAlert,
  Trash2,
  X,
} from 'lucide-react';
import { useAuth } from '../context/AuthContext.tsx';
import { DocumentManagerModal } from '../components/DocumentManagerModal.tsx';
import { AlertItem, Contract, Provider, WorkspaceData } from '../types/wastetrack.ts';

interface ProvidersContractsPageProps {
  data: WorkspaceData;
  selectedSiteId: number | 'all';
  onRefresh: () => void;
}

export const ProvidersContractsPage: React.FC<ProvidersContractsPageProps> = ({
  data,
  selectedSiteId,
  onRefresh,
}) => {
  const { apiFetch } = useAuth();
  const [activeTab, setActiveTab] = useState<'providers' | 'contracts' | 'anomalies'>('providers');

  // Provider Modal
  const [provModalOpen, setProvModalOpen] = useState(false);
  const [editingProv, setEditingProv] = useState<Provider | null>(null);
  const [provName, setProvName] = useState('');
  const [provContact, setProvContact] = useState('');
  const [provEmail, setProvEmail] = useState('');
  const [provPhone, setProvPhone] = useState('');
  const [provAddress, setProvAddress] = useState('');
  const [provWasteTypes, setProvWasteTypes] = useState('Hazardous, Non-Hazardous');
  const [provServices, setProvServices] = useState('Recycling, Regeneration');
  const [provSiret, setProvSiret] = useState('');

  // Contract Modal
  const [ctrModalOpen, setCtrModalOpen] = useState(false);
  const [editingCtr, setEditingCtr] = useState<Contract | null>(null);
  const [ctrRef, setCtrRef] = useState('');
  const [ctrProvId, setCtrProvId] = useState('');
  const [ctrSiteId, setCtrSiteId] = useState('');
  const [ctrStart, setCtrStart] = useState('2026-01-01');
  const [ctrEnd, setCtrEnd] = useState('2027-01-01');
  const [ctrPrice, setCtrPrice] = useState('150');
  const [ctrUnit, setCtrUnit] = useState('€/tonne');
  const [ctrCategories, setCtrCategories] = useState('Solvents & Oils, Packaging Plastics');

  // Document Modal
  const [docTarget, setDocTarget] = useState<{
    entityType: 'provider' | 'contract';
    entityId: number;
    title: string;
  } | null>(null);

  // Alert resolution
  const [resolvingAlert, setResolvingAlert] = useState<AlertItem | null>(null);
  const [resolutionNote, setResolutionNote] = useState('');
  const [scanning, setScanning] = useState(false);

  const siteMap = useMemo(
    () => new Map(data.sites.map((s) => [s.id, s.name])),
    [data.sites]
  );
  const providerMap = useMemo(
    () => new Map(data.providers.map((p) => [p.id, p.name])),
    [data.providers]
  );

  const scopedContracts = useMemo(
    () =>
      data.contracts.filter(
        (c) => selectedSiteId === 'all' || c.siteId === null || c.siteId === selectedSiteId
      ),
    [data.contracts, selectedSiteId]
  );

  const scopedAlerts = useMemo(
    () =>
      data.alerts.filter(
        (a) => selectedSiteId === 'all' || a.siteId === null || a.siteId === selectedSiteId
      ),
    [data.alerts, selectedSiteId]
  );

  const openAlertsCount = scopedAlerts.filter((a) => a.status !== 'Resolved').length;

  // Provider price vs actual treatment average matrix
  const providerBenchmark = useMemo(() => {
    return data.providers.map((p) => {
      const pTreatments = data.treatments.filter((t) => t.providerId === p.id);
      const pContracts = data.contracts.filter((c) => c.providerId === p.id);
      const tonnes = pTreatments.reduce((s, t) => s + t.quantityTonnes, 0);
      const avgTreatPrice =
        tonnes > 0 ? pTreatments.reduce((s, t) => s + t.treatmentCost, 0) / tonnes : 0;
      const avgTransport =
        tonnes > 0 ? pTreatments.reduce((s, t) => s + t.transportCost, 0) / tonnes : 0;
      const avgRevenue =
        tonnes > 0 ? pTreatments.reduce((s, t) => s + t.salesRevenue, 0) / tonnes : 0;
      const avgNet = avgTreatPrice + avgTransport - avgRevenue;
      const contractPrice = pContracts[0]?.negotiatedPrice ?? null;
      return {
        provider: p,
        tonnes,
        avgTreatPrice,
        avgTransport,
        avgRevenue,
        avgNet,
        contractPrice,
      };
    });
  }, [data.providers, data.treatments, data.contracts]);

  const openCreateProv = () => {
    setEditingProv(null);
    setProvName('');
    setProvContact('');
    setProvEmail('');
    setProvPhone('');
    setProvAddress('');
    setProvWasteTypes('Hazardous, Solvents & Oils');
    setProvServices('Recycling, Regeneration');
    setProvSiret('');
    setProvModalOpen(true);
  };

  const openEditProv = (p: Provider) => {
    setEditingProv(p);
    setProvName(p.name);
    setProvContact(p.contactName);
    setProvEmail(p.email);
    setProvPhone(p.phone);
    setProvAddress(p.address);
    setProvWasteTypes(p.acceptedWasteTypes.join(', '));
    setProvServices(p.treatmentServices.join(', '));
    setProvSiret(p.trackdechetsSiret || '');
    setProvModalOpen(true);
  };

  const handleSaveProvider = async (e: React.FormEvent) => {
    e.preventDefault();
    const payload = {
      mode: data.mode,
      name: provName,
      contactName: provContact,
      email: provEmail,
      phone: provPhone,
      address: provAddress,
      acceptedWasteTypes: provWasteTypes.split(',').map((s) => s.trim()).filter(Boolean),
      treatmentServices: provServices.split(',').map((s) => s.trim()).filter(Boolean),
      associatedSiteIds: data.sites.map((s) => s.id),
      trackdechetsSiret: provSiret || null,
    };
    const res = await apiFetch(
      editingProv ? `/api/providers/${editingProv.id}` : '/api/providers',
      { method: editingProv ? 'PATCH' : 'POST', body: JSON.stringify(payload) }
    );
    if (res.ok) {
      setProvModalOpen(false);
      onRefresh();
    }
  };

  const handleDeleteProvider = async (id: number) => {
    const res = await apiFetch(`/api/providers/${id}`, { method: 'DELETE' });
    if (res.ok) onRefresh();
  };

  const openCreateContract = () => {
    setEditingCtr(null);
    setCtrRef(`CTR-${new Date().getFullYear()}-${String(Date.now()).slice(-3)}`);
    setCtrProvId(data.providers[0] ? String(data.providers[0].id) : '');
    setCtrSiteId('');
    setCtrStart('2026-01-01');
    setCtrEnd('2027-06-30');
    setCtrPrice('180');
    setCtrUnit('€/tonne');
    setCtrCategories('Solvents & Oils, Packaging Plastics');
    setCtrModalOpen(true);
  };

  const openEditContract = (c: Contract) => {
    setEditingCtr(c);
    setCtrRef(c.reference);
    setCtrProvId(String(c.providerId));
    setCtrSiteId(c.siteId ? String(c.siteId) : '');
    setCtrStart(c.startDate);
    setCtrEnd(c.endDate);
    setCtrPrice(String(c.negotiatedPrice));
    setCtrUnit(c.pricingUnit);
    setCtrCategories(c.wasteCategories.join(', '));
    setCtrModalOpen(true);
  };

  const handleSaveContract = async (e: React.FormEvent) => {
    e.preventDefault();
    const payload = {
      mode: data.mode,
      reference: ctrRef,
      providerId: Number(ctrProvId),
      siteId: ctrSiteId ? Number(ctrSiteId) : null,
      startDate: ctrStart,
      endDate: ctrEnd,
      negotiatedPrice: Number(ctrPrice),
      pricingUnit: ctrUnit,
      wasteCategories: ctrCategories.split(',').map((s) => s.trim()).filter(Boolean),
    };
    const res = await apiFetch(
      editingCtr ? `/api/contracts/${editingCtr.id}` : '/api/contracts',
      { method: editingCtr ? 'PATCH' : 'POST', body: JSON.stringify(payload) }
    );
    if (res.ok) {
      setCtrModalOpen(false);
      onRefresh();
    }
  };

  const handleDeleteContract = async (id: number) => {
    const res = await apiFetch(`/api/contracts/${id}`, { method: 'DELETE' });
    if (res.ok) onRefresh();
  };

  const handleRunScan = async () => {
    setScanning(true);
    try {
      await apiFetch('/api/alerts/scan', {
        method: 'POST',
        body: JSON.stringify({ mode: data.mode }),
      });
      onRefresh();
    } finally {
      setScanning(false);
    }
  };

  const handleResolveAlert = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!resolvingAlert) return;
    const res = await apiFetch(`/api/alerts/${resolvingAlert.id}/resolve`, {
      method: 'PATCH',
      body: JSON.stringify({ status: 'Resolved', resolutionNote }),
    });
    if (res.ok) {
      setResolvingAlert(null);
      setResolutionNote('');
      onRefresh();
    }
  };

  const getContractDaysRemaining = (endDate: string) => {
    const today = new Date();
    today.setHours(0, 0, 0, 0);
    return Math.ceil((new Date(endDate).getTime() - today.getTime()) / (1000 * 60 * 60 * 24));
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-semibold text-[#153D35] tracking-tight">
            Providers & Contracts
          </h1>
          <p className="text-sm text-[#5C706A]">
            Approved waste contractors, contractual rate cards, 90/60/30-day renewal alerts, and automated anomaly detection
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={openCreateProv}
            className="inline-flex items-center gap-1.5 rounded-lg border border-[#D4DFDA] bg-white px-3 py-2 text-xs font-medium text-[#153D35] hover:bg-[#F7F9F8]"
          >
            <Plus className="h-3.5 w-3.5" />
            Add Provider
          </button>
          <button
            type="button"
            onClick={openCreateContract}
            className="inline-flex items-center gap-1.5 rounded-lg bg-[#176B50] px-4 py-2 text-xs font-medium text-white hover:bg-[#153D35]"
          >
            <Plus className="h-3.5 w-3.5" />
            Add Contract
          </button>
        </div>
      </div>

      {/* Sub-view Switcher */}
      <div className="flex items-center gap-1 rounded-lg bg-[#E9EFEC] p-1 w-fit">
        <button
          type="button"
          onClick={() => setActiveTab('providers')}
          className={`px-4 py-1.5 text-xs font-medium rounded-md transition-colors ${
            activeTab === 'providers'
              ? 'bg-white text-[#153D35] shadow-sm'
              : 'text-[#5C706A] hover:text-[#153D35]'
          }`}
        >
          Providers ({data.providers.length})
        </button>
        <button
          type="button"
          onClick={() => setActiveTab('contracts')}
          className={`px-4 py-1.5 text-xs font-medium rounded-md transition-colors ${
            activeTab === 'contracts'
              ? 'bg-white text-[#153D35] shadow-sm'
              : 'text-[#5C706A] hover:text-[#153D35]'
          }`}
        >
          Contracts & Expirations ({scopedContracts.length})
        </button>
        <button
          type="button"
          onClick={() => setActiveTab('anomalies')}
          className={`px-4 py-1.5 text-xs font-medium rounded-md transition-colors ${
            activeTab === 'anomalies'
              ? 'bg-white text-[#153D35] shadow-sm'
              : 'text-[#5C706A] hover:text-[#153D35]'
          }`}
        >
          Anomaly Detection ({openAlertsCount} open)
        </button>
      </div>

      {activeTab === 'providers' && (
        <div className="space-y-6">
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            {data.providers.map((p) => {
              const pDocs = data.documents.filter(
                (d) => d.entityType === 'provider' && d.entityId === p.id
              );
              return (
                <div
                  key={p.id}
                  className="rounded-xl border border-[#E2E8E5] bg-white p-5 flex flex-col justify-between gap-4"
                >
                  <div className="space-y-2">
                    <div className="flex items-start justify-between gap-3">
                      <div>
                        <div className="flex items-center gap-2">
                          <Building2 className="h-4 w-4 text-[#176B50]" />
                          <h3 className="text-base font-semibold text-[#153D35]">{p.name}</h3>
                        </div>
                        <p className="text-xs text-[#5C706A] mt-0.5">
                          {p.contactName} · {p.email} · {p.phone}
                        </p>
                      </div>
                      <div className="flex items-center gap-1 shrink-0">
                        <button
                          type="button"
                          onClick={() =>
                            setDocTarget({
                              entityType: 'provider',
                              entityId: p.id,
                              title: `Provider Documents · ${p.name}`,
                            })
                          }
                          className="p-1.5 rounded hover:bg-[#E7EFEA] text-[#176B50]"
                          title={`Supporting Docs (${pDocs.length})`}
                        >
                          <FolderOpen className="h-4 w-4" />
                        </button>
                        <button
                          type="button"
                          onClick={() => openEditProv(p)}
                          className="p-1.5 rounded hover:bg-[#E7EFEA] text-[#153D35]"
                        >
                          <Edit2 className="h-4 w-4" />
                        </button>
                        <button
                          type="button"
                          onClick={() => handleDeleteProvider(p.id)}
                          className="p-1.5 rounded hover:bg-[#E65B50]/10 text-[#E65B50]"
                        >
                          <Trash2 className="h-4 w-4" />
                        </button>
                      </div>
                    </div>

                    <div className="text-xs text-[#5C706A]">{p.address}</div>
                    {p.trackdechetsSiret && (
                      <div className="text-[11px] font-mono text-[#5C706A]">
                        Trackdéchets SIRET: {p.trackdechetsSiret}
                      </div>
                    )}
                  </div>

                  <div className="border-t border-[#E2E8E5] pt-3 space-y-1.5 text-xs">
                    <div>
                      <span className="text-[#5C706A]">Accepted Streams: </span>
                      <span className="text-[#153D35] font-medium">
                        {p.acceptedWasteTypes.join(' · ')}
                      </span>
                    </div>
                    <div>
                      <span className="text-[#5C706A]">Treatment Services: </span>
                      <span className="text-[#176B50] font-medium">
                        {p.treatmentServices.join(' · ')}
                      </span>
                    </div>
                    <div>
                      <span className="text-[#5C706A]">Sites: </span>
                      <span className="text-[#153D35]">
                        {p.associatedSiteIds.map((id) => siteMap.get(id)).filter(Boolean).join(', ') || 'All Sites'}
                      </span>
                    </div>
                  </div>
                </div>
              );
            })}
          </div>

          {/* Provider Price & Net Cost Benchmark */}
          <div className="rounded-xl border border-[#E2E8E5] bg-white overflow-hidden">
            <div className="border-b border-[#E2E8E5] p-4">
              <h2 className="text-base font-semibold text-[#153D35]">
                Provider Pricing & Net Cost Benchmark
              </h2>
              <p className="text-xs text-[#5C706A]">
                Comparison of contractual rates against realized treatment, transport, revenue, and net cost per tonne
              </p>
            </div>
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead className="bg-[#F7F9F8] text-[#5C706A] border-b border-[#E2E8E5]">
                  <tr>
                    <th className="py-2.5 px-3 font-medium">Provider</th>
                    <th className="py-2.5 px-3 font-medium text-right">Volume (t)</th>
                    <th className="py-2.5 px-3 font-medium text-right">Contractual Rate</th>
                    <th className="py-2.5 px-3 font-medium text-right">Avg Treatment (€/t)</th>
                    <th className="py-2.5 px-3 font-medium text-right">Avg Transport (€/t)</th>
                    <th className="py-2.5 px-3 font-medium text-right">Potential Revenue (€/t)</th>
                    <th className="py-2.5 px-3 font-medium text-right">Realized Net Cost (€/t)</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#E2E8E5]">
                  {providerBenchmark.map((b) => (
                    <tr key={b.provider.id} className="hover:bg-[#F7F9F8]">
                      <td className="py-2.5 px-3 font-medium text-[#153D35]">{b.provider.name}</td>
                      <td className="py-2.5 px-3 font-mono text-right">{b.tonnes.toFixed(1)}</td>
                      <td className="py-2.5 px-3 font-mono text-right">
                        {b.contractPrice !== null ? `€${b.contractPrice}/t` : '—'}
                      </td>
                      <td className="py-2.5 px-3 font-mono text-right">
                        €{Math.round(b.avgTreatPrice)}
                      </td>
                      <td className="py-2.5 px-3 font-mono text-right">
                        €{Math.round(b.avgTransport)}
                      </td>
                      <td className="py-2.5 px-3 font-mono text-right text-[#0D9488]">
                        €{Math.round(b.avgRevenue)}
                      </td>
                      <td className="py-2.5 px-3 font-mono text-right font-semibold text-[#153D35]">
                        €{Math.round(b.avgNet)}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}

      {activeTab === 'contracts' && (
        <div className="rounded-xl border border-[#E2E8E5] bg-white overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="bg-[#F7F9F8] text-[#5C706A] border-b border-[#E2E8E5]">
                <tr>
                  <th className="py-3 px-3 font-medium">Reference</th>
                  <th className="py-3 px-3 font-medium">Provider</th>
                  <th className="py-3 px-3 font-medium">Site Scope</th>
                  <th className="py-3 px-3 font-medium">Term (Start → End)</th>
                  <th className="py-3 px-3 font-medium text-right">Negotiated Rate</th>
                  <th className="py-3 px-3 font-medium">Waste Categories</th>
                  <th className="py-3 px-3 font-medium">Alert Window</th>
                  <th className="py-3 px-3 font-medium text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#E2E8E5]">
                {scopedContracts.map((c) => {
                  const days = getContractDaysRemaining(c.endDate);
                  return (
                    <tr key={c.id} className="hover:bg-[#F7F9F8]">
                      <td className="py-3 px-3 font-mono font-medium text-[#153D35]">
                        {c.reference}
                      </td>
                      <td className="py-3 px-3 font-medium text-[#153D35]">
                        {providerMap.get(c.providerId) || 'Provider'}
                      </td>
                      <td className="py-3 px-3 text-[#5C706A]">
                        {c.siteId ? siteMap.get(c.siteId) : 'All Group Sites'}
                      </td>
                      <td className="py-3 px-3 font-mono text-[#5C706A]">
                        {c.startDate} → {c.endDate}
                      </td>
                      <td className="py-3 px-3 font-mono text-right font-semibold text-[#153D35]">
                        €{c.negotiatedPrice} {c.pricingUnit}
                      </td>
                      <td className="py-3 px-3 max-w-[200px] truncate">
                        {c.wasteCategories.join(', ')}
                      </td>
                      <td className="py-3 px-3 whitespace-nowrap">
                        <span
                          className={`inline-block px-2 py-0.5 rounded text-[11px] font-medium ${
                            days < 0
                              ? 'bg-[#E65B50]/12 text-[#E65B50]'
                              : days <= 30
                                ? 'bg-[#E65B50]/12 text-[#E65B50]'
                                : days <= 90
                                  ? 'bg-[#F59E0B]/12 text-[#B45309]'
                                  : 'bg-[#16A34A]/12 text-[#16A34A]'
                          }`}
                        >
                          {days < 0
                            ? `Expired (${Math.abs(days)}d ago)`
                            : days <= 30
                              ? `< 30d (${days}d left)`
                              : days <= 60
                                ? `< 60d (${days}d left)`
                                : days <= 90
                                  ? `< 90d (${days}d left)`
                                  : 'Active'}
                        </span>
                      </td>
                      <td className="py-3 px-3 text-right whitespace-nowrap">
                        <div className="inline-flex items-center gap-1">
                          <button
                            type="button"
                            onClick={() =>
                              setDocTarget({
                                entityType: 'contract',
                                entityId: c.id,
                                title: `Contract Documents · ${c.reference}`,
                              })
                            }
                            className="p-1.5 rounded hover:bg-[#E7EFEA] text-[#176B50]"
                            title="Contract Files"
                          >
                            <FileText className="h-3.5 w-3.5" />
                          </button>
                          <button
                            type="button"
                            onClick={() => openEditContract(c)}
                            className="p-1.5 rounded hover:bg-[#E7EFEA] text-[#153D35]"
                          >
                            <Edit2 className="h-3.5 w-3.5" />
                          </button>
                          <button
                            type="button"
                            onClick={() => handleDeleteContract(c.id)}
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
      )}

      {activeTab === 'anomalies' && (
        <div className="rounded-xl border border-[#E2E8E5] bg-white overflow-hidden">
          <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[#E2E8E5] p-4">
            <div className="flex items-center gap-2">
              <ShieldAlert className="h-4 w-4 text-[#E65B50]" />
              <div>
                <h2 className="text-base font-semibold text-[#153D35]">
                  Automated Anomaly & Compliance Detection
                </h2>
                <p className="text-xs text-[#5C706A]">
                  Monitors invoice rate overruns, missed collections, quantity discrepancies, contract expirations, and missing mandatory docs
                </p>
              </div>
            </div>
            <button
              type="button"
              disabled={scanning}
              onClick={handleRunScan}
              className="inline-flex items-center gap-1.5 rounded-lg border border-[#D4DFDA] bg-white px-3 py-1.5 text-xs font-medium text-[#153D35] hover:bg-[#F7F9F8]"
            >
              <RefreshCw className={`h-3.5 w-3.5 ${scanning ? 'animate-spin' : ''}`} />
              Run Anomaly Scan
            </button>
          </div>

          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="bg-[#F7F9F8] text-[#5C706A] border-b border-[#E2E8E5]">
                <tr>
                  <th className="py-3 px-3 font-medium">Anomaly Type</th>
                  <th className="py-3 px-3 font-medium">Details</th>
                  <th className="py-3 px-3 font-medium">Provider / Site</th>
                  <th className="py-3 px-3 font-medium">Detected</th>
                  <th className="py-3 px-3 font-medium">Severity</th>
                  <th className="py-3 px-3 font-medium">Status</th>
                  <th className="py-3 px-3 font-medium text-right">Action</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#E2E8E5]">
                {scopedAlerts.map((a) => (
                  <tr key={a.id} className="hover:bg-[#F7F9F8]">
                    <td className="py-3 px-3 font-medium text-[#153D35] whitespace-nowrap">
                      {a.alertType}
                    </td>
                    <td className="py-3 px-3 max-w-[280px]">
                      <div className="font-medium text-[#153D35]">{a.title}</div>
                      <div className="text-[11px] text-[#5C706A]">{a.description}</div>
                      {a.resolutionNote && (
                        <div className="text-[11px] text-[#16A34A] mt-0.5">
                          Note: {a.resolutionNote}
                        </div>
                      )}
                    </td>
                    <td className="py-3 px-3 text-[#5C706A]">
                      <div>{a.providerId ? providerMap.get(a.providerId) : '—'}</div>
                      <div className="text-[11px]">{a.siteId ? siteMap.get(a.siteId) : 'All Sites'}</div>
                    </td>
                    <td className="py-3 px-3 font-mono text-[#5C706A] whitespace-nowrap">
                      {a.detectedDate}
                    </td>
                    <td className="py-3 px-3 whitespace-nowrap">
                      <span
                        className={`inline-block px-2 py-0.5 rounded text-[11px] font-medium ${
                          a.severity === 'Critical' || a.severity === 'High'
                            ? 'bg-[#E65B50]/12 text-[#E65B50]'
                            : 'bg-[#F59E0B]/12 text-[#B45309]'
                        }`}
                      >
                        {a.severity}
                      </span>
                    </td>
                    <td className="py-3 px-3 whitespace-nowrap">
                      {a.status === 'Resolved' ? (
                        <span className="inline-flex items-center gap-1 text-[#16A34A] font-medium">
                          <CheckCircle2 className="h-3.5 w-3.5" />
                          Resolved
                        </span>
                      ) : (
                        <span className="inline-flex items-center gap-1 text-[#E65B50] font-medium">
                          <AlertTriangle className="h-3.5 w-3.5" />
                          {a.status}
                        </span>
                      )}
                    </td>
                    <td className="py-3 px-3 text-right whitespace-nowrap">
                      {a.status !== 'Resolved' ? (
                        <button
                          type="button"
                          onClick={() => {
                            setResolvingAlert(a);
                            setResolutionNote('');
                          }}
                          className="rounded border border-[#D4DFDA] px-2.5 py-1 text-xs font-medium text-[#176B50] hover:bg-[#E7EFEA]"
                        >
                          Resolve
                        </button>
                      ) : (
                        <span className="text-[11px] text-[#5C706A]">
                          {a.resolvedAt}
                        </span>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* Provider Add/Edit Modal */}
      {provModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4">
          <div className="w-full max-w-xl rounded-xl border border-[#E2E8E5] bg-white shadow-xl">
            <div className="flex items-center justify-between border-b border-[#E2E8E5] px-6 py-4">
              <h3 className="text-base font-semibold text-[#153D35]">
                {editingProv ? 'Edit Provider' : 'Add Waste Management Provider'}
              </h3>
              <button type="button" onClick={() => setProvModalOpen(false)}>
                <X className="h-5 w-5 text-[#5C706A]" />
              </button>
            </div>
            <form onSubmit={handleSaveProvider} className="p-6 space-y-4 text-xs">
              <div className="grid grid-cols-2 gap-4">
                <div>
                  <label className="block font-medium text-[#5C706A] mb-1">Company Name *</label>
                  <input
                    type="text"
                    required
                    value={provName}
                    onChange={(e) => setProvName(e.target.value)}
                    className="w-full rounded-lg border border-[#D4DFDA] px-3 py-2"
                  />
                </div>
                <div>
                  <label className="block font-medium text-[#5C706A] mb-1">Contact Name *</label>
                  <input
                    type="text"
                    required
                    value={provContact}
                    onChange={(e) => setProvContact(e.target.value)}
                    className="w-full rounded-lg border border-[#D4DFDA] px-3 py-2"
                  />
                </div>
              </div>
              <div className="grid grid-cols-2 gap-4">
                <div>
                  <label className="block font-medium text-[#5C706A] mb-1">Email *</label>
                  <input
                    type="email"
                    required
                    value={provEmail}
                    onChange={(e) => setProvEmail(e.target.value)}
                    className="w-full rounded-lg border border-[#D4DFDA] px-3 py-2"
                  />
                </div>
                <div>
                  <label className="block font-medium text-[#5C706A] mb-1">Telephone</label>
                  <input
                    type="text"
                    value={provPhone}
                    onChange={(e) => setProvPhone(e.target.value)}
                    className="w-full rounded-lg border border-[#D4DFDA] px-3 py-2"
                  />
                </div>
              </div>
              <div className="grid grid-cols-2 gap-4">
                <div>
                  <label className="block font-medium text-[#5C706A] mb-1">Address</label>
                  <input
                    type="text"
                    value={provAddress}
                    onChange={(e) => setProvAddress(e.target.value)}
                    className="w-full rounded-lg border border-[#D4DFDA] px-3 py-2"
                  />
                </div>
                <div>
                  <label className="block font-medium text-[#5C706A] mb-1">Trackdéchets SIRET</label>
                  <input
                    type="text"
                    value={provSiret}
                    onChange={(e) => setProvSiret(e.target.value)}
                    className="w-full rounded-lg border border-[#D4DFDA] px-3 py-2 font-mono"
                  />
                </div>
              </div>
              <div>
                <label className="block font-medium text-[#5C706A] mb-1">
                  Accepted Waste Types (comma-separated)
                </label>
                <input
                  type="text"
                  value={provWasteTypes}
                  onChange={(e) => setProvWasteTypes(e.target.value)}
                  className="w-full rounded-lg border border-[#D4DFDA] px-3 py-2"
                />
              </div>
              <div>
                <label className="block font-medium text-[#5C706A] mb-1">
                  Treatment Services (comma-separated)
                </label>
                <input
                  type="text"
                  value={provServices}
                  onChange={(e) => setProvServices(e.target.value)}
                  className="w-full rounded-lg border border-[#D4DFDA] px-3 py-2"
                />
              </div>
              <div className="flex justify-end gap-2 pt-3 border-t border-[#E2E8E5]">
                <button
                  type="button"
                  onClick={() => setProvModalOpen(false)}
                  className="rounded-lg border border-[#D4DFDA] px-4 py-2 font-medium"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="rounded-lg bg-[#176B50] px-5 py-2 font-medium text-white"
                >
                  Save Provider
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Contract Add/Edit Modal */}
      {ctrModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4">
          <div className="w-full max-w-xl rounded-xl border border-[#E2E8E5] bg-white shadow-xl">
            <div className="flex items-center justify-between border-b border-[#E2E8E5] px-6 py-4">
              <h3 className="text-base font-semibold text-[#153D35]">
                {editingCtr ? 'Edit Contract' : 'Create Service Contract'}
              </h3>
              <button type="button" onClick={() => setCtrModalOpen(false)}>
                <X className="h-5 w-5 text-[#5C706A]" />
              </button>
            </div>
            <form onSubmit={handleSaveContract} className="p-6 space-y-4 text-xs">
              <div className="grid grid-cols-2 gap-4">
                <div>
                  <label className="block font-medium text-[#5C706A] mb-1">Contract Reference *</label>
                  <input
                    type="text"
                    required
                    value={ctrRef}
                    onChange={(e) => setCtrRef(e.target.value)}
                    className="w-full rounded-lg border border-[#D4DFDA] px-3 py-2 font-mono"
                  />
                </div>
                <div>
                  <label className="block font-medium text-[#5C706A] mb-1">Provider *</label>
                  <select
                    required
                    value={ctrProvId}
                    onChange={(e) => setCtrProvId(e.target.value)}
                    className="w-full rounded-lg border border-[#D4DFDA] px-3 py-2 bg-white"
                  >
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
                  <label className="block font-medium text-[#5C706A] mb-1">Site Scope</label>
                  <select
                    value={ctrSiteId}
                    onChange={(e) => setCtrSiteId(e.target.value)}
                    className="w-full rounded-lg border border-[#D4DFDA] px-3 py-2 bg-white"
                  >
                    <option value="">All Sites</option>
                    {data.sites.map((s) => (
                      <option key={s.id} value={s.id}>
                        {s.name}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block font-medium text-[#5C706A] mb-1">Start Date *</label>
                  <input
                    type="date"
                    required
                    value={ctrStart}
                    onChange={(e) => setCtrStart(e.target.value)}
                    className="w-full rounded-lg border border-[#D4DFDA] px-3 py-2 font-mono"
                  />
                </div>
                <div>
                  <label className="block font-medium text-[#5C706A] mb-1">End Date *</label>
                  <input
                    type="date"
                    required
                    value={ctrEnd}
                    onChange={(e) => setCtrEnd(e.target.value)}
                    className="w-full rounded-lg border border-[#D4DFDA] px-3 py-2 font-mono"
                  />
                </div>
              </div>
              <div className="grid grid-cols-2 gap-4">
                <div>
                  <label className="block font-medium text-[#5C706A] mb-1">Negotiated Price *</label>
                  <input
                    type="number"
                    step="0.01"
                    required
                    value={ctrPrice}
                    onChange={(e) => setCtrPrice(e.target.value)}
                    className="w-full rounded-lg border border-[#D4DFDA] px-3 py-2 font-mono"
                  />
                </div>
                <div>
                  <label className="block font-medium text-[#5C706A] mb-1">Pricing Unit</label>
                  <select
                    value={ctrUnit}
                    onChange={(e) => setCtrUnit(e.target.value)}
                    className="w-full rounded-lg border border-[#D4DFDA] px-3 py-2 bg-white"
                  >
                    <option value="€/tonne">€/tonne</option>
                    <option value="€/m³">€/m³</option>
                    <option value="€/collection">€/collection</option>
                  </select>
                </div>
              </div>
              <div>
                <label className="block font-medium text-[#5C706A] mb-1">
                  Covered Waste Categories (comma-separated)
                </label>
                <input
                  type="text"
                  value={ctrCategories}
                  onChange={(e) => setCtrCategories(e.target.value)}
                  className="w-full rounded-lg border border-[#D4DFDA] px-3 py-2"
                />
              </div>
              <div className="flex justify-end gap-2 pt-3 border-t border-[#E2E8E5]">
                <button
                  type="button"
                  onClick={() => setCtrModalOpen(false)}
                  className="rounded-lg border border-[#D4DFDA] px-4 py-2 font-medium"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="rounded-lg bg-[#176B50] px-5 py-2 font-medium text-white"
                >
                  Save Contract
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Resolve Alert Modal */}
      {resolvingAlert && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4">
          <div className="w-full max-w-md rounded-xl border border-[#E2E8E5] bg-white p-6 shadow-xl space-y-4">
            <h3 className="text-base font-semibold text-[#153D35]">
              Resolve Anomaly · {resolvingAlert.title}
            </h3>
            <p className="text-xs text-[#5C706A]">{resolvingAlert.description}</p>
            <form onSubmit={handleResolveAlert} className="space-y-3 text-xs">
              <div>
                <label className="block font-medium text-[#5C706A] mb-1">
                  Corrective Action / Resolution Note
                </label>
                <textarea
                  rows={3}
                  required
                  value={resolutionNote}
                  onChange={(e) => setResolutionNote(e.target.value)}
                  placeholder="Describe verification, credit note issued, or document uploaded..."
                  className="w-full rounded-lg border border-[#D4DFDA] px-3 py-2"
                />
              </div>
              <div className="flex justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setResolvingAlert(null)}
                  className="rounded-lg border border-[#D4DFDA] px-4 py-2 font-medium"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="rounded-lg bg-[#176B50] px-4 py-2 font-medium text-white"
                >
                  Confirm Resolution
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {docTarget && (
        <DocumentManagerModal
          open={true}
          onClose={() => setDocTarget(null)}
          onUpdated={onRefresh}
          mode={data.mode}
          entityType={docTarget.entityType}
          entityId={docTarget.entityId}
          title={docTarget.title}
          documents={data.documents}
        />
      )}
    </div>
  );
};
