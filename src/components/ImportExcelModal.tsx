import React, { useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  Download,
  FileSpreadsheet,
  Sparkles,
  Upload,
  X,
} from 'lucide-react';
import { useAuth } from '../context/AuthContext.tsx';
import { ImportHistoryItem } from '../types/wastetrack.ts';

interface ImportExcelModalProps {
  open: boolean;
  onClose: () => void;
  onImported: () => void;
  importHistory: ImportHistoryItem[];
}

const TARGET_FIELDS = [
  { key: '', label: '— Ignore Column —' },
  { key: 'reference', label: 'Unique Reference' },
  { key: 'wasteCode', label: 'Waste Code (EWC) *' },
  { key: 'designation', label: 'Designation *' },
  { key: 'classification', label: 'Classification (Hazardous/Non-Hazardous) *' },
  { key: 'category', label: 'Waste Category' },
  { key: 'quantity', label: 'Quantity *' },
  { key: 'unit', label: 'Unit (tonnes/kg) *' },
  { key: 'generationDate', label: 'Generation Date *' },
  { key: 'siteName', label: 'Site Name *' },
  { key: 'storageLocation', label: 'Storage Zone' },
  { key: 'treatmentDestination', label: 'Treatment Destination' },
  { key: 'providerName', label: 'Provider Name' },
  { key: 'bsdReference', label: 'BSD Reference' },
  { key: 'treatmentStatus', label: 'Treatment Status' },
  { key: 'treatmentType', label: 'Treatment Type' },
  { key: 'treatmentCost', label: 'Treatment Cost (€)' },
  { key: 'transportCost', label: 'Transport Cost (€)' },
  { key: 'salesRevenue', label: 'Sales Revenue (€)' },
  { key: 'comments', label: 'Comments' },
];

interface ValidatedRow {
  rowIndex: number;
  status: 'valid' | 'duplicate' | 'error';
  errors: string[];
  warnings: string[];
  mapped: {
    reference: string;
    wasteCode: string;
    designation: string;
    classification: 'Hazardous' | 'Non-Hazardous';
    category: string;
    quantity: number;
    unit: 'tonnes' | 'kg';
    quantityTonnes: number;
    generationDate: string;
    siteName: string;
    storageLocation: string;
    treatmentDestination: string;
    providerName: string;
    bsdReference: string;
    treatmentStatus: string;
    treatmentType: string;
    treatmentCost: number;
    transportCost: number;
    salesRevenue: number;
    comments: string;
  };
}

export const ImportExcelModal: React.FC<ImportExcelModalProps> = ({
  open,
  onClose,
  onImported,
  importHistory,
}) => {
  const { apiFetch } = useAuth();
  const [tab, setTab] = useState<'wizard' | 'history'>('wizard');
  const [step, setStep] = useState<'upload' | 'mapping' | 'preview' | 'done'>('upload');
  const [dragOver, setDragOver] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const [fileName, setFileName] = useState('');
  const [headers, setHeaders] = useState<string[]>([]);
  const [rawRows, setRawRows] = useState<Array<Record<string, unknown>>>([]);
  const [mappings, setMappings] = useState<Record<string, string>>({});
  const [usedGemini, setUsedGemini] = useState(false);

  const [validationSummary, setValidationSummary] = useState({
    detected: 0,
    valid: 0,
    errors: 0,
    duplicates: 0,
  });
  const [validatedRows, setValidatedRows] = useState<ValidatedRow[]>([]);
  const [commitResult, setCommitResult] = useState<{
    importedCount: number;
    skippedDuplicates: number;
    errorCount: number;
  } | null>(null);

  if (!open) return null;

  const resetWizard = () => {
    setStep('upload');
    setError(null);
    setFileName('');
    setHeaders([]);
    setRawRows([]);
    setMappings({});
    setValidatedRows([]);
    setCommitResult(null);
  };

  const handleDownloadTemplate = async () => {
    const res = await apiFetch('/api/import/template');
    if (!res.ok) return;
    const blob = await res.blob();
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = 'WasteTrack_Import_Template.xlsx';
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
  };

  const handleFileAnalyze = async (file: File) => {
    setError(null);
    setLoading(true);
    try {
      const fd = new FormData();
      fd.append('file', file);
      const res = await apiFetch('/api/import/analyze', { method: 'POST', body: fd });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Failed to parse spreadsheet.');

      setFileName(data.fileName);
      setHeaders(data.headers);
      setRawRows(data.rows);
      setMappings(data.suggestedMappings || {});
      setUsedGemini(Boolean(data.usedGemini));
      setStep('mapping');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to analyze spreadsheet.');
    } finally {
      setLoading(false);
    }
  };

  const handleValidate = async () => {
    setError(null);
    setLoading(true);
    try {
      const res = await apiFetch('/api/import/validate', {
        method: 'POST',
        body: JSON.stringify({ rows: rawRows, mappings }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Validation failed.');
      setValidationSummary(data.summary);
      setValidatedRows(data.rows);
      setStep('preview');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Validation failed.');
    } finally {
      setLoading(false);
    }
  };

  const handleInlineFix = (
    rowIndex: number,
    field: 'wasteCode' | 'designation' | 'quantity' | 'unit' | 'generationDate' | 'siteName',
    value: string
  ) => {
    setValidatedRows((prev) =>
      prev.map((row) => {
        if (row.rowIndex !== rowIndex) return row;
        const updatedMapped = { ...row.mapped };
        if (field === 'quantity') {
          const num = Number(value);
          updatedMapped.quantity = Number.isNaN(num) ? 0 : num;
          updatedMapped.quantityTonnes =
            updatedMapped.unit === 'kg' ? updatedMapped.quantity / 1000 : updatedMapped.quantity;
        } else if (field === 'unit') {
          updatedMapped.unit = value === 'kg' ? 'kg' : 'tonnes';
          updatedMapped.quantityTonnes =
            updatedMapped.unit === 'kg' ? updatedMapped.quantity / 1000 : updatedMapped.quantity;
        } else {
          updatedMapped[field] = value;
        }

        const newErrors: string[] = [];
        if (!updatedMapped.wasteCode.trim()) newErrors.push('Missing waste code (EWC)');
        if (!updatedMapped.designation.trim()) newErrors.push('Missing waste designation');
        if (!updatedMapped.siteName.trim()) newErrors.push('Missing industrial site name');
        if (updatedMapped.quantity <= 0) newErrors.push('Invalid quantity');
        if (!/^\d{4}-\d{2}-\d{2}$/.test(updatedMapped.generationDate)) {
          newErrors.push('Use YYYY-MM-DD date format');
        }

        const nextStatus: ValidatedRow['status'] =
          newErrors.length > 0
            ? 'error'
            : row.warnings.some((w) => w.includes('already exists') || w.includes('Duplicate'))
              ? 'duplicate'
              : 'valid';

        return { ...row, mapped: updatedMapped, errors: newErrors, status: nextStatus };
      })
    );
  };

  const liveSummary = {
    detected: validatedRows.length,
    valid: validatedRows.filter((r) => r.status === 'valid').length,
    errors: validatedRows.filter((r) => r.status === 'error').length,
    duplicates: validatedRows.filter((r) => r.status === 'duplicate').length,
  };

  const handleConfirmImport = async () => {
    setError(null);
    setLoading(true);
    try {
      const res = await apiFetch('/api/import/commit', {
        method: 'POST',
        body: JSON.stringify({
          fileName,
          mappings,
          validatedRows,
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Import commit failed.');
      setCommitResult({
        importedCount: data.importedCount,
        skippedDuplicates: data.skippedDuplicates,
        errorCount: data.errorCount,
      });
      setStep('done');
      onImported();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to commit imported records.');
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/45 p-4 backdrop-blur-[1px]">
      <div className="w-full max-w-5xl max-h-[92vh] flex flex-col rounded-xl border border-[#E2E8E5] bg-white shadow-xl overflow-hidden">
        <div className="flex items-center justify-between border-b border-[#E2E8E5] px-6 py-4">
          <div className="flex items-center gap-3">
            <FileSpreadsheet className="h-5 w-5 text-[#176B50]" />
            <div>
              <h2 className="text-lg font-semibold text-[#153D35]">
                Excel & CSV Data Import
              </h2>
              <p className="text-xs text-[#5C706A]">
                Imports into Company Live Data · Never mixes with or overwrites Demonstration records
              </p>
            </div>
          </div>
          <div className="flex items-center gap-3">
            <div className="flex items-center gap-1 rounded-lg bg-[#F7F9F8] p-1 border border-[#E2E8E5]">
              <button
                type="button"
                onClick={() => setTab('wizard')}
                className={`px-3 py-1 text-xs font-medium rounded-md transition-colors ${
                  tab === 'wizard'
                    ? 'bg-white text-[#153D35] shadow-sm'
                    : 'text-[#5C706A] hover:text-[#153D35]'
                }`}
              >
                Import Wizard
              </button>
              <button
                type="button"
                onClick={() => setTab('history')}
                className={`px-3 py-1 text-xs font-medium rounded-md transition-colors ${
                  tab === 'history'
                    ? 'bg-white text-[#153D35] shadow-sm'
                    : 'text-[#5C706A] hover:text-[#153D35]'
                }`}
              >
                History ({importHistory.length})
              </button>
            </div>
            <button
              type="button"
              onClick={onClose}
              className="rounded-lg p-1.5 text-[#5C706A] hover:bg-[#F7F9F8]"
            >
              <X className="h-5 w-5" />
            </button>
          </div>
        </div>

        <div className="flex-1 overflow-y-auto p-6">
          {error && (
            <div className="mb-4 rounded-lg border border-[#E65B50]/30 bg-[#E65B50]/10 px-4 py-2.5 text-sm text-[#B91C1C]">
              {error}
            </div>
          )}

          {tab === 'history' ? (
            <div className="space-y-3">
              {importHistory.length === 0 ? (
                <div className="rounded-lg border border-[#E2E8E5] p-8 text-center text-sm text-[#5C706A]">
                  No spreadsheets have been imported into Company Data yet.
                </div>
              ) : (
                <div className="overflow-x-auto rounded-lg border border-[#E2E8E5]">
                  <table className="w-full text-left text-xs">
                    <thead className="bg-[#F7F9F8] text-[#5C706A] border-b border-[#E2E8E5]">
                      <tr>
                        <th className="py-2.5 px-3 font-medium">File Name</th>
                        <th className="py-2.5 px-3 font-medium">Import Date</th>
                        <th className="py-2.5 px-3 font-medium text-right">Total</th>
                        <th className="py-2.5 px-3 font-medium text-right">Imported</th>
                        <th className="py-2.5 px-3 font-medium text-right">Duplicates</th>
                        <th className="py-2.5 px-3 font-medium text-right">Errors</th>
                        <th className="py-2.5 px-3 font-medium">Status</th>
                        <th className="py-2.5 px-3 font-medium">User</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-[#E2E8E5]">
                      {importHistory.map((h) => (
                        <tr key={h.id} className="hover:bg-[#F7F9F8]">
                          <td className="py-2.5 px-3 font-medium text-[#153D35]">{h.fileName}</td>
                          <td className="py-2.5 px-3 font-mono text-[#5C706A]">{h.importDate}</td>
                          <td className="py-2.5 px-3 font-mono text-right">{h.totalRows}</td>
                          <td className="py-2.5 px-3 font-mono text-right text-[#16A34A] font-medium">
                            {h.importedCount}
                          </td>
                          <td className="py-2.5 px-3 font-mono text-right text-[#F59E0B]">
                            {h.skippedDuplicates}
                          </td>
                          <td className="py-2.5 px-3 font-mono text-right text-[#E65B50]">
                            {h.errorCount}
                          </td>
                          <td className="py-2.5 px-3">
                            <span
                              className={`inline-block px-2 py-0.5 rounded text-[11px] font-medium ${
                                h.status === 'Completed'
                                  ? 'bg-[#16A34A]/10 text-[#16A34A]'
                                  : h.status === 'Partial'
                                    ? 'bg-[#F59E0B]/10 text-[#B45309]'
                                    : 'bg-[#E65B50]/10 text-[#E65B50]'
                              }`}
                            >
                              {h.status}
                            </span>
                          </td>
                          <td className="py-2.5 px-3 text-[#5C706A]">{h.importedByEmail}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </div>
          ) : (
            <div className="space-y-6">
              {/* Step Indicator */}
              <div className="flex items-center gap-4 text-xs border-b border-[#E2E8E5] pb-3">
                {[
                  { id: 'upload', label: '1. Upload Spreadsheet' },
                  { id: 'mapping', label: '2. Column Mapping' },
                  { id: 'preview', label: '3. Validation & Preview' },
                  { id: 'done', label: '4. Import Summary' },
                ].map((s) => (
                  <span
                    key={s.id}
                    className={`font-medium ${
                      step === s.id ? 'text-[#176B50]' : 'text-[#5C706A]'
                    }`}
                  >
                    {s.label}
                  </span>
                ))}
              </div>

              {step === 'upload' && (
                <div className="space-y-4">
                  <div className="flex items-center justify-between">
                    <p className="text-sm text-[#5C706A]">
                      Upload an Excel (.xlsx, .xls) or CSV file containing waste generation, storage, or treatment records.
                    </p>
                    <button
                      type="button"
                      onClick={handleDownloadTemplate}
                      className="inline-flex items-center gap-1.5 rounded-lg border border-[#D4DFDA] px-3 py-1.5 text-xs font-medium text-[#153D35] hover:bg-[#F7F9F8] whitespace-nowrap shrink-0"
                    >
                      <Download className="h-3.5 w-3.5" />
                      Download Sample Template
                    </button>
                  </div>

                  <label
                    onDragOver={(e) => {
                      e.preventDefault();
                      setDragOver(true);
                    }}
                    onDragLeave={() => setDragOver(false)}
                    onDrop={(e) => {
                      e.preventDefault();
                      setDragOver(false);
                      const f = e.dataTransfer.files?.[0];
                      if (f) handleFileAnalyze(f);
                    }}
                    className={`flex flex-col items-center justify-center rounded-xl border-2 border-dashed p-12 text-center cursor-pointer transition-colors ${
                      dragOver
                        ? 'border-[#176B50] bg-[#176B50]/5'
                        : 'border-[#D4DFDA] bg-[#F7F9F8] hover:border-[#176B50]/60'
                    }`}
                  >
                    <Upload className="h-8 w-8 text-[#176B50] mb-3" />
                    <span className="text-sm font-semibold text-[#153D35]">
                      {loading
                        ? 'Parsing workbook & analyzing column headers...'
                        : 'Drag and drop XLSX, XLS, or CSV file here'}
                    </span>
                    <span className="text-xs text-[#5C706A] mt-1">
                      Or click to select from your computer · Automatic column detection enabled
                    </span>
                    <input
                      type="file"
                      accept=".xlsx,.xls,.csv"
                      className="hidden"
                      onChange={(e) => {
                        const f = e.target.files?.[0];
                        if (f) handleFileAnalyze(f);
                        e.target.value = '';
                      }}
                    />
                  </label>
                </div>
              )}

              {step === 'mapping' && (
                <div className="space-y-4">
                  <div className="flex flex-wrap items-center justify-between gap-3">
                    <div>
                      <h3 className="text-sm font-semibold text-[#153D35]">
                        Map Columns for {fileName} ({rawRows.length} rows detected)
                      </h3>
                      <p className="text-xs text-[#5C706A] flex items-center gap-1.5 mt-0.5">
                        {usedGemini && <Sparkles className="h-3.5 w-3.5 text-[#176B50]" />}
                        {usedGemini
                          ? 'AI-assisted header matching applied. Review or adjust mappings below.'
                          : 'Automatic header matching applied. Adjust any unmapped columns below.'}
                      </p>
                    </div>
                  </div>

                  <div className="overflow-x-auto rounded-lg border border-[#E2E8E5]">
                    <table className="w-full text-left text-xs">
                      <thead className="bg-[#F7F9F8] text-[#5C706A] border-b border-[#E2E8E5]">
                        <tr>
                          <th className="py-2.5 px-3 font-medium">Spreadsheet Column</th>
                          <th className="py-2.5 px-3 font-medium">Sample Value (Row 1)</th>
                          <th className="py-2.5 px-3 font-medium">WasteTrack Field</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-[#E2E8E5]">
                        {headers.map((h) => (
                          <tr key={h}>
                            <td className="py-2.5 px-3 font-medium text-[#153D35]">{h}</td>
                            <td className="py-2.5 px-3 font-mono text-[#5C706A] max-w-[220px] truncate">
                              {String(rawRows[0]?.[h] ?? '—')}
                            </td>
                            <td className="py-2.5 px-3">
                              <select
                                value={mappings[h] || ''}
                                onChange={(e) =>
                                  setMappings((prev) => ({ ...prev, [h]: e.target.value }))
                                }
                                className="w-full max-w-xs rounded-lg border border-[#D4DFDA] px-2.5 py-1.5 text-xs bg-white focus:border-[#176B50] focus:outline-none"
                              >
                                {TARGET_FIELDS.map((tf) => (
                                  <option key={tf.key} value={tf.key}>
                                    {tf.label}
                                  </option>
                                ))}
                              </select>
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>

                  <div className="flex items-center justify-between pt-2">
                    <button
                      type="button"
                      onClick={resetWizard}
                      className="rounded-lg border border-[#D4DFDA] px-4 py-2 text-xs font-medium text-[#153D35] hover:bg-[#F7F9F8]"
                    >
                      Back
                    </button>
                    <button
                      type="button"
                      disabled={loading}
                      onClick={handleValidate}
                      className="rounded-lg bg-[#176B50] px-5 py-2 text-xs font-medium text-white hover:bg-[#153D35] disabled:opacity-60"
                    >
                      {loading ? 'Validating rows...' : 'Validate & Preview Import'}
                    </button>
                  </div>
                </div>
              )}

              {step === 'preview' && (
                <div className="space-y-4">
                  <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                    <div className="rounded-lg border border-[#E2E8E5] bg-[#F7F9F8] p-3">
                      <div className="text-xs text-[#5C706A]">Detected Rows</div>
                      <div className="text-xl font-semibold font-mono text-[#153D35]">
                        {liveSummary.detected || validationSummary.detected}
                      </div>
                    </div>
                    <div className="rounded-lg border border-[#16A34A]/25 bg-[#16A34A]/5 p-3">
                      <div className="text-xs text-[#16A34A]">Valid & Ready</div>
                      <div className="text-xl font-semibold font-mono text-[#16A34A]">
                        {liveSummary.valid}
                      </div>
                    </div>
                    <div className="rounded-lg border border-[#F59E0B]/25 bg-[#F59E0B]/5 p-3">
                      <div className="text-xs text-[#B45309]">Skipped Duplicates</div>
                      <div className="text-xl font-semibold font-mono text-[#B45309]">
                        {liveSummary.duplicates}
                      </div>
                    </div>
                    <div className="rounded-lg border border-[#E65B50]/25 bg-[#E65B50]/5 p-3">
                      <div className="text-xs text-[#E65B50]">Validation Errors</div>
                      <div className="text-xl font-semibold font-mono text-[#E65B50]">
                        {liveSummary.errors}
                      </div>
                    </div>
                  </div>

                  <p className="text-xs text-[#5C706A]">
                    Edit highlighted cells inline to fix missing waste codes, invalid quantities, or dates before confirming import. Duplicate references are skipped automatically and never overwrite existing records.
                  </p>

                  <div className="overflow-x-auto max-h-80 rounded-lg border border-[#E2E8E5]">
                    <table className="w-full text-left text-xs">
                      <thead className="sticky top-0 bg-[#F7F9F8] text-[#5C706A] border-b border-[#E2E8E5]">
                        <tr>
                          <th className="py-2 px-2 font-medium">#</th>
                          <th className="py-2 px-2 font-medium">Status</th>
                          <th className="py-2 px-2 font-medium">Reference</th>
                          <th className="py-2 px-2 font-medium">EWC Code</th>
                          <th className="py-2 px-2 font-medium">Designation</th>
                          <th className="py-2 px-2 font-medium">Qty</th>
                          <th className="py-2 px-2 font-medium">Unit</th>
                          <th className="py-2 px-2 font-medium">Date</th>
                          <th className="py-2 px-2 font-medium">Site</th>
                          <th className="py-2 px-2 font-medium">Issues / Notes</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-[#E2E8E5]">
                        {validatedRows.map((r) => (
                          <tr key={r.rowIndex} className="hover:bg-[#F7F9F8]">
                            <td className="py-2 px-2 font-mono text-[#5C706A]">{r.rowIndex}</td>
                            <td className="py-2 px-2">
                              {r.status === 'valid' && (
                                <span className="text-[#16A34A] font-medium">Valid</span>
                              )}
                              {r.status === 'duplicate' && (
                                <span className="text-[#B45309] font-medium">Duplicate</span>
                              )}
                              {r.status === 'error' && (
                                <span className="text-[#E65B50] font-medium">Error</span>
                              )}
                            </td>
                            <td className="py-2 px-2 font-mono text-[#153D35]">{r.mapped.reference}</td>
                            <td className="py-2 px-2">
                              <input
                                type="text"
                                value={r.mapped.wasteCode}
                                onChange={(e) =>
                                  handleInlineFix(r.rowIndex, 'wasteCode', e.target.value)
                                }
                                className="w-24 rounded border border-[#D4DFDA] px-1.5 py-1 font-mono text-xs bg-white"
                              />
                            </td>
                            <td className="py-2 px-2">
                              <input
                                type="text"
                                value={r.mapped.designation}
                                onChange={(e) =>
                                  handleInlineFix(r.rowIndex, 'designation', e.target.value)
                                }
                                className="w-40 rounded border border-[#D4DFDA] px-1.5 py-1 text-xs bg-white"
                              />
                            </td>
                            <td className="py-2 px-2">
                              <input
                                type="number"
                                step="0.01"
                                value={r.mapped.quantity}
                                onChange={(e) =>
                                  handleInlineFix(r.rowIndex, 'quantity', e.target.value)
                                }
                                className="w-20 rounded border border-[#D4DFDA] px-1.5 py-1 font-mono text-xs bg-white"
                              />
                            </td>
                            <td className="py-2 px-2">
                              <select
                                value={r.mapped.unit}
                                onChange={(e) =>
                                  handleInlineFix(r.rowIndex, 'unit', e.target.value)
                                }
                                className="rounded border border-[#D4DFDA] px-1.5 py-1 text-xs bg-white"
                              >
                                <option value="tonnes">tonnes</option>
                                <option value="kg">kg</option>
                              </select>
                            </td>
                            <td className="py-2 px-2">
                              <input
                                type="text"
                                value={r.mapped.generationDate}
                                onChange={(e) =>
                                  handleInlineFix(r.rowIndex, 'generationDate', e.target.value)
                                }
                                className="w-24 rounded border border-[#D4DFDA] px-1.5 py-1 font-mono text-xs bg-white"
                              />
                            </td>
                            <td className="py-2 px-2">
                              <input
                                type="text"
                                value={r.mapped.siteName}
                                onChange={(e) =>
                                  handleInlineFix(r.rowIndex, 'siteName', e.target.value)
                                }
                                className="w-32 rounded border border-[#D4DFDA] px-1.5 py-1 text-xs bg-white"
                              />
                            </td>
                            <td className="py-2 px-2 max-w-[200px]">
                              {r.errors.length > 0 ? (
                                <span className="text-[#E65B50] flex items-start gap-1">
                                  <AlertTriangle className="h-3.5 w-3.5 shrink-0 mt-0.5" />
                                  {r.errors.join('; ')}
                                </span>
                              ) : r.warnings.length > 0 ? (
                                <span className="text-[#B45309]">{r.warnings.join('; ')}</span>
                              ) : (
                                <span className="text-[#16A34A]">Ready</span>
                              )}
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>

                  <div className="flex items-center justify-between pt-2">
                    <button
                      type="button"
                      onClick={() => setStep('mapping')}
                      className="rounded-lg border border-[#D4DFDA] px-4 py-2 text-xs font-medium text-[#153D35] hover:bg-[#F7F9F8]"
                    >
                      Adjust Mapping
                    </button>
                    <button
                      type="button"
                      disabled={loading || liveSummary.valid === 0}
                      onClick={handleConfirmImport}
                      className="rounded-lg bg-[#176B50] px-5 py-2 text-xs font-medium text-white hover:bg-[#153D35] disabled:opacity-60"
                    >
                      {loading
                        ? 'Importing into Company Data...'
                        : `Confirm Import (${liveSummary.valid} valid records)`}
                    </button>
                  </div>
                </div>
              )}

              {step === 'done' && commitResult && (
                <div className="rounded-xl border border-[#16A34A]/30 bg-[#16A34A]/5 p-8 text-center space-y-3">
                  <CheckCircle2 className="h-10 w-10 text-[#16A34A] mx-auto" />
                  <h3 className="text-base font-semibold text-[#153D35]">
                    Import Completed in Company Live Data
                  </h3>
                  <p className="text-sm text-[#5C706A]">
                    <span className="font-mono font-semibold text-[#16A34A]">
                      {commitResult.importedCount}
                    </span>{' '}
                    records imported ·{' '}
                    <span className="font-mono">{commitResult.skippedDuplicates}</span> duplicates skipped ·{' '}
                    <span className="font-mono">{commitResult.errorCount}</span> error rows excluded.
                  </p>
                  <div className="pt-2 flex items-center justify-center gap-3">
                    <button
                      type="button"
                      onClick={resetWizard}
                      className="rounded-lg border border-[#D4DFDA] bg-white px-4 py-2 text-xs font-medium text-[#153D35] hover:bg-[#F7F9F8]"
                    >
                      Import Another File
                    </button>
                    <button
                      type="button"
                      onClick={onClose}
                      className="rounded-lg bg-[#176B50] px-5 py-2 text-xs font-medium text-white hover:bg-[#153D35]"
                    >
                      View Company Data
                    </button>
                  </div>
                </div>
              )}
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
