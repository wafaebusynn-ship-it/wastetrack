import React, { useEffect, useState } from 'react';
import { X } from 'lucide-react';
import { useAuth } from '../context/AuthContext.tsx';
import { Provider, Site, WasteRecord, WorkspaceMode } from '../types/wastetrack.ts';

interface AddWasteModalProps {
  open: boolean;
  onClose: () => void;
  onSaved: () => void;
  mode: WorkspaceMode;
  sites: Site[];
  providers: Provider[];
  editRecord?: WasteRecord | null;
  defaultSiteId?: number | 'all';
}

const CATEGORIES = [
  'Solvents & Oils',
  'Chemical Sludge',
  'Packaging Plastics',
  'Scrap Metals',
  'Cardboard & Paper',
  'WEEE & Batteries',
  'Industrial Stream',
];

const STATUSES = [
  'Generated',
  'In Storage',
  'Awaiting Collection',
  'Collected',
  'In Treatment',
  'Treated',
  'Recycled',
];

const TREATMENT_TYPES = [
  'Recycling',
  'Reuse',
  'Regeneration',
  'Energy Recovery',
  'Incineration',
  'Controlled Landfill',
  'Other',
];

export const AddWasteModal: React.FC<AddWasteModalProps> = ({
  open,
  onClose,
  onSaved,
  mode,
  sites,
  providers,
  editRecord,
  defaultSiteId,
}) => {
  const { apiFetch } = useAuth();
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const [reference, setReference] = useState('');
  const [wasteCode, setWasteCode] = useState('');
  const [designation, setDesignation] = useState('');
  const [classification, setClassification] = useState<'Hazardous' | 'Non-Hazardous'>('Hazardous');
  const [category, setCategory] = useState('Solvents & Oils');
  const [quantity, setQuantity] = useState('');
  const [unit, setUnit] = useState<'tonnes' | 'kg'>('tonnes');
  const [generationDate, setGenerationDate] = useState('2026-12-07');
  const [siteId, setSiteId] = useState<string>('');
  const [storageLocation, setStorageLocation] = useState('Zone A - Flammable Solvents');
  const [treatmentDestination, setTreatmentDestination] = useState('');
  const [providerId, setProviderId] = useState<string>('');
  const [bsdReference, setBsdReference] = useState('');
  const [treatmentStatus, setTreatmentStatus] = useState('In Storage');
  const [treatmentType, setTreatmentType] = useState('Regeneration');
  const [treatmentCost, setTreatmentCost] = useState('0');
  const [transportCost, setTransportCost] = useState('0');
  const [salesRevenue, setSalesRevenue] = useState('0');
  const [comments, setComments] = useState('');

  useEffect(() => {
    if (!open) return;
    setError(null);
    if (editRecord) {
      setReference(editRecord.reference);
      setWasteCode(editRecord.wasteCode);
      setDesignation(editRecord.designation);
      setClassification(editRecord.classification);
      setCategory(editRecord.category);
      setQuantity(String(editRecord.quantity));
      setUnit(editRecord.unit);
      setGenerationDate(editRecord.generationDate);
      setSiteId(String(editRecord.siteId));
      setStorageLocation(editRecord.storageLocation);
      setTreatmentDestination(editRecord.treatmentDestination);
      setProviderId(editRecord.providerId ? String(editRecord.providerId) : '');
      setBsdReference(editRecord.bsdReference || '');
      setTreatmentStatus(editRecord.treatmentStatus);
      setComments(editRecord.comments || '');
    } else {
      const initialSite =
        defaultSiteId && defaultSiteId !== 'all'
          ? String(defaultSiteId)
          : sites[0]
            ? String(sites[0].id)
            : '';
      setReference('');
      setWasteCode('');
      setDesignation('');
      setClassification('Hazardous');
      setCategory('Solvents & Oils');
      setQuantity('');
      setUnit('tonnes');
      setGenerationDate(new Date().toISOString().slice(0, 10));
      setSiteId(initialSite);
      setStorageLocation('Zone A - Reception');
      setTreatmentDestination('');
      setProviderId(providers[0] ? String(providers[0].id) : '');
      setBsdReference('');
      setTreatmentStatus('In Storage');
      setTreatmentType('Recycling');
      setTreatmentCost('0');
      setTransportCost('0');
      setSalesRevenue('0');
      setComments('');
    }
  }, [open, editRecord, sites, providers, defaultSiteId]);

  if (!open) return null;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);

    if (!siteId) {
      setError('Please create or select an industrial site first.');
      return;
    }

    setSubmitting(true);
    try {
      const payload = {
        mode,
        reference: reference.trim() || undefined,
        wasteCode: wasteCode.trim(),
        designation: designation.trim(),
        classification,
        category,
        quantity: Number(quantity),
        unit,
        generationDate,
        siteId: Number(siteId),
        storageLocation: storageLocation.trim(),
        treatmentDestination: treatmentDestination.trim() || 'Authorized Treatment Facility',
        providerId: providerId ? Number(providerId) : null,
        bsdReference: bsdReference.trim() || null,
        treatmentStatus,
        comments: comments.trim() || null,
        ...(editRecord
          ? {}
          : {
              treatmentType,
              treatmentCost: Number(treatmentCost || 0),
              transportCost: Number(transportCost || 0),
              salesRevenue: Number(salesRevenue || 0),
            }),
      };

      const res = await apiFetch(
        editRecord ? `/api/waste/${editRecord.id}` : '/api/waste',
        {
          method: editRecord ? 'PATCH' : 'POST',
          body: JSON.stringify(payload),
        }
      );

      if (!res.ok) {
        const data = await res.json().catch(() => ({}));
        throw new Error(data.error || 'Failed to save waste record.');
      }

      onSaved();
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to save record.');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4 backdrop-blur-[1px]">
      <div className="w-full max-w-3xl max-h-[90vh] overflow-y-auto rounded-xl border border-[#E2E8E5] bg-white shadow-xl">
        <div className="sticky top-0 z-10 flex items-center justify-between border-b border-[#E2E8E5] bg-white px-6 py-4">
          <div>
            <h2 className="text-lg font-semibold text-[#153D35]">
              {editRecord ? `Edit Waste Record · ${editRecord.reference}` : 'Log New Waste Generation'}
            </h2>
            <p className="text-xs text-[#5C706A]">
              {mode === 'demo' ? 'Demonstration Dataset' : 'Company Live Register'} · Automatically links storage, collection, and treatment
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg p-1.5 text-[#5C706A] hover:bg-[#F7F9F8] hover:text-[#153D35]"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="p-6 space-y-5">
          {error && (
            <div className="rounded-lg border border-[#E65B50]/30 bg-[#E65B50]/10 px-4 py-2.5 text-sm text-[#B91C1C]">
              {error}
            </div>
          )}

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
            <div>
              <label className="block text-xs font-medium text-[#5C706A] mb-1">
                Unique Reference
              </label>
              <input
                type="text"
                value={reference}
                onChange={(e) => setReference(e.target.value)}
                placeholder="Auto-generated if empty"
                className="w-full rounded-lg border border-[#D4DFDA] px-3 py-2 text-sm font-mono focus:border-[#176B50] focus:outline-none"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-[#5C706A] mb-1">
                Waste Code (EWC) *
              </label>
              <input
                type="text"
                required
                value={wasteCode}
                onChange={(e) => setWasteCode(e.target.value)}
                placeholder="e.g. 14 06 03*"
                className="w-full rounded-lg border border-[#D4DFDA] px-3 py-2 text-sm font-mono focus:border-[#176B50] focus:outline-none"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-[#5C706A] mb-1">
                Classification *
              </label>
              <select
                value={classification}
                onChange={(e) =>
                  setClassification(e.target.value as 'Hazardous' | 'Non-Hazardous')
                }
                className="w-full rounded-lg border border-[#D4DFDA] px-3 py-2 text-sm focus:border-[#176B50] focus:outline-none bg-white"
              >
                <option value="Hazardous">Hazardous</option>
                <option value="Non-Hazardous">Non-Hazardous</option>
              </select>
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label className="block text-xs font-medium text-[#5C706A] mb-1">
                Waste Designation *
              </label>
              <input
                type="text"
                required
                value={designation}
                onChange={(e) => setDesignation(e.target.value)}
                placeholder="e.g. Spent chlorinated degreasing solvent"
                className="w-full rounded-lg border border-[#D4DFDA] px-3 py-2 text-sm focus:border-[#176B50] focus:outline-none"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-[#5C706A] mb-1">
                Category
              </label>
              <select
                value={category}
                onChange={(e) => setCategory(e.target.value)}
                className="w-full rounded-lg border border-[#D4DFDA] px-3 py-2 text-sm focus:border-[#176B50] focus:outline-none bg-white"
              >
                {CATEGORIES.map((c) => (
                  <option key={c} value={c}>
                    {c}
                  </option>
                ))}
              </select>
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-4 gap-4">
            <div>
              <label className="block text-xs font-medium text-[#5C706A] mb-1">
                Quantity *
              </label>
              <input
                type="number"
                step="0.01"
                min="0.01"
                required
                value={quantity}
                onChange={(e) => setQuantity(e.target.value)}
                className="w-full rounded-lg border border-[#D4DFDA] px-3 py-2 text-sm font-mono focus:border-[#176B50] focus:outline-none"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-[#5C706A] mb-1">
                Unit *
              </label>
              <select
                value={unit}
                onChange={(e) => setUnit(e.target.value as 'tonnes' | 'kg')}
                className="w-full rounded-lg border border-[#D4DFDA] px-3 py-2 text-sm focus:border-[#176B50] focus:outline-none bg-white"
              >
                <option value="tonnes">tonnes</option>
                <option value="kg">kg</option>
              </select>
            </div>
            <div>
              <label className="block text-xs font-medium text-[#5C706A] mb-1">
                Generation Date *
              </label>
              <input
                type="date"
                required
                value={generationDate}
                onChange={(e) => setGenerationDate(e.target.value)}
                className="w-full rounded-lg border border-[#D4DFDA] px-3 py-2 text-sm font-mono focus:border-[#176B50] focus:outline-none"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-[#5C706A] mb-1">
                Industrial Site *
              </label>
              <select
                value={siteId}
                required
                onChange={(e) => setSiteId(e.target.value)}
                className="w-full rounded-lg border border-[#D4DFDA] px-3 py-2 text-sm focus:border-[#176B50] focus:outline-none bg-white"
              >
                <option value="">Select site...</option>
                {sites.map((s) => (
                  <option key={s.id} value={s.id}>
                    {s.name}
                  </option>
                ))}
              </select>
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label className="block text-xs font-medium text-[#5C706A] mb-1">
                Storage Location / Zone *
              </label>
              <input
                type="text"
                required
                value={storageLocation}
                onChange={(e) => setStorageLocation(e.target.value)}
                placeholder="e.g. Zone A - Flammable Solvents"
                className="w-full rounded-lg border border-[#D4DFDA] px-3 py-2 text-sm focus:border-[#176B50] focus:outline-none"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-[#5C706A] mb-1">
                Treatment Destination *
              </label>
              <input
                type="text"
                required
                value={treatmentDestination}
                onChange={(e) => setTreatmentDestination(e.target.value)}
                placeholder="e.g. Chimirec Regeneration Unit"
                className="w-full rounded-lg border border-[#D4DFDA] px-3 py-2 text-sm focus:border-[#176B50] focus:outline-none"
              />
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
            <div>
              <label className="block text-xs font-medium text-[#5C706A] mb-1">
                Provider
              </label>
              <select
                value={providerId}
                onChange={(e) => setProviderId(e.target.value)}
                className="w-full rounded-lg border border-[#D4DFDA] px-3 py-2 text-sm focus:border-[#176B50] focus:outline-none bg-white"
              >
                <option value="">Unassigned</option>
                {providers.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.name}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-xs font-medium text-[#5C706A] mb-1">
                BSD / Trackdéchets Reference
              </label>
              <input
                type="text"
                value={bsdReference}
                onChange={(e) => setBsdReference(e.target.value)}
                placeholder="e.g. BSD-2026-89201"
                className="w-full rounded-lg border border-[#D4DFDA] px-3 py-2 text-sm font-mono focus:border-[#176B50] focus:outline-none"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-[#5C706A] mb-1">
                Treatment Status
              </label>
              <select
                value={treatmentStatus}
                onChange={(e) => setTreatmentStatus(e.target.value)}
                className="w-full rounded-lg border border-[#D4DFDA] px-3 py-2 text-sm focus:border-[#176B50] focus:outline-none bg-white"
              >
                {STATUSES.map((st) => (
                  <option key={st} value={st}>
                    {st}
                  </option>
                ))}
              </select>
            </div>
          </div>

          {!editRecord && (
            <div className="border-t border-[#E2E8E5] pt-4">
              <p className="text-xs font-semibold text-[#153D35] mb-3">
                Initial Treatment & Financial Estimates
              </p>
              <div className="grid grid-cols-1 sm:grid-cols-4 gap-4">
                <div>
                  <label className="block text-xs font-medium text-[#5C706A] mb-1">
                    Treatment Pathway
                  </label>
                  <select
                    value={treatmentType}
                    onChange={(e) => setTreatmentType(e.target.value)}
                    className="w-full rounded-lg border border-[#D4DFDA] px-3 py-2 text-sm focus:border-[#176B50] focus:outline-none bg-white"
                  >
                    {TREATMENT_TYPES.map((t) => (
                      <option key={t} value={t}>
                        {t}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-medium text-[#5C706A] mb-1">
                    Treatment Cost (€)
                  </label>
                  <input
                    type="number"
                    min="0"
                    step="0.01"
                    value={treatmentCost}
                    onChange={(e) => setTreatmentCost(e.target.value)}
                    className="w-full rounded-lg border border-[#D4DFDA] px-3 py-2 text-sm font-mono focus:border-[#176B50] focus:outline-none"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-[#5C706A] mb-1">
                    Transport Cost (€)
                  </label>
                  <input
                    type="number"
                    min="0"
                    step="0.01"
                    value={transportCost}
                    onChange={(e) => setTransportCost(e.target.value)}
                    className="w-full rounded-lg border border-[#D4DFDA] px-3 py-2 text-sm font-mono focus:border-[#176B50] focus:outline-none"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-[#5C706A] mb-1">
                    Sales Revenue (€)
                  </label>
                  <input
                    type="number"
                    min="0"
                    step="0.01"
                    value={salesRevenue}
                    onChange={(e) => setSalesRevenue(e.target.value)}
                    className="w-full rounded-lg border border-[#D4DFDA] px-3 py-2 text-sm font-mono focus:border-[#176B50] focus:outline-none"
                  />
                </div>
              </div>
            </div>
          )}

          <div>
            <label className="block text-xs font-medium text-[#5C706A] mb-1">
              Comments & Handling Notes
            </label>
            <textarea
              rows={2}
              value={comments}
              onChange={(e) => setComments(e.target.value)}
              placeholder="Packaging details, UN number, ADR transport notes..."
              className="w-full rounded-lg border border-[#D4DFDA] px-3 py-2 text-sm focus:border-[#176B50] focus:outline-none"
            />
          </div>

          <div className="flex items-center justify-end gap-3 border-t border-[#E2E8E5] pt-4">
            <button
              type="button"
              onClick={onClose}
              className="rounded-lg border border-[#D4DFDA] px-4 py-2 text-sm font-medium text-[#153D35] hover:bg-[#F7F9F8]"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={submitting}
              className="rounded-lg bg-[#176B50] px-5 py-2 text-sm font-medium text-white hover:bg-[#153D35] disabled:opacity-60"
            >
              {submitting ? 'Saving...' : editRecord ? 'Save Changes' : 'Create Waste Record'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};
