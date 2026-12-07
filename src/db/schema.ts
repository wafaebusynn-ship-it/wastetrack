import {
  boolean,
  doublePrecision,
  integer,
  jsonb,
  pgTable,
  serial,
  text,
  timestamp,
} from 'drizzle-orm/pg-core';

export const users = pgTable('users', {
  id: serial('id').primaryKey(),
  uid: text('uid').notNull().unique(),
  email: text('email').notNull(),
  displayName: text('display_name'),
  role: text('role').notNull().default('Standard User'),
  createdAt: timestamp('created_at').defaultNow(),
});

export const sites = pgTable('sites', {
  id: serial('id').primaryKey(),
  code: text('code').notNull().unique(),
  name: text('name').notNull(),
  location: text('location').notNull(),
  managerName: text('manager_name'),
  isDemo: boolean('is_demo').notNull().default(false),
  createdAt: timestamp('created_at').defaultNow(),
});

export const providers = pgTable('providers', {
  id: serial('id').primaryKey(),
  name: text('name').notNull(),
  contactName: text('contact_name').notNull(),
  email: text('email').notNull(),
  phone: text('phone').notNull(),
  address: text('address').notNull(),
  acceptedWasteTypes: jsonb('accepted_waste_types').$type<string[]>().notNull(),
  treatmentServices: jsonb('treatment_services').$type<string[]>().notNull(),
  associatedSiteIds: jsonb('associated_site_ids').$type<number[]>().notNull(),
  trackdechetsSiret: text('trackdechets_siret'),
  isDemo: boolean('is_demo').notNull().default(false),
  createdAt: timestamp('created_at').defaultNow(),
});

export const contracts = pgTable('contracts', {
  id: serial('id').primaryKey(),
  reference: text('reference').notNull().unique(),
  providerId: integer('provider_id')
    .references(() => providers.id, { onDelete: 'cascade' })
    .notNull(),
  siteId: integer('site_id').references(() => sites.id, { onDelete: 'set null' }),
  startDate: text('start_date').notNull(),
  endDate: text('end_date').notNull(),
  negotiatedPrice: doublePrecision('negotiated_price').notNull(),
  pricingUnit: text('pricing_unit').notNull().default('€/tonne'),
  wasteCategories: jsonb('waste_categories').$type<string[]>().notNull(),
  status: text('status').notNull().default('Active'),
  notes: text('notes'),
  isDemo: boolean('is_demo').notNull().default(false),
  createdAt: timestamp('created_at').defaultNow(),
});

export const wasteRecords = pgTable('waste_records', {
  id: serial('id').primaryKey(),
  reference: text('reference').notNull().unique(),
  wasteCode: text('waste_code').notNull(),
  designation: text('designation').notNull(),
  classification: text('classification').notNull(),
  category: text('category').notNull(),
  quantity: doublePrecision('quantity').notNull(),
  unit: text('unit').notNull().default('tonnes'),
  quantityTonnes: doublePrecision('quantity_tonnes').notNull(),
  generationDate: text('generation_date').notNull(),
  siteId: integer('site_id')
    .references(() => sites.id, { onDelete: 'cascade' })
    .notNull(),
  storageLocation: text('storage_location').notNull(),
  treatmentDestination: text('treatment_destination').notNull(),
  providerId: integer('provider_id').references(() => providers.id, { onDelete: 'set null' }),
  bsdReference: text('bsd_reference'),
  bsdStatus: text('bsd_status').default('Draft'),
  treatmentStatus: text('treatment_status').notNull().default('In Storage'),
  comments: text('comments'),
  isDemo: boolean('is_demo').notNull().default(false),
  createdByUid: text('created_by_uid'),
  createdAt: timestamp('created_at').defaultNow(),
});

export interface TransferHistoryEntry {
  date: string;
  fromZone: string;
  toZone: string;
  quantity: number;
  note: string;
}

export const storageRecords = pgTable('storage_records', {
  id: serial('id').primaryKey(),
  wasteRecordId: integer('waste_record_id')
    .references(() => wasteRecords.id, { onDelete: 'cascade' })
    .notNull(),
  siteId: integer('site_id')
    .references(() => sites.id, { onDelete: 'cascade' })
    .notNull(),
  storageZone: text('storage_zone').notNull(),
  generatedQty: doublePrecision('generated_qty').notNull(),
  storedQty: doublePrecision('stored_qty').notNull(),
  unit: text('unit').notNull().default('tonnes'),
  startDate: text('start_date').notNull(),
  plannedRemovalDate: text('planned_removal_date').notNull(),
  actualRemovalDate: text('actual_removal_date'),
  destination: text('destination').notNull(),
  providerId: integer('provider_id').references(() => providers.id, { onDelete: 'set null' }),
  status: text('status').notNull().default('In storage'),
  transferHistory: jsonb('transfer_history').$type<TransferHistoryEntry[]>().notNull(),
  isDemo: boolean('is_demo').notNull().default(false),
  createdAt: timestamp('created_at').defaultNow(),
});

export const collections = pgTable('collections', {
  id: serial('id').primaryKey(),
  collectionRef: text('collection_ref').notNull().unique(),
  wasteRecordId: integer('waste_record_id')
    .references(() => wasteRecords.id, { onDelete: 'cascade' })
    .notNull(),
  siteId: integer('site_id')
    .references(() => sites.id, { onDelete: 'cascade' })
    .notNull(),
  providerId: integer('provider_id').references(() => providers.id, { onDelete: 'set null' }),
  collectionDate: text('collection_date').notNull(),
  scheduledDate: text('scheduled_date'),
  quantityTonnes: doublePrecision('quantity_tonnes').notNull(),
  bsdReference: text('bsd_reference'),
  destination: text('destination').notNull(),
  status: text('status').notNull().default('Completed'),
  isDemo: boolean('is_demo').notNull().default(false),
  createdAt: timestamp('created_at').defaultNow(),
});

export const treatments = pgTable('treatments', {
  id: serial('id').primaryKey(),
  collectionRef: text('collection_ref').notNull(),
  wasteRecordId: integer('waste_record_id')
    .references(() => wasteRecords.id, { onDelete: 'cascade' })
    .notNull(),
  collectionId: integer('collection_id').references(() => collections.id, { onDelete: 'set null' }),
  siteId: integer('site_id')
    .references(() => sites.id, { onDelete: 'cascade' })
    .notNull(),
  providerId: integer('provider_id').references(() => providers.id, { onDelete: 'set null' }),
  bsdReference: text('bsd_reference'),
  treatmentType: text('treatment_type').notNull(),
  quantityTonnes: doublePrecision('quantity_tonnes').notNull(),
  treatmentDate: text('treatment_date').notNull(),
  treatmentCost: doublePrecision('treatment_cost').notNull().default(0),
  transportCost: doublePrecision('transport_cost').notNull().default(0),
  salesRevenue: doublePrecision('sales_revenue').notNull().default(0),
  netCost: doublePrecision('net_cost').notNull().default(0),
  invoicedQuantityTonnes: doublePrecision('invoiced_quantity_tonnes'),
  documentationStatus: text('documentation_status').notNull().default('Missing documents'),
  recoveryRatePct: doublePrecision('recovery_rate_pct').notNull().default(0),
  notes: text('notes'),
  isDemo: boolean('is_demo').notNull().default(false),
  createdAt: timestamp('created_at').defaultNow(),
});

export const documents = pgTable('documents', {
  id: serial('id').primaryKey(),
  entityType: text('entity_type').notNull(),
  entityId: integer('entity_id').notNull(),
  documentType: text('document_type').notNull(),
  isMandatory: boolean('is_mandatory').notNull().default(false),
  documentRef: text('document_ref').notNull(),
  fileName: text('file_name').notNull(),
  mimeType: text('mime_type').notNull(),
  fileSize: integer('file_size').notNull(),
  version: integer('version').notNull().default(1),
  parentDocId: integer('parent_doc_id'),
  fileDataBase64: text('file_data_base64').notNull(),
  uploadedByUid: text('uploaded_by_uid'),
  uploadedByEmail: text('uploaded_by_email'),
  uploadDate: text('upload_date').notNull(),
  isDemo: boolean('is_demo').notNull().default(false),
  createdAt: timestamp('created_at').defaultNow(),
});

export const alerts = pgTable('alerts', {
  id: serial('id').primaryKey(),
  alertType: text('alert_type').notNull(),
  severity: text('severity').notNull().default('Medium'),
  title: text('title').notNull(),
  description: text('description').notNull(),
  siteId: integer('site_id').references(() => sites.id, { onDelete: 'set null' }),
  providerId: integer('provider_id').references(() => providers.id, { onDelete: 'set null' }),
  entityType: text('entity_type'),
  entityId: integer('entity_id'),
  detectedDate: text('detected_date').notNull(),
  status: text('status').notNull().default('Open'),
  resolvedByEmail: text('resolved_by_email'),
  resolvedAt: text('resolved_at'),
  resolutionNote: text('resolution_note'),
  isDemo: boolean('is_demo').notNull().default(false),
  createdAt: timestamp('created_at').defaultNow(),
});

export const importHistory = pgTable('import_history', {
  id: serial('id').primaryKey(),
  fileName: text('file_name').notNull(),
  importDate: text('import_date').notNull(),
  totalRows: integer('total_rows').notNull(),
  importedCount: integer('imported_count').notNull(),
  skippedDuplicates: integer('skipped_duplicates').notNull(),
  errorCount: integer('error_count').notNull(),
  columnMappings: jsonb('column_mappings').$type<Record<string, string>>().notNull(),
  status: text('status').notNull(),
  importedByEmail: text('imported_by_email'),
  createdAt: timestamp('created_at').defaultNow(),
});

export const auditLogs = pgTable('audit_logs', {
  id: serial('id').primaryKey(),
  entityType: text('entity_type').notNull(),
  entityId: integer('entity_id').notNull(),
  action: text('action').notNull(),
  summary: text('summary').notNull(),
  actorEmail: text('actor_email').notNull(),
  timestamp: text('timestamp').notNull(),
  createdAt: timestamp('created_at').defaultNow(),
});
