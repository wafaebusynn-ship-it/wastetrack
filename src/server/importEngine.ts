import * as XLSX from 'xlsx';
import { GoogleGenAI, Type } from '@google/genai';

export const TARGET_IMPORT_FIELDS = [
  { key: 'reference', label: 'Unique Reference', required: false },
  { key: 'wasteCode', label: 'Waste Code (EWC)', required: true },
  { key: 'designation', label: 'Designation / Description', required: true },
  { key: 'classification', label: 'Classification (Hazardous/Non-Hazardous)', required: true },
  { key: 'category', label: 'Waste Category', required: false },
  { key: 'quantity', label: 'Quantity', required: true },
  { key: 'unit', label: 'Unit (tonnes/kg)', required: true },
  { key: 'generationDate', label: 'Generation Date', required: true },
  { key: 'siteName', label: 'Site Name', required: true },
  { key: 'storageLocation', label: 'Storage Zone / Location', required: false },
  { key: 'treatmentDestination', label: 'Treatment Destination', required: false },
  { key: 'providerName', label: 'Provider Name', required: false },
  { key: 'bsdReference', label: 'BSD Reference', required: false },
  { key: 'treatmentStatus', label: 'Treatment Status', required: false },
  { key: 'treatmentType', label: 'Treatment Type', required: false },
  { key: 'treatmentCost', label: 'Treatment Cost (€)', required: false },
  { key: 'transportCost', label: 'Transport Cost (€)', required: false },
  { key: 'salesRevenue', label: 'Sales Revenue (€)', required: false },
  { key: 'comments', label: 'Comments / Notes', required: false },
] as const;

export type TargetImportFieldKey = (typeof TARGET_IMPORT_FIELDS)[number]['key'];

const HEADER_SYNONYMS: Record<TargetImportFieldKey, string[]> = {
  reference: ['reference', 'ref', 'waste_ref', 'id', 'record_id', 'lot', 'batch'],
  wasteCode: ['waste_code', 'ewc', 'code', 'ced', 'code_dechet', 'nomenclature', 'ewc_code'],
  designation: ['designation', 'description', 'name', 'waste_name', 'libelle', 'intitule', 'material'],
  classification: ['classification', 'class', 'hazard', 'hazardous', 'danger', 'type_dechet', 'dangerosite'],
  category: ['category', 'stream', 'family', 'famille', 'group'],
  quantity: ['quantity', 'qty', 'weight', 'tonnage', 'mass', 'quantite', 'poids', 'amount'],
  unit: ['unit', 'uom', 'unite', 'measure'],
  generationDate: ['generation_date', 'date', 'created_date', 'pickup_date', 'date_production', 'collection_date'],
  siteName: ['site', 'site_name', 'plant', 'facility', 'location_site', 'usine', 'etablissement'],
  storageLocation: ['storage_location', 'storage', 'zone', 'storage_zone', 'bay', 'entreposage'],
  treatmentDestination: ['treatment_destination', 'destination', 'facility_dest', 'filiere', 'exutoire'],
  providerName: ['provider', 'provider_name', 'contractor', 'vendor', 'prestataire', 'collecteur'],
  bsdReference: ['bsd', 'bsd_reference', 'bsd_ref', 'trackdechets', 'manifest', 'bordereau'],
  treatmentStatus: ['status', 'treatment_status', 'state', 'statut'],
  treatmentType: ['treatment_type', 'treatment', 'recovery_method', 'traitement', 'valorisation'],
  treatmentCost: ['treatment_cost', 'cost', 'disposal_cost', 'cout_traitement'],
  transportCost: ['transport_cost', 'freight', 'logistics_cost', 'cout_transport'],
  salesRevenue: ['sales_revenue', 'revenue', 'rebate', 'income', 'recette', 'valorisation_eur'],
  comments: ['comments', 'notes', 'remarks', 'commentaire'],
};

function normalizeHeader(h: string): string {
  return h
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-z0-9]+/g, '_')
    .replace(/^_|_$/g, '');
}

export function deterministicSuggestMappings(
  headers: string[]
): Record<string, TargetImportFieldKey | ''> {
  const mapping: Record<string, TargetImportFieldKey | ''> = {};
  const usedTargets = new Set<string>();

  for (const header of headers) {
    const norm = normalizeHeader(header);
    let bestTarget: TargetImportFieldKey | '' = '';
    let bestScore = 0;

    for (const [targetKey, synonyms] of Object.entries(HEADER_SYNONYMS)) {
      if (usedTargets.has(targetKey)) continue;
      for (const syn of synonyms) {
        if (norm === syn) {
          bestScore = 100;
          bestTarget = targetKey as TargetImportFieldKey;
          break;
        }
        if (norm.includes(syn) || syn.includes(norm)) {
          const score = 70;
          if (score > bestScore) {
            bestScore = score;
            bestTarget = targetKey as TargetImportFieldKey;
          }
        }
      }
      if (bestScore === 100) break;
    }

    if (bestTarget && bestScore >= 70) {
      mapping[header] = bestTarget;
      usedTargets.add(bestTarget);
    } else {
      mapping[header] = '';
    }
  }

  return mapping;
}

export async function aiAssistedSuggestMappings(
  headers: string[],
  sampleRows: Array<Record<string, unknown>>
): Promise<{
  mappings: Record<string, string>;
  usedGemini: boolean;
}> {
  const baseMappings = deterministicSuggestMappings(headers);
  const unmappedHeaders = headers.filter((h) => !baseMappings[h]);

  if (unmappedHeaders.length === 0 || !process.env.GEMINI_API_KEY) {
    return { mappings: baseMappings, usedGemini: false };
  }

  try {
    const ai = new GoogleGenAI({
      apiKey: process.env.GEMINI_API_KEY,
      httpOptions: {
        headers: {
          'User-Agent': 'aistudio-build',
        },
      },
    });

    const targetList = TARGET_IMPORT_FIELDS.map((f) => `${f.key} (${f.label})`).join(', ');
    const prompt = `Map these spreadsheet columns to WasteTrack database fields.
Columns: ${JSON.stringify(headers)}
Sample rows: ${JSON.stringify(sampleRows.slice(0, 3))}
Available target field keys: ${targetList}
Already mapped: ${JSON.stringify(baseMappings)}
Return mappings for each column header to either one of the exact target field keys or empty string "" if unrelated.`;

    const response = await ai.models.generateContent({
      model: 'gemini-4-hydrogen',
      contents: prompt,
      config: {
        responseMimeType: 'application/json',
        responseSchema: {
          type: Type.ARRAY,
          items: {
            type: Type.OBJECT,
            properties: {
              header: { type: Type.STRING },
              targetField: { type: Type.STRING },
            },
          },
        },
      },
    });

    const text = (response.text ?? '[]').trim();
    const parsed = JSON.parse(text) as Array<{ header: string; targetField: string }>;
    const validKeys = new Set<string>(TARGET_IMPORT_FIELDS.map((f) => f.key));
    const used = new Set<string>(Object.values(baseMappings).filter((v): v is TargetImportFieldKey => Boolean(v)));
    const merged: Record<string, string> = { ...baseMappings };

    for (const item of parsed) {
      if (
        headers.includes(item.header) &&
        !merged[item.header] &&
        validKeys.has(item.targetField) &&
        !used.has(item.targetField)
      ) {
        merged[item.header] = item.targetField;
        used.add(item.targetField);
      }
    }
    return { mappings: merged, usedGemini: true };
  } catch (err) {
    console.warn('Gemini column mapping fallback to deterministic:', err);
    return { mappings: baseMappings, usedGemini: false };
  }
}

export function parseSpreadsheetBuffer(buffer: Buffer, fileName: string) {
  const workbook = XLSX.read(buffer, { type: 'buffer', cellDates: true });
  const sheetName = workbook.SheetNames[0];
  if (!sheetName) {
    throw new Error('Spreadsheet contains no sheets.');
  }
  const sheet = workbook.Sheets[sheetName];
  const rawRows = XLSX.utils.sheet_to_json<Record<string, unknown>>(sheet, {
    defval: '',
    raw: false,
  });

  if (rawRows.length === 0) {
    throw new Error(`No data rows found in ${fileName}.`);
  }

  const headers = Object.keys(rawRows[0]);
  return {
    sheetName,
    headers,
    rows: rawRows,
  };
}

export interface ValidatedImportRow {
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

function parseFlexibleDate(val: unknown): string | null {
  if (!val) return null;
  if (val instanceof Date && !Number.isNaN(val.getTime())) {
    return val.toISOString().slice(0, 10);
  }
  const s = String(val).trim();
  if (!s) return null;

  // YYYY-MM-DD
  if (/^\d{4}-\d{2}-\d{2}$/.test(s)) {
    const d = new Date(s);
    return Number.isNaN(d.getTime()) ? null : s;
  }

  // DD/MM/YYYY or DD-MM-YYYY
  const dmy = s.match(/^(\d{1,2})[/-](\d{1,2})[/-](\d{4})$/);
  if (dmy) {
    const day = dmy[1].padStart(2, '0');
    const month = dmy[2].padStart(2, '0');
    const year = dmy[3];
    const iso = `${year}-${month}-${day}`;
    const d = new Date(iso);
    if (!Number.isNaN(d.getTime()) && Number(month) >= 1 && Number(month) <= 12) {
      return iso;
    }
  }

  const parsed = new Date(s);
  if (!Number.isNaN(parsed.getTime())) {
    return parsed.toISOString().slice(0, 10);
  }
  return null;
}

function normalizeUnit(rawUnit: unknown): { unit: 'tonnes' | 'kg' | null; warning?: string } {
  const s = String(rawUnit ?? '').trim().toLowerCase();
  if (!s || s === 't' || s === 'ton' || s === 'tons' || s === 'tonne' || s === 'tonnes' || s === 'mt') {
    if (!s) return { unit: 'tonnes', warning: 'Missing unit defaulted to tonnes' };
    if (s !== 'tonnes') return { unit: 'tonnes', warning: `Normalized unit "${s}" -> "tonnes"` };
    return { unit: 'tonnes' };
  }
  if (s === 'kg' || s === 'kgs' || s === 'kilogram' || s === 'kilograms') {
    if (s !== 'kg') return { unit: 'kg', warning: `Normalized unit "${s}" -> "kg"` };
    return { unit: 'kg' };
  }
  return { unit: null };
}

function normalizeClassification(
  rawClass: unknown,
  wasteCode: string
): 'Hazardous' | 'Non-Hazardous' | null {
  const s = String(rawClass ?? '').trim().toLowerCase();
  if (
    s === 'hazardous' ||
    s === 'haz' ||
    s === 'dangereux' ||
    s === 'dd' ||
    s === 'h' ||
    s === 'yes' ||
    s === 'true'
  ) {
    return 'Hazardous';
  }
  if (
    s === 'non-hazardous' ||
    s === 'non hazardous' ||
    s === 'non_hazardous' ||
    s === 'nh' ||
    s === 'non dangereux' ||
    s === 'dnd' ||
    s === 'no' ||
    s === 'false'
  ) {
    return 'Non-Hazardous';
  }
  if (!s && wasteCode.includes('*')) return 'Hazardous';
  if (!s && wasteCode) return 'Non-Hazardous';
  return null;
}

export function validateImportRows(
  rows: Array<Record<string, unknown>>,
  mappings: Record<string, string>,
  existingReferences: Set<string>
): {
  summary: {
    detected: number;
    valid: number;
    errors: number;
    duplicates: number;
  };
  rows: ValidatedImportRow[];
} {
  // Invert mapping: targetField -> sourceHeader
  const fieldToHeader: Record<string, string> = {};
  for (const [header, target] of Object.entries(mappings)) {
    if (target) {
      fieldToHeader[target] = header;
    }
  }

  const getVal = (row: Record<string, unknown>, field: TargetImportFieldKey): string => {
    const header = fieldToHeader[field];
    if (!header) return '';
    return String(row[header] ?? '').trim();
  };

  const seenRefsInBatch = new Set<string>();
  const validated: ValidatedImportRow[] = [];

  rows.forEach((row, idx) => {
    const errors: string[] = [];
    const warnings: string[] = [];

    const rawRef = getVal(row, 'reference');
    const reference =
      rawRef || `IMP-${new Date().getFullYear()}-${String(idx + 1).padStart(4, '0')}`;
    const wasteCode = getVal(row, 'wasteCode');
    const designation = getVal(row, 'designation');
    const rawClass = getVal(row, 'classification');
    const category = getVal(row, 'category') || 'Industrial Stream';
    const rawQty = getVal(row, 'quantity').replace(',', '.');
    const rawUnit = getVal(row, 'unit');
    const rawDate = getVal(row, 'generationDate');
    const siteName = getVal(row, 'siteName');
    const storageLocation = getVal(row, 'storageLocation') || 'Zone A - Reception';
    const treatmentDestination =
      getVal(row, 'treatmentDestination') || 'Authorized Treatment Center';
    const providerName = getVal(row, 'providerName');
    const bsdReference = getVal(row, 'bsdReference');
    const treatmentStatus = getVal(row, 'treatmentStatus') || 'In Storage';
    const treatmentType = getVal(row, 'treatmentType') || 'Recycling';
    const treatmentCost = Number(getVal(row, 'treatmentCost').replace(',', '.') || 0);
    const transportCost = Number(getVal(row, 'transportCost').replace(',', '.') || 0);
    const salesRevenue = Number(getVal(row, 'salesRevenue').replace(',', '.') || 0);
    const comments = getVal(row, 'comments');

    if (!wasteCode) errors.push('Missing waste code (EWC)');
    if (!designation) errors.push('Missing waste designation');
    if (!siteName) errors.push('Missing industrial site name');

    const qtyNum = Number(rawQty);
    if (!rawQty || Number.isNaN(qtyNum) || qtyNum <= 0) {
      errors.push(`Invalid quantity "${rawQty}"`);
    }

    const unitRes = normalizeUnit(rawUnit);
    if (!unitRes.unit) {
      errors.push(`Inconsistent/unsupported unit "${rawUnit}" (use tonnes or kg)`);
    } else if (unitRes.warning) {
      warnings.push(unitRes.warning);
    }

    const parsedDate = parseFlexibleDate(rawDate);
    if (!parsedDate) {
      errors.push(`Invalid generation date "${rawDate}"`);
    }

    const classification = normalizeClassification(rawClass, wasteCode);
    if (!classification) {
      errors.push(`Invalid classification "${rawClass}"`);
    }

    let isDuplicate = false;
    if (existingReferences.has(reference)) {
      isDuplicate = true;
      warnings.push(`Reference "${reference}" already exists in database (will not overwrite)`);
    } else if (seenRefsInBatch.has(reference)) {
      isDuplicate = true;
      warnings.push(`Duplicate reference "${reference}" inside uploaded spreadsheet`);
    }
    seenRefsInBatch.add(reference);

    const finalUnit = unitRes.unit ?? 'tonnes';
    const finalQty = Number.isNaN(qtyNum) ? 0 : qtyNum;
    const quantityTonnes = finalUnit === 'kg' ? finalQty / 1000 : finalQty;

    const status: ValidatedImportRow['status'] =
      errors.length > 0 ? 'error' : isDuplicate ? 'duplicate' : 'valid';

    validated.push({
      rowIndex: idx + 1,
      status,
      errors,
      warnings,
      mapped: {
        reference,
        wasteCode,
        designation,
        classification: classification ?? 'Non-Hazardous',
        category,
        quantity: finalQty,
        unit: finalUnit,
        quantityTonnes,
        generationDate: parsedDate ?? new Date().toISOString().slice(0, 10),
        siteName,
        storageLocation,
        treatmentDestination,
        providerName,
        bsdReference,
        treatmentStatus,
        treatmentType,
        treatmentCost: Number.isNaN(treatmentCost) ? 0 : treatmentCost,
        transportCost: Number.isNaN(transportCost) ? 0 : transportCost,
        salesRevenue: Number.isNaN(salesRevenue) ? 0 : salesRevenue,
        comments,
      },
    });
  });

  return {
    summary: {
      detected: validated.length,
      valid: validated.filter((r) => r.status === 'valid').length,
      errors: validated.filter((r) => r.status === 'error').length,
      duplicates: validated.filter((r) => r.status === 'duplicate').length,
    },
    rows: validated,
  };
}
