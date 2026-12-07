export type WorkspaceMode = 'demo' | 'company';

export type NavPage =
  | 'dashboard'
  | 'waste-tracking'
  | 'storage-destinations'
  | 'treatment-documentation'
  | 'providers-contracts';

export interface AppUser {
  id: number;
  uid: string;
  email: string;
  displayName: string | null;
  role: 'Administrator' | 'Standard User';
}

export interface Site {
  id: number;
  code: string;
  name: string;
  location: string;
  managerName: string | null;
  isDemo: boolean;
}

export interface Provider {
  id: number;
  name: string;
  contactName: string;
  email: string;
  phone: string;
  address: string;
  acceptedWasteTypes: string[];
  treatmentServices: string[];
  associatedSiteIds: number[];
  trackdechetsSiret: string | null;
  isDemo: boolean;
}

export interface Contract {
  id: number;
  reference: string;
  providerId: number;
  siteId: number | null;
  startDate: string;
  endDate: string;
  negotiatedPrice: number;
  pricingUnit: string;
  wasteCategories: string[];
  status: string;
  notes: string | null;
  isDemo: boolean;
}

export interface WasteRecord {
  id: number;
  reference: string;
  wasteCode: string;
  designation: string;
  classification: 'Hazardous' | 'Non-Hazardous';
  category: string;
  quantity: number;
  unit: 'tonnes' | 'kg';
  quantityTonnes: number;
  generationDate: string;
  siteId: number;
  storageLocation: string;
  treatmentDestination: string;
  providerId: number | null;
  bsdReference: string | null;
  bsdStatus: string | null;
  treatmentStatus: string;
  comments: string | null;
  isDemo: boolean;
}

export interface TransferHistoryEntry {
  date: string;
  fromZone: string;
  toZone: string;
  quantity: number;
  note: string;
}

export interface StorageRecord {
  id: number;
  wasteRecordId: number;
  siteId: number;
  storageZone: string;
  generatedQty: number;
  storedQty: number;
  unit: string;
  startDate: string;
  plannedRemovalDate: string;
  actualRemovalDate: string | null;
  destination: string;
  providerId: number | null;
  status: 'In storage' | 'Awaiting collection' | 'Scheduled for removal' | 'Removed' | 'Overdue';
  transferHistory: TransferHistoryEntry[];
  isDemo: boolean;
}

export interface CollectionRecord {
  id: number;
  collectionRef: string;
  wasteRecordId: number;
  siteId: number;
  providerId: number | null;
  collectionDate: string;
  scheduledDate: string | null;
  quantityTonnes: number;
  bsdReference: string | null;
  destination: string;
  status: string;
  isDemo: boolean;
}

export interface TreatmentRecord {
  id: number;
  collectionRef: string;
  wasteRecordId: number;
  collectionId: number | null;
  siteId: number;
  providerId: number | null;
  bsdReference: string | null;
  treatmentType:
    | 'Recycling'
    | 'Reuse'
    | 'Regeneration'
    | 'Energy Recovery'
    | 'Incineration'
    | 'Controlled Landfill'
    | 'Other';
  quantityTonnes: number;
  treatmentDate: string;
  treatmentCost: number;
  transportCost: number;
  salesRevenue: number;
  netCost: number;
  invoicedQuantityTonnes: number | null;
  documentationStatus:
    | 'Complete'
    | 'Partially complete'
    | 'Missing documents'
    | 'Awaiting confirmation'
    | 'BSD pending'
    | 'Validated';
  recoveryRatePct: number;
  notes: string | null;
  isDemo: boolean;
}

export interface DocumentItem {
  id: number;
  entityType: string;
  entityId: number;
  documentType: string;
  isMandatory: boolean;
  documentRef: string;
  fileName: string;
  mimeType: string;
  fileSize: number;
  version: number;
  parentDocId: number | null;
  uploadedByEmail: string | null;
  uploadDate: string;
  isDemo: boolean;
}

export interface AlertItem {
  id: number;
  alertType: string;
  severity: 'Critical' | 'High' | 'Medium' | 'Low';
  title: string;
  description: string;
  siteId: number | null;
  providerId: number | null;
  entityType: string | null;
  entityId: number | null;
  detectedDate: string;
  status: 'Open' | 'Acknowledged' | 'Resolved';
  resolvedByEmail: string | null;
  resolvedAt: string | null;
  resolutionNote: string | null;
  isDemo: boolean;
}

export interface ImportHistoryItem {
  id: number;
  fileName: string;
  importDate: string;
  totalRows: number;
  importedCount: number;
  skippedDuplicates: number;
  errorCount: number;
  columnMappings: Record<string, string>;
  status: string;
  importedByEmail: string | null;
}

export interface AuditLogItem {
  id: number;
  entityType: string;
  entityId: number;
  action: string;
  summary: string;
  actorEmail: string;
  timestamp: string;
}

export interface WorkspaceData {
  mode: WorkspaceMode;
  sites: Site[];
  providers: Provider[];
  contracts: Contract[];
  wasteRecords: WasteRecord[];
  storageRecords: StorageRecord[];
  collections: CollectionRecord[];
  treatments: TreatmentRecord[];
  documents: DocumentItem[];
  alerts: AlertItem[];
  importHistory: ImportHistoryItem[];
  auditLogs: AuditLogItem[];
}
