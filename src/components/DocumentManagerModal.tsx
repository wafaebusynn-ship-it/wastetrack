import React, { useMemo, useState } from 'react';
import {
  CheckCircle2,
  Download,
  Eye,
  FileText,
  History,
  Trash2,
  Upload,
  X,
  AlertTriangle,
} from 'lucide-react';
import { useAuth } from '../context/AuthContext.tsx';
import { DocumentItem, WorkspaceMode } from '../types/wastetrack.ts';

interface DocumentManagerModalProps {
  open: boolean;
  onClose: () => void;
  onUpdated: () => void;
  mode: WorkspaceMode;
  entityType: 'treatment' | 'waste' | 'provider' | 'contract';
  entityId: number;
  title: string;
  subtitle?: string;
  classification?: string;
  documents: DocumentItem[];
}

const TREATMENT_MANDATORY = [
  'BSD / Trackdéchets',
  'Weighing ticket',
  'Waste reception confirmation',
  'Final treatment/recovery certificate',
];

const TREATMENT_RECOMMENDED = [
  'Collection/removal receipt',
  'Provider invoice',
  'Supporting photo / other',
];

const GENERAL_DOC_TYPES = [
  'Contract document',
  'Provider qualification',
  'BSD / Trackdéchets',
  'Provider invoice',
  'Supporting photo / other',
];

export const DocumentManagerModal: React.FC<DocumentManagerModalProps> = ({
  open,
  onClose,
  onUpdated,
  mode,
  entityType,
  entityId,
  title,
  subtitle,
  classification = 'Non-Hazardous',
  documents,
}) => {
  const { apiFetch } = useAuth();
  const [selectedType, setSelectedType] = useState(
    entityType === 'treatment' ? 'Weighing ticket' : GENERAL_DOC_TYPES[0]
  );
  const [documentRef, setDocumentRef] = useState('');
  const [dragOver, setDragOver] = useState(false);
  const [uploading, setUploading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [previewDoc, setPreviewDoc] = useState<{
    fileName: string;
    mimeType: string;
    contentUrl?: string;
    textContent?: string;
  } | null>(null);
  const [replacingParentId, setReplacingParentId] = useState<number | null>(null);

  const entityDocs = useMemo(
    () => documents.filter((d) => d.entityType === entityType && d.entityId === entityId),
    [documents, entityType, entityId]
  );

  const mandatoryChecklist = useMemo(() => {
    if (entityType !== 'treatment') return [];
    const req =
      classification === 'Hazardous'
        ? TREATMENT_MANDATORY
        : TREATMENT_MANDATORY.filter((t) => t !== 'BSD / Trackdéchets');
    const present = new Set(entityDocs.map((d) => d.documentType));
    return req.map((docType) => ({
      docType,
      present: present.has(docType),
    }));
  }, [entityType, classification, entityDocs]);

  if (!open) return null;

  const isMandatoryType = (docType: string) => {
    if (entityType !== 'treatment') return docType === 'Contract document';
    if (docType === 'BSD / Trackdéchets') return classification === 'Hazardous';
    return TREATMENT_MANDATORY.includes(docType);
  };

  const handleUploadFile = async (file: File) => {
    setError(null);
    setUploading(true);
    try {
      const formData = new FormData();
      formData.append('file', file);
      formData.append('entityType', entityType);
      formData.append('entityId', String(entityId));
      formData.append('documentType', selectedType);
      formData.append('isMandatory', String(isMandatoryType(selectedType)));
      formData.append('documentRef', documentRef.trim());
      formData.append('mode', mode);
      if (replacingParentId) {
        formData.append('parentDocId', String(replacingParentId));
      }

      const res = await apiFetch('/api/documents/upload', {
        method: 'POST',
        body: formData,
      });

      if (!res.ok) {
        const data = await res.json().catch(() => ({}));
        throw new Error(data.error || 'Upload failed.');
      }

      setDocumentRef('');
      setReplacingParentId(null);
      onUpdated();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Upload failed.');
    } finally {
      setUploading(false);
    }
  };

  const handleDownload = async (doc: DocumentItem) => {
    const res = await apiFetch(`/api/documents/${doc.id}/download`);
    if (!res.ok) return;
    const blob = await res.blob();
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = doc.fileName;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
  };

  const handlePreview = async (doc: DocumentItem) => {
    const res = await apiFetch(`/api/documents/${doc.id}/preview`);
    if (!res.ok) return;
    const data = await res.json();
    const binary = atob(data.fileDataBase64);
    const bytes = new Uint8Array(binary.length);
    for (let i = 0; i < binary.length; i++) bytes[i] = binary.charCodeAt(i);

    if (data.mimeType.startsWith('text/')) {
      const text = new TextDecoder().decode(bytes);
      setPreviewDoc({ fileName: data.fileName, mimeType: data.mimeType, textContent: text });
    } else {
      const blob = new Blob([bytes], { type: data.mimeType });
      const url = URL.createObjectURL(blob);
      setPreviewDoc({ fileName: data.fileName, mimeType: data.mimeType, contentUrl: url });
    }
  };

  const handleDelete = async (id: number) => {
    const res = await apiFetch(`/api/documents/${id}`, { method: 'DELETE' });
    if (res.ok) onUpdated();
  };

  const mandatoryDone = mandatoryChecklist.filter((c) => c.present).length;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4 backdrop-blur-[1px]">
      <div className="w-full max-w-4xl max-h-[90vh] overflow-y-auto rounded-xl border border-[#E2E8E5] bg-white shadow-xl">
        <div className="sticky top-0 z-10 flex items-center justify-between border-b border-[#E2E8E5] bg-white px-6 py-4">
          <div>
            <h2 className="text-lg font-semibold text-[#153D35]">{title}</h2>
            {subtitle && <p className="text-xs text-[#5C706A]">{subtitle}</p>}
          </div>
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg p-1.5 text-[#5C706A] hover:bg-[#F7F9F8]"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <div className="p-6 space-y-6">
          {error && (
            <div className="rounded-lg border border-[#E65B50]/30 bg-[#E65B50]/10 px-4 py-2.5 text-sm text-[#B91C1C]">
              {error}
            </div>
          )}

          {mandatoryChecklist.length > 0 && (
            <div className="rounded-xl border border-[#E2E8E5] bg-[#F7F9F8] p-4">
              <div className="flex items-center justify-between mb-3">
                <span className="text-xs font-semibold text-[#153D35]">
                  Mandatory Compliance Confirmations ({mandatoryDone}/{mandatoryChecklist.length})
                </span>
                <span className="text-xs font-mono text-[#5C706A]">
                  {mandatoryDone === mandatoryChecklist.length
                    ? 'All mandatory records verified'
                    : 'Incomplete — mandatory confirmations required'}
                </span>
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                {mandatoryChecklist.map((item) => (
                  <div
                    key={item.docType}
                    className="flex items-center justify-between rounded-lg border border-[#E2E8E5] bg-white px-3 py-2 text-xs"
                  >
                    <span className="text-[#153D35] font-medium">{item.docType}</span>
                    {item.present ? (
                      <span className="inline-flex items-center gap-1 text-[#16A34A] font-medium">
                        <CheckCircle2 className="h-3.5 w-3.5" />
                        Uploaded
                      </span>
                    ) : (
                      <span className="inline-flex items-center gap-1 text-[#E65B50] font-medium">
                        <AlertTriangle className="h-3.5 w-3.5" />
                        Mandatory Missing
                      </span>
                    )}
                  </div>
                ))}
              </div>
            </div>
          )}

          {/* Upload Zone */}
          <div className="rounded-xl border border-[#E2E8E5] p-4 space-y-4">
            <div className="flex flex-col sm:flex-row gap-3">
              <div className="flex-1">
                <label className="block text-xs font-medium text-[#5C706A] mb-1">
                  Document Category {replacingParentId ? '(Uploading New Version)' : ''}
                </label>
                <select
                  value={selectedType}
                  onChange={(e) => setSelectedType(e.target.value)}
                  className="w-full rounded-lg border border-[#D4DFDA] px-3 py-2 text-sm bg-white focus:border-[#176B50] focus:outline-none"
                >
                  {entityType === 'treatment' ? (
                    <>
                      <optgroup label="Mandatory Compliance Documents">
                        {TREATMENT_MANDATORY.map((t) => (
                          <option key={t} value={t}>
                            {t} (Mandatory)
                          </option>
                        ))}
                      </optgroup>
                      <optgroup label="Recommended Supporting Documents">
                        {TREATMENT_RECOMMENDED.map((t) => (
                          <option key={t} value={t}>
                            {t} (Recommended)
                          </option>
                        ))}
                      </optgroup>
                    </>
                  ) : (
                    GENERAL_DOC_TYPES.map((t) => (
                      <option key={t} value={t}>
                        {t}
                      </option>
                    ))
                  )}
                </select>
              </div>
              <div className="sm:w-56">
                <label className="block text-xs font-medium text-[#5C706A] mb-1">
                  Document Reference
                </label>
                <input
                  type="text"
                  value={documentRef}
                  onChange={(e) => setDocumentRef(e.target.value)}
                  placeholder="e.g. WT-2026-441"
                  className="w-full rounded-lg border border-[#D4DFDA] px-3 py-2 text-sm font-mono focus:border-[#176B50] focus:outline-none"
                />
              </div>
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
                if (f) handleUploadFile(f);
              }}
              className={`flex flex-col items-center justify-center rounded-lg border-2 border-dashed p-6 text-center cursor-pointer transition-colors ${
                dragOver
                  ? 'border-[#176B50] bg-[#176B50]/5'
                  : 'border-[#D4DFDA] hover:border-[#176B50]/60 bg-[#F7F9F8]'
              }`}
            >
              <Upload className="h-6 w-6 text-[#176B50] mb-2" />
              <span className="text-sm font-medium text-[#153D35]">
                {uploading
                  ? 'Uploading & indexing document...'
                  : 'Drop PDF, Excel, Word, or image here, or click to browse'}
              </span>
              <span className="text-xs text-[#5C706A] mt-1">
                Supports PDF, XLSX, XLS, DOCX, PNG, JPG, TXT (max 10 MB)
              </span>
              <input
                type="file"
                accept=".pdf,.xlsx,.xls,.csv,.doc,.docx,.png,.jpg,.jpeg,.txt"
                className="hidden"
                onChange={(e) => {
                  const f = e.target.files?.[0];
                  if (f) handleUploadFile(f);
                  e.target.value = '';
                }}
              />
            </label>
          </div>

          {/* Document Repository & Version History */}
          <div>
            <h3 className="text-sm font-semibold text-[#153D35] mb-3">
              Attached Documents & Version History ({entityDocs.length})
            </h3>
            {entityDocs.length === 0 ? (
              <div className="rounded-lg border border-[#E2E8E5] p-6 text-center text-sm text-[#5C706A]">
                No compliance documents attached yet. Upload mandatory certificates or receipts above.
              </div>
            ) : (
              <div className="overflow-x-auto rounded-lg border border-[#E2E8E5]">
                <table className="w-full text-left text-xs">
                  <thead className="bg-[#F7F9F8] text-[#5C706A] border-b border-[#E2E8E5]">
                    <tr>
                      <th className="py-2.5 px-3 font-medium">Document Type</th>
                      <th className="py-2.5 px-3 font-medium">Reference</th>
                      <th className="py-2.5 px-3 font-medium">File Name</th>
                      <th className="py-2.5 px-3 font-medium">Version</th>
                      <th className="py-2.5 px-3 font-medium">Uploaded</th>
                      <th className="py-2.5 px-3 font-medium text-right">Actions</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#E2E8E5]">
                    {entityDocs.map((doc) => (
                      <tr key={doc.id} className="hover:bg-[#F7F9F8]">
                        <td className="py-2.5 px-3">
                          <div className="flex items-center gap-2">
                            <FileText className="h-3.5 w-3.5 text-[#176B50] shrink-0" />
                            <div>
                              <div className="font-medium text-[#153D35]">{doc.documentType}</div>
                              <div className="text-[11px] text-[#5C706A]">
                                {doc.isMandatory ? 'Mandatory' : 'Supporting'}
                              </div>
                            </div>
                          </div>
                        </td>
                        <td className="py-2.5 px-3 font-mono text-[#153D35]">{doc.documentRef}</td>
                        <td className="py-2.5 px-3 text-[#153D35] max-w-[200px] truncate">
                          {doc.fileName}
                        </td>
                        <td className="py-2.5 px-3 font-mono text-[#5C706A]">v{doc.version}</td>
                        <td className="py-2.5 px-3 font-mono text-[#5C706A]">{doc.uploadDate}</td>
                        <td className="py-2.5 px-3 text-right">
                          <div className="inline-flex items-center gap-1">
                            <button
                              type="button"
                              onClick={() => handlePreview(doc)}
                              title="Preview"
                              className="p-1.5 rounded hover:bg-[#E7EFEA] text-[#153D35]"
                            >
                              <Eye className="h-3.5 w-3.5" />
                            </button>
                            <button
                              type="button"
                              onClick={() => handleDownload(doc)}
                              title="Download"
                              className="p-1.5 rounded hover:bg-[#E7EFEA] text-[#153D35]"
                            >
                              <Download className="h-3.5 w-3.5" />
                            </button>
                            <button
                              type="button"
                              onClick={() => {
                                setSelectedType(doc.documentType);
                                setReplacingParentId(doc.id);
                              }}
                              title="Upload New Version"
                              className="p-1.5 rounded hover:bg-[#E7EFEA] text-[#3B82F6]"
                            >
                              <History className="h-3.5 w-3.5" />
                            </button>
                            <button
                              type="button"
                              onClick={() => handleDelete(doc.id)}
                              title="Delete"
                              className="p-1.5 rounded hover:bg-[#E65B50]/10 text-[#E65B50]"
                            >
                              <Trash2 className="h-3.5 w-3.5" />
                            </button>
                          </div>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>

          {previewDoc && (
            <div className="rounded-xl border border-[#176B50]/30 bg-[#F7F9F8] p-4">
              <div className="flex items-center justify-between mb-2">
                <span className="text-xs font-semibold text-[#153D35]">
                  Preview: {previewDoc.fileName}
                </span>
                <button
                  type="button"
                  onClick={() => {
                    if (previewDoc.contentUrl) URL.revokeObjectURL(previewDoc.contentUrl);
                    setPreviewDoc(null);
                  }}
                  className="text-xs text-[#5C706A] hover:text-[#153D35]"
                >
                  Close Preview
                </button>
              </div>
              {previewDoc.textContent ? (
                <pre className="max-h-48 overflow-auto rounded-lg bg-white p-3 text-xs font-mono text-[#153D35] border border-[#E2E8E5] whitespace-pre-wrap">
                  {previewDoc.textContent}
                </pre>
              ) : previewDoc.mimeType.startsWith('image/') && previewDoc.contentUrl ? (
                <img
                  src={previewDoc.contentUrl}
                  alt={previewDoc.fileName}
                  className="max-h-64 rounded-lg border border-[#E2E8E5] mx-auto"
                />
              ) : previewDoc.mimeType === 'application/pdf' && previewDoc.contentUrl ? (
                <iframe
                  src={previewDoc.contentUrl}
                  title={previewDoc.fileName}
                  className="w-full h-64 rounded-lg border border-[#E2E8E5] bg-white"
                />
              ) : (
                <p className="text-xs text-[#5C706A]">
                  Inline preview is unavailable for {previewDoc.mimeType}. Use Download to open locally.
                </p>
              )}
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
