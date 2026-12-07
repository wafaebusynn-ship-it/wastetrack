import 'dotenv/config';
import express, { Request, Response } from 'express';
import path from 'path';
import { fileURLToPath } from 'url';
import multer from 'multer';
import * as XLSX from 'xlsx';
import { desc, eq } from 'drizzle-orm';
import { db } from './src/db/index.ts';
import {
  alerts,
  auditLogs,
  collections,
  contracts,
  documents,
  importHistory,
  providers,
  sites,
  storageRecords,
  treatments,
  wasteRecords,
} from './src/db/schema.ts';
import { ensureDemoSeeded } from './src/db/seed.ts';
import { getAllUsers, updateUserRole } from './src/db/users.ts';
import { AuthRequest, requireAdmin, requireAuth } from './src/middleware/auth.ts';
import {
  computeContractStatus,
  computeDocumentationStatus,
  runAnomalyDetection,
} from './src/server/complianceEngine.ts';
import {
  aiAssistedSuggestMappings,
  parseSpreadsheetBuffer,
  validateImportRows,
} from './src/server/importEngine.ts';
import { syncBsdWithTrackdechets } from './src/server/trackdechets.ts';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const app = express();
const PORT = Number(process.env.PORT) || 3000;

app.use(express.json({ limit: '15mb' }));

const upload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 10 * 1024 * 1024 },
});

let demoSeedPromise: Promise<void> | null = null;
async function lazyEnsureDemoSeeded() {
  if (!demoSeedPromise) {
    demoSeedPromise = ensureDemoSeeded().catch((err) => {
      demoSeedPromise = null;
      throw err;
    });
  }
  await demoSeedPromise;
}

async function logAudit(
  entityType: string,
  entityId: number,
  action: string,
  summary: string,
  actorEmail: string
) {
  await db.insert(auditLogs).values({
    entityType,
    entityId,
    action,
    summary,
    actorEmail,
    timestamp: new Date().toISOString(),
  });
}

function parseMode(raw: unknown): boolean {
  return raw !== 'company';
}

// Health check
app.get('/api/health', (_req: Request, res: Response) => {
  res.json({ status: 'ok' });
});

// Current user profile & workspace status
app.get('/api/me', requireAuth, async (req: AuthRequest, res: Response) => {
  try {
    await lazyEnsureDemoSeeded();
    res.json({
      user: req.appUser,
      trackdechetsConfigured: Boolean(process.env.TRACKDECHETS_API_TOKEN?.trim()),
    });
  } catch (error) {
    console.error('Failed to load profile:', error);
    res.status(500).json({ error: 'Failed to load user workspace.' });
  }
});

// Admin user management
app.get('/api/users', requireAuth, requireAdmin, async (_req: AuthRequest, res: Response) => {
  try {
    const list = await getAllUsers();
    res.json(list);
  } catch {
    res.status(500).json({ error: 'Failed to load users.' });
  }
});

app.patch('/api/users/:id/role', requireAuth, requireAdmin, async (req: AuthRequest, res: Response) => {
  try {
    const id = Number(req.params.id);
    const role = req.body.role;
    if (role !== 'Administrator' && role !== 'Standard User') {
      return res.status(400).json({ error: 'Invalid role specified.' });
    }
    const updated = await updateUserRole(id, role);
    if (!updated) {
      return res.status(404).json({ error: 'User not found.' });
    }
    await logAudit('user', id, 'UPDATE', `Changed role for ${updated.email} to ${role}`, req.appUser!.email);
    res.json(updated);
  } catch {
    res.status(500).json({ error: 'Failed to update user role.' });
  }
});

// Workspace bootstrap (strictly separates demo vs company data)
app.get('/api/workspace/bootstrap', requireAuth, async (req: AuthRequest, res: Response) => {
  try {
    await lazyEnsureDemoSeeded();
    const isDemo = parseMode(req.query.mode);

    const [
      siteRows,
      providerRows,
      contractRows,
      wasteRows,
      storageRows,
      collectionRows,
      treatmentRows,
      docRows,
      alertRows,
      historyRows,
      auditRows,
    ] = await Promise.all([
      db.select().from(sites).where(eq(sites.isDemo, isDemo)).orderBy(sites.id),
      db.select().from(providers).where(eq(providers.isDemo, isDemo)).orderBy(providers.id),
      db.select().from(contracts).where(eq(contracts.isDemo, isDemo)).orderBy(contracts.endDate),
      db.select().from(wasteRecords).where(eq(wasteRecords.isDemo, isDemo)).orderBy(desc(wasteRecords.generationDate), desc(wasteRecords.id)),
      db.select().from(storageRecords).where(eq(storageRecords.isDemo, isDemo)).orderBy(desc(storageRecords.startDate), desc(storageRecords.id)),
      db.select().from(collections).where(eq(collections.isDemo, isDemo)).orderBy(desc(collections.collectionDate), desc(collections.id)),
      db.select().from(treatments).where(eq(treatments.isDemo, isDemo)).orderBy(desc(treatments.treatmentDate), desc(treatments.id)),
      db
        .select({
          id: documents.id,
          entityType: documents.entityType,
          entityId: documents.entityId,
          documentType: documents.documentType,
          isMandatory: documents.isMandatory,
          documentRef: documents.documentRef,
          fileName: documents.fileName,
          mimeType: documents.mimeType,
          fileSize: documents.fileSize,
          version: documents.version,
          parentDocId: documents.parentDocId,
          uploadedByEmail: documents.uploadedByEmail,
          uploadDate: documents.uploadDate,
          isDemo: documents.isDemo,
        })
        .from(documents)
        .where(eq(documents.isDemo, isDemo))
        .orderBy(desc(documents.id)),
      db.select().from(alerts).where(eq(alerts.isDemo, isDemo)).orderBy(desc(alerts.id)),
      db.select().from(importHistory).orderBy(desc(importHistory.id)).limit(30),
      db.select().from(auditLogs).orderBy(desc(auditLogs.id)).limit(100),
    ]);

    res.json({
      mode: isDemo ? 'demo' : 'company',
      sites: siteRows,
      providers: providerRows,
      contracts: contractRows,
      wasteRecords: wasteRows,
      storageRecords: storageRows,
      collections: collectionRows,
      treatments: treatmentRows,
      documents: docRows,
      alerts: alertRows,
      importHistory: historyRows,
      auditLogs: auditRows,
    });
  } catch (error) {
    console.error('Workspace bootstrap failed:', error);
    res.status(500).json({ error: 'Failed to load workspace data.' });
  }
});

// Sites CRUD
app.post('/api/sites', requireAuth, async (req: AuthRequest, res: Response) => {
  try {
    const isDemo = parseMode(req.body.mode);
    const { code, name, location, managerName } = req.body;
    if (!code || !name || !location) {
      return res.status(400).json({ error: 'Site code, name, and location are required.' });
    }
    const [created] = await db
      .insert(sites)
      .values({ code: String(code).trim(), name: String(name).trim(), location: String(location).trim(), managerName: managerName || null, isDemo })
      .returning();
    await logAudit('site', created.id, 'CREATE', `Created site ${created.name} (${created.code})`, req.appUser!.email);
    res.status(201).json(created);
  } catch (error) {
    console.error('Create site failed:', error);
    res.status(500).json({ error: 'Failed to create site (ensure code is unique).' });
  }
});

// Waste Records CRUD
app.post('/api/waste', requireAuth, async (req: AuthRequest, res: Response) => {
  try {
    const isDemo = parseMode(req.body.mode);
    const {
      reference,
      wasteCode,
      designation,
      classification,
      category,
      quantity,
      unit,
      generationDate,
      siteId,
      storageLocation,
      treatmentDestination,
      providerId,
      bsdReference,
      treatmentStatus,
      comments,
      treatmentType,
      treatmentCost,
      transportCost,
      salesRevenue,
    } = req.body;

    if (!wasteCode || !designation || !classification || !quantity || !generationDate || !siteId) {
      return res.status(400).json({ error: 'Missing required waste record fields.' });
    }

    const qtyNum = Number(quantity);
    if (Number.isNaN(qtyNum) || qtyNum <= 0) {
      return res.status(400).json({ error: 'Quantity must be greater than zero.' });
    }

    const finalUnit = unit === 'kg' ? 'kg' : 'tonnes';
    const quantityTonnes = finalUnit === 'kg' ? qtyNum / 1000 : qtyNum;
    const finalRef =
      reference?.trim() ||
      `WST-${generationDate.slice(0, 4)}-${String(Date.now()).slice(-5)}`;

    const [createdWaste] = await db
      .insert(wasteRecords)
      .values({
        reference: finalRef,
        wasteCode: String(wasteCode).trim(),
        designation: String(designation).trim(),
        classification,
        category: category || 'Industrial Stream',
        quantity: qtyNum,
        unit: finalUnit,
        quantityTonnes,
        generationDate,
        siteId: Number(siteId),
        storageLocation: storageLocation || 'Zone A - Reception',
        treatmentDestination: treatmentDestination || 'Authorized Treatment Facility',
        providerId: providerId ? Number(providerId) : null,
        bsdReference: bsdReference?.trim() || null,
        bsdStatus: classification === 'Hazardous' ? (bsdReference ? 'Sealed' : 'Draft') : 'Not Required',
        treatmentStatus: treatmentStatus || 'In Storage',
        comments: comments || null,
        isDemo,
        createdByUid: req.appUser!.uid,
      })
      .returning();

    // Automatically create linked Storage record
    const plannedRemoval = new Date(generationDate);
    plannedRemoval.setDate(plannedRemoval.getDate() + 30);
    const plannedRemovalStr = plannedRemoval.toISOString().slice(0, 10);
    const isRemoved = ['Collected', 'In Treatment', 'Treated', 'Recycled'].includes(
      createdWaste.treatmentStatus
    );

    await db.insert(storageRecords).values({
      wasteRecordId: createdWaste.id,
      siteId: createdWaste.siteId,
      storageZone: createdWaste.storageLocation,
      generatedQty: qtyNum,
      storedQty: isRemoved ? 0 : qtyNum,
      unit: finalUnit,
      startDate: generationDate,
      plannedRemovalDate: plannedRemovalStr,
      actualRemovalDate: isRemoved ? generationDate : null,
      destination: createdWaste.treatmentDestination,
      providerId: createdWaste.providerId,
      status: isRemoved
        ? 'Removed'
        : createdWaste.treatmentStatus === 'Awaiting Collection'
          ? 'Awaiting collection'
          : 'In storage',
      transferHistory: [],
      isDemo,
    });

    // Automatically create linked Collection & Treatment record
    const colRef = `COL-${generationDate.slice(0, 4)}-${String(Date.now()).slice(-5)}`;
    const [createdCol] = await db
      .insert(collections)
      .values({
        collectionRef: colRef,
        wasteRecordId: createdWaste.id,
        siteId: createdWaste.siteId,
        providerId: createdWaste.providerId,
        collectionDate: generationDate,
        scheduledDate: generationDate,
        quantityTonnes,
        bsdReference: createdWaste.bsdReference,
        destination: createdWaste.treatmentDestination,
        status: isRemoved ? 'Completed' : 'Scheduled',
        isDemo,
      })
      .returning();

    const tCost = Number(treatmentCost || 0);
    const trCost = Number(transportCost || 0);
    const rev = Number(salesRevenue || 0);

    const [createdTreatment] = await db
      .insert(treatments)
      .values({
        collectionRef: colRef,
        wasteRecordId: createdWaste.id,
        collectionId: createdCol.id,
        siteId: createdWaste.siteId,
        providerId: createdWaste.providerId,
        bsdReference: createdWaste.bsdReference,
        treatmentType: treatmentType || (createdWaste.treatmentStatus === 'Recycled' ? 'Recycling' : 'Energy Recovery'),
        quantityTonnes,
        treatmentDate: generationDate,
        treatmentCost: tCost,
        transportCost: trCost,
        salesRevenue: rev,
        netCost: tCost + trCost - rev,
        invoicedQuantityTonnes: quantityTonnes,
        documentationStatus: createdWaste.classification === 'Hazardous' && !createdWaste.bsdReference ? 'BSD pending' : 'Missing documents',
        recoveryRatePct: treatmentType === 'Recycling' ? 92 : treatmentType === 'Energy Recovery' ? 60 : 0,
        notes: comments || null,
        isDemo,
      })
      .returning();

    await runAnomalyDetection(isDemo);
    await logAudit(
      'waste',
      createdWaste.id,
      'CREATE',
      `Created waste record ${createdWaste.reference} (${createdWaste.quantity} ${createdWaste.unit})`,
      req.appUser!.email
    );

    res.status(201).json({ waste: createdWaste, treatment: createdTreatment });
  } catch (error) {
    console.error('Create waste failed:', error);
    res.status(500).json({ error: 'Failed to create waste record. Verify reference uniqueness.' });
  }
});

app.patch('/api/waste/:id', requireAuth, async (req: AuthRequest, res: Response) => {
  try {
    const id = Number(req.params.id);
    const existingRows = await db.select().from(wasteRecords).where(eq(wasteRecords.id, id)).limit(1);
    if (existingRows.length === 0) {
      return res.status(404).json({ error: 'Waste record not found.' });
    }
    const existing = existingRows[0];
    const body = req.body;

    const unit = body.unit === 'kg' ? 'kg' : body.unit === 'tonnes' ? 'tonnes' : existing.unit;
    const quantity = body.quantity !== undefined ? Number(body.quantity) : existing.quantity;
    const quantityTonnes = unit === 'kg' ? quantity / 1000 : quantity;

    const [updated] = await db
      .update(wasteRecords)
      .set({
        reference: body.reference ?? existing.reference,
        wasteCode: body.wasteCode ?? existing.wasteCode,
        designation: body.designation ?? existing.designation,
        classification: body.classification ?? existing.classification,
        category: body.category ?? existing.category,
        quantity,
        unit,
        quantityTonnes,
        generationDate: body.generationDate ?? existing.generationDate,
        siteId: body.siteId !== undefined ? Number(body.siteId) : existing.siteId,
        storageLocation: body.storageLocation ?? existing.storageLocation,
        treatmentDestination: body.treatmentDestination ?? existing.treatmentDestination,
        providerId: body.providerId !== undefined ? (body.providerId ? Number(body.providerId) : null) : existing.providerId,
        bsdReference: body.bsdReference !== undefined ? (body.bsdReference || null) : existing.bsdReference,
        bsdStatus: body.bsdStatus ?? existing.bsdStatus,
        treatmentStatus: body.treatmentStatus ?? existing.treatmentStatus,
        comments: body.comments !== undefined ? body.comments : existing.comments,
      })
      .where(eq(wasteRecords.id, id))
      .returning();

    await logAudit('waste', id, 'UPDATE', `Updated waste record ${updated.reference}`, req.appUser!.email);
    res.json(updated);
  } catch (error) {
    console.error('Update waste failed:', error);
    res.status(500).json({ error: 'Failed to update waste record.' });
  }
});

app.delete('/api/waste/:id', requireAuth, async (req: AuthRequest, res: Response) => {
  try {
    const id = Number(req.params.id);
    const [deleted] = await db.delete(wasteRecords).where(eq(wasteRecords.id, id)).returning();
    if (!deleted) {
      return res.status(404).json({ error: 'Waste record not found.' });
    }
    await logAudit('waste', id, 'DELETE', `Deleted waste record ${deleted.reference}`, req.appUser!.email);
    res.json({ deleted: true, id });
  } catch (error) {
    console.error('Delete waste failed:', error);
    res.status(500).json({ error: 'Failed to delete waste record.' });
  }
});

// Storage CRUD & Zone Transfers
app.post('/api/storage', requireAuth, async (req: AuthRequest, res: Response) => {
  try {
    const isDemo = parseMode(req.body.mode);
    const {
      wasteRecordId,
      siteId,
      storageZone,
      generatedQty,
      storedQty,
      unit,
      startDate,
      plannedRemovalDate,
      actualRemovalDate,
      destination,
      providerId,
      status,
    } = req.body;

    if (!wasteRecordId || !siteId || !storageZone || !startDate || !plannedRemovalDate) {
      return res.status(400).json({ error: 'Missing required storage fields.' });
    }

    const [created] = await db
      .insert(storageRecords)
      .values({
        wasteRecordId: Number(wasteRecordId),
        siteId: Number(siteId),
        storageZone,
        generatedQty: Number(generatedQty || 0),
        storedQty: Number(storedQty || 0),
        unit: unit === 'kg' ? 'kg' : 'tonnes',
        startDate,
        plannedRemovalDate,
        actualRemovalDate: actualRemovalDate || null,
        destination: destination || 'Authorized Treatment Center',
        providerId: providerId ? Number(providerId) : null,
        status: status || 'In storage',
        transferHistory: [],
        isDemo,
      })
      .returning();

    await runAnomalyDetection(isDemo);
    await logAudit('storage', created.id, 'CREATE', `Added storage lot in ${created.storageZone}`, req.appUser!.email);
    res.status(201).json(created);
  } catch (error) {
    console.error('Create storage failed:', error);
    res.status(500).json({ error: 'Failed to create storage record.' });
  }
});

app.patch('/api/storage/:id', requireAuth, async (req: AuthRequest, res: Response) => {
  try {
    const id = Number(req.params.id);
    const existingRows = await db.select().from(storageRecords).where(eq(storageRecords.id, id)).limit(1);
    if (existingRows.length === 0) {
      return res.status(404).json({ error: 'Storage record not found.' });
    }
    const existing = existingRows[0];
    const body = req.body;

    let transferHistory = existing.transferHistory || [];
    if (body.transferToZone && body.transferToZone !== existing.storageZone) {
      transferHistory = [
        ...transferHistory,
        {
          date: new Date().toISOString().slice(0, 10),
          fromZone: existing.storageZone,
          toZone: String(body.transferToZone),
          quantity: Number(body.storedQty ?? existing.storedQty),
          note: body.transferNote || 'Zone transfer',
        },
      ];
    }

    const newZone = body.transferToZone || body.storageZone || existing.storageZone;
    const newStatus = body.status ?? existing.status;
    const newStoredQty =
      newStatus === 'Removed'
        ? 0
        : body.storedQty !== undefined
          ? Number(body.storedQty)
          : existing.storedQty;

    const [updated] = await db
      .update(storageRecords)
      .set({
        storageZone: newZone,
        generatedQty: body.generatedQty !== undefined ? Number(body.generatedQty) : existing.generatedQty,
        storedQty: newStoredQty,
        unit: body.unit ?? existing.unit,
        startDate: body.startDate ?? existing.startDate,
        plannedRemovalDate: body.plannedRemovalDate ?? existing.plannedRemovalDate,
        actualRemovalDate:
          newStatus === 'Removed'
            ? body.actualRemovalDate || new Date().toISOString().slice(0, 10)
            : body.actualRemovalDate !== undefined
              ? body.actualRemovalDate
              : existing.actualRemovalDate,
        destination: body.destination ?? existing.destination,
        providerId: body.providerId !== undefined ? (body.providerId ? Number(body.providerId) : null) : existing.providerId,
        status: newStatus,
        transferHistory,
      })
      .where(eq(storageRecords.id, id))
      .returning();

    await runAnomalyDetection(existing.isDemo);
    await logAudit('storage', id, 'UPDATE', `Updated storage record in ${updated.storageZone} (${updated.status})`, req.appUser!.email);
    res.json(updated);
  } catch (error) {
    console.error('Update storage failed:', error);
    res.status(500).json({ error: 'Failed to update storage record.' });
  }
});

app.delete('/api/storage/:id', requireAuth, async (req: AuthRequest, res: Response) => {
  try {
    const id = Number(req.params.id);
    const [deleted] = await db.delete(storageRecords).where(eq(storageRecords.id, id)).returning();
    if (!deleted) return res.status(404).json({ error: 'Storage record not found.' });
    await logAudit('storage', id, 'DELETE', `Deleted storage record #${id}`, req.appUser!.email);
    res.json({ deleted: true, id });
  } catch {
    res.status(500).json({ error: 'Failed to delete storage record.' });
  }
});

// Treatments CRUD
app.post('/api/treatments', requireAuth, async (req: AuthRequest, res: Response) => {
  try {
    const isDemo = parseMode(req.body.mode);
    const {
      collectionRef,
      wasteRecordId,
      siteId,
      providerId,
      bsdReference,
      treatmentType,
      quantityTonnes,
      treatmentDate,
      treatmentCost,
      transportCost,
      salesRevenue,
      invoicedQuantityTonnes,
      recoveryRatePct,
      notes,
    } = req.body;

    if (!wasteRecordId || !siteId || !treatmentType || !quantityTonnes || !treatmentDate) {
      return res.status(400).json({ error: 'Missing required treatment fields.' });
    }

    const tCost = Number(treatmentCost || 0);
    const trCost = Number(transportCost || 0);
    const rev = Number(salesRevenue || 0);
    const qty = Number(quantityTonnes);
    const finalColRef = collectionRef?.trim() || `COL-${treatmentDate.slice(0, 4)}-${String(Date.now()).slice(-5)}`;

    const [createdCol] = await db
      .insert(collections)
      .values({
        collectionRef: finalColRef,
        wasteRecordId: Number(wasteRecordId),
        siteId: Number(siteId),
        providerId: providerId ? Number(providerId) : null,
        collectionDate: treatmentDate,
        scheduledDate: treatmentDate,
        quantityTonnes: qty,
        bsdReference: bsdReference || null,
        destination: treatmentType,
        status: 'Completed',
        isDemo,
      })
      .returning();

    const [created] = await db
      .insert(treatments)
      .values({
        collectionRef: finalColRef,
        wasteRecordId: Number(wasteRecordId),
        collectionId: createdCol.id,
        siteId: Number(siteId),
        providerId: providerId ? Number(providerId) : null,
        bsdReference: bsdReference || null,
        treatmentType,
        quantityTonnes: qty,
        treatmentDate,
        treatmentCost: tCost,
        transportCost: trCost,
        salesRevenue: rev,
        netCost: tCost + trCost - rev,
        invoicedQuantityTonnes: invoicedQuantityTonnes ? Number(invoicedQuantityTonnes) : qty,
        documentationStatus: 'Missing documents',
        recoveryRatePct: Number(recoveryRatePct ?? (treatmentType === 'Recycling' ? 92 : 50)),
        notes: notes || null,
        isDemo,
      })
      .returning();

    await runAnomalyDetection(isDemo);
    await logAudit('treatment', created.id, 'CREATE', `Created treatment ${created.collectionRef} (${created.treatmentType})`, req.appUser!.email);
    res.status(201).json(created);
  } catch (error) {
    console.error('Create treatment failed:', error);
    res.status(500).json({ error: 'Failed to create treatment record.' });
  }
});

app.patch('/api/treatments/:id', requireAuth, async (req: AuthRequest, res: Response) => {
  try {
    const id = Number(req.params.id);
    const existingRows = await db.select().from(treatments).where(eq(treatments.id, id)).limit(1);
    if (existingRows.length === 0) return res.status(404).json({ error: 'Treatment not found.' });
    const existing = existingRows[0];
    const body = req.body;

    const treatmentCost = body.treatmentCost !== undefined ? Number(body.treatmentCost) : existing.treatmentCost;
    const transportCost = body.transportCost !== undefined ? Number(body.transportCost) : existing.transportCost;
    const salesRevenue = body.salesRevenue !== undefined ? Number(body.salesRevenue) : existing.salesRevenue;
    const netCost = treatmentCost + transportCost - salesRevenue;

    // Enforce rule: never mark Validated/Complete while mandatory confirmations are missing!
    let nextDocStatus = body.documentationStatus ?? existing.documentationStatus;
    if (nextDocStatus === 'Complete' || nextDocStatus === 'Validated') {
      const wasteRows = await db.select().from(wasteRecords).where(eq(wasteRecords.id, existing.wasteRecordId)).limit(1);
      const trDocs = await db.select().from(documents).where(eq(documents.entityId, id));
      const relevantDocs = trDocs.filter((d) => d.entityType === 'treatment');
      if (wasteRows.length > 0) {
        const comp = computeDocumentationStatus(
          wasteRows[0].classification,
          body.bsdReference ?? existing.bsdReference ?? wasteRows[0].bsdReference,
          relevantDocs
        );
        if (comp.missingMandatory.length > 0) {
          return res.status(400).json({
            error: `Cannot mark documentation ${nextDocStatus} while mandatory documents are missing: ${comp.missingMandatory.join(', ')}`,
          });
        }
      }
    }

    const [updated] = await db
      .update(treatments)
      .set({
        bsdReference: body.bsdReference !== undefined ? body.bsdReference : existing.bsdReference,
        treatmentType: body.treatmentType ?? existing.treatmentType,
        quantityTonnes: body.quantityTonnes !== undefined ? Number(body.quantityTonnes) : existing.quantityTonnes,
        treatmentDate: body.treatmentDate ?? existing.treatmentDate,
        treatmentCost,
        transportCost,
        salesRevenue,
        netCost,
        invoicedQuantityTonnes: body.invoicedQuantityTonnes !== undefined ? Number(body.invoicedQuantityTonnes) : existing.invoicedQuantityTonnes,
        documentationStatus: nextDocStatus,
        recoveryRatePct: body.recoveryRatePct !== undefined ? Number(body.recoveryRatePct) : existing.recoveryRatePct,
        providerId: body.providerId !== undefined ? (body.providerId ? Number(body.providerId) : null) : existing.providerId,
        notes: body.notes !== undefined ? body.notes : existing.notes,
      })
      .where(eq(treatments.id, id))
      .returning();

    await runAnomalyDetection(existing.isDemo);
    await logAudit('treatment', id, 'UPDATE', `Updated treatment ${updated.collectionRef}`, req.appUser!.email);
    res.json(updated);
  } catch (error) {
    console.error('Update treatment failed:', error);
    res.status(500).json({ error: 'Failed to update treatment record.' });
  }
});

app.delete('/api/treatments/:id', requireAuth, async (req: AuthRequest, res: Response) => {
  try {
    const id = Number(req.params.id);
    const [deleted] = await db.delete(treatments).where(eq(treatments.id, id)).returning();
    if (!deleted) return res.status(404).json({ error: 'Treatment not found.' });
    await logAudit('treatment', id, 'DELETE', `Deleted treatment ${deleted.collectionRef}`, req.appUser!.email);
    res.json({ deleted: true, id });
  } catch {
    res.status(500).json({ error: 'Failed to delete treatment record.' });
  }
});

// Trackdechets live API sync
app.post('/api/trackdechets/sync', requireAuth, async (req: AuthRequest, res: Response) => {
  try {
    const { bsdReference, wasteRecordId } = req.body;
    if (!bsdReference) {
      return res.status(400).json({ error: 'BSD reference is required.' });
    }
    const result = await syncBsdWithTrackdechets(String(bsdReference).trim());

    if (result.synced && wasteRecordId && result.remoteStatus) {
      await db
        .update(wasteRecords)
        .set({ bsdStatus: result.remoteStatus })
        .where(eq(wasteRecords.id, Number(wasteRecordId)));

      await logAudit(
        'waste',
        Number(wasteRecordId),
        'BSD_SYNC',
        `Synced BSD ${bsdReference} with Trackdéchets: ${result.remoteStatus}`,
        req.appUser!.email
      );
    }

    res.json(result);
  } catch (error) {
    console.error('Trackdechets sync error:', error);
    res.status(500).json({ error: 'Trackdéchets synchronization error.' });
  }
});

// Document upload, version history, preview & download
app.post(
  '/api/documents/upload',
  requireAuth,
  upload.single('file'),
  async (req: AuthRequest, res: Response) => {
    try {
      const file = req.file;
      if (!file) {
        return res.status(400).json({ error: 'No file uploaded.' });
      }

      const {
        entityType,
        entityId,
        documentType,
        isMandatory,
        documentRef,
        parentDocId,
        mode,
      } = req.body;

      if (!entityType || !entityId || !documentType) {
        return res.status(400).json({ error: 'entityType, entityId, and documentType are required.' });
      }

      const isDemo = parseMode(mode);
      const entId = Number(entityId);

      // Compute version if replacing or matching same docType for same entity
      const existingDocs = await db
        .select({ id: documents.id, version: documents.version, documentType: documents.documentType, entityType: documents.entityType, entityId: documents.entityId })
        .from(documents)
        .where(eq(documents.entityId, entId));

      const sameTypeDocs = existingDocs.filter(
        (d) => d.entityType === entityType && d.documentType === documentType
      );
      const nextVersion =
        sameTypeDocs.length > 0
          ? Math.max(...sameTypeDocs.map((d) => d.version)) + 1
          : 1;

      const base64Data = file.buffer.toString('base64');
      const todayStr = new Date().toISOString().slice(0, 10);
      const finalRef =
        documentRef?.trim() ||
        `DOC-${todayStr.replace(/-/g, '')}-${String(Date.now()).slice(-4)}`;

      const [created] = await db
        .insert(documents)
        .values({
          entityType,
          entityId: entId,
          documentType,
          isMandatory: isMandatory === 'true' || isMandatory === true,
          documentRef: finalRef,
          fileName: file.originalname,
          mimeType: file.mimetype || 'application/octet-stream',
          fileSize: file.size,
          version: nextVersion,
          parentDocId: parentDocId ? Number(parentDocId) : sameTypeDocs[0]?.id ?? null,
          fileDataBase64: base64Data,
          uploadedByUid: req.appUser!.uid,
          uploadedByEmail: req.appUser!.email,
          uploadDate: todayStr,
          isDemo,
        })
        .returning({
          id: documents.id,
          entityType: documents.entityType,
          entityId: documents.entityId,
          documentType: documents.documentType,
          isMandatory: documents.isMandatory,
          documentRef: documents.documentRef,
          fileName: documents.fileName,
          mimeType: documents.mimeType,
          fileSize: documents.fileSize,
          version: documents.version,
          parentDocId: documents.parentDocId,
          uploadedByEmail: documents.uploadedByEmail,
          uploadDate: documents.uploadDate,
          isDemo: documents.isDemo,
        });

      // Recompute treatment compliance status if attached to treatment
      if (entityType === 'treatment') {
        const trRows = await db.select().from(treatments).where(eq(treatments.id, entId)).limit(1);
        if (trRows.length > 0) {
          const tr = trRows[0];
          const wRows = await db.select().from(wasteRecords).where(eq(wasteRecords.id, tr.wasteRecordId)).limit(1);
          const allTrDocs = await db.select().from(documents).where(eq(documents.entityId, entId));
          const relevantDocs = allTrDocs.filter((d) => d.entityType === 'treatment');
          if (wRows.length > 0) {
            const comp = computeDocumentationStatus(
              wRows[0].classification,
              tr.bsdReference || wRows[0].bsdReference,
              relevantDocs
            );
            await db
              .update(treatments)
              .set({ documentationStatus: comp.status })
              .where(eq(treatments.id, entId));
          }
        }
      }

      await runAnomalyDetection(isDemo);
      await logAudit(
        entityType,
        entId,
        'UPLOAD',
        `Uploaded ${documentType} (${file.originalname}, v${nextVersion})`,
        req.appUser!.email
      );

      res.status(201).json(created);
    } catch (error) {
      console.error('Document upload failed:', error);
      res.status(500).json({ error: 'Failed to upload document.' });
    }
  }
);

app.get('/api/documents/:id/download', requireAuth, async (req: AuthRequest, res: Response) => {
  try {
    const id = Number(req.params.id);
    const rows = await db.select().from(documents).where(eq(documents.id, id)).limit(1);
    if (rows.length === 0) return res.status(404).json({ error: 'Document not found.' });
    const doc = rows[0];
    const buffer = Buffer.from(doc.fileDataBase64, 'base64');
    res.setHeader('Content-Type', doc.mimeType);
    res.setHeader(
      'Content-Disposition',
      `attachment; filename="${encodeURIComponent(doc.fileName)}"`
    );
    res.send(buffer);
  } catch {
    res.status(500).json({ error: 'Failed to download document.' });
  }
});

app.get('/api/documents/:id/preview', requireAuth, async (req: AuthRequest, res: Response) => {
  try {
    const id = Number(req.params.id);
    const rows = await db.select().from(documents).where(eq(documents.id, id)).limit(1);
    if (rows.length === 0) return res.status(404).json({ error: 'Document not found.' });
    const doc = rows[0];
    res.json({
      id: doc.id,
      fileName: doc.fileName,
      mimeType: doc.mimeType,
      documentType: doc.documentType,
      documentRef: doc.documentRef,
      version: doc.version,
      uploadDate: doc.uploadDate,
      fileDataBase64: doc.fileDataBase64,
    });
  } catch {
    res.status(500).json({ error: 'Failed to preview document.' });
  }
});

app.delete('/api/documents/:id', requireAuth, async (req: AuthRequest, res: Response) => {
  try {
    const id = Number(req.params.id);
    const [deleted] = await db.delete(documents).where(eq(documents.id, id)).returning();
    if (!deleted) return res.status(404).json({ error: 'Document not found.' });

    if (deleted.entityType === 'treatment') {
      const trRows = await db.select().from(treatments).where(eq(treatments.id, deleted.entityId)).limit(1);
      if (trRows.length > 0) {
        const tr = trRows[0];
        const wRows = await db.select().from(wasteRecords).where(eq(wasteRecords.id, tr.wasteRecordId)).limit(1);
        const remDocs = await db.select().from(documents).where(eq(documents.entityId, tr.id));
        const relevantDocs = remDocs.filter((d) => d.entityType === 'treatment');
        if (wRows.length > 0) {
          const comp = computeDocumentationStatus(
            wRows[0].classification,
            tr.bsdReference || wRows[0].bsdReference,
            relevantDocs
          );
          await db
            .update(treatments)
            .set({ documentationStatus: comp.status })
            .where(eq(treatments.id, tr.id));
        }
      }
    }

    await logAudit(deleted.entityType, deleted.entityId, 'DELETE', `Removed document ${deleted.fileName}`, req.appUser!.email);
    res.json({ deleted: true, id });
  } catch {
    res.status(500).json({ error: 'Failed to delete document.' });
  }
});

// Providers CRUD
app.post('/api/providers', requireAuth, async (req: AuthRequest, res: Response) => {
  try {
    const isDemo = parseMode(req.body.mode);
    const {
      name,
      contactName,
      email,
      phone,
      address,
      acceptedWasteTypes,
      treatmentServices,
      associatedSiteIds,
      trackdechetsSiret,
    } = req.body;

    if (!name || !contactName || !email) {
      return res.status(400).json({ error: 'Provider name, contact name, and email are required.' });
    }

    const [created] = await db
      .insert(providers)
      .values({
        name: String(name).trim(),
        contactName: String(contactName).trim(),
        email: String(email).trim(),
        phone: String(phone || '').trim(),
        address: String(address || '').trim(),
        acceptedWasteTypes: Array.isArray(acceptedWasteTypes) ? acceptedWasteTypes : [],
        treatmentServices: Array.isArray(treatmentServices) ? treatmentServices : [],
        associatedSiteIds: Array.isArray(associatedSiteIds) ? associatedSiteIds.map(Number) : [],
        trackdechetsSiret: trackdechetsSiret || null,
        isDemo,
      })
      .returning();

    await logAudit('provider', created.id, 'CREATE', `Added provider ${created.name}`, req.appUser!.email);
    res.status(201).json(created);
  } catch (error) {
    console.error('Create provider failed:', error);
    res.status(500).json({ error: 'Failed to create provider.' });
  }
});

app.patch('/api/providers/:id', requireAuth, async (req: AuthRequest, res: Response) => {
  try {
    const id = Number(req.params.id);
    const existingRows = await db.select().from(providers).where(eq(providers.id, id)).limit(1);
    if (existingRows.length === 0) return res.status(404).json({ error: 'Provider not found.' });
    const existing = existingRows[0];
    const body = req.body;

    const [updated] = await db
      .update(providers)
      .set({
        name: body.name ?? existing.name,
        contactName: body.contactName ?? existing.contactName,
        email: body.email ?? existing.email,
        phone: body.phone ?? existing.phone,
        address: body.address ?? existing.address,
        acceptedWasteTypes: body.acceptedWasteTypes ?? existing.acceptedWasteTypes,
        treatmentServices: body.treatmentServices ?? existing.treatmentServices,
        associatedSiteIds: body.associatedSiteIds ?? existing.associatedSiteIds,
        trackdechetsSiret: body.trackdechetsSiret !== undefined ? body.trackdechetsSiret : existing.trackdechetsSiret,
      })
      .where(eq(providers.id, id))
      .returning();

    await logAudit('provider', id, 'UPDATE', `Updated provider ${updated.name}`, req.appUser!.email);
    res.json(updated);
  } catch {
    res.status(500).json({ error: 'Failed to update provider.' });
  }
});

app.delete('/api/providers/:id', requireAuth, async (req: AuthRequest, res: Response) => {
  try {
    const id = Number(req.params.id);
    const [deleted] = await db.delete(providers).where(eq(providers.id, id)).returning();
    if (!deleted) return res.status(404).json({ error: 'Provider not found.' });
    await logAudit('provider', id, 'DELETE', `Deleted provider ${deleted.name}`, req.appUser!.email);
    res.json({ deleted: true, id });
  } catch {
    res.status(500).json({ error: 'Failed to delete provider.' });
  }
});

// Contracts CRUD
app.post('/api/contracts', requireAuth, async (req: AuthRequest, res: Response) => {
  try {
    const isDemo = parseMode(req.body.mode);
    const {
      reference,
      providerId,
      siteId,
      startDate,
      endDate,
      negotiatedPrice,
      pricingUnit,
      wasteCategories,
      notes,
    } = req.body;

    if (!reference || !providerId || !startDate || !endDate || negotiatedPrice === undefined) {
      return res.status(400).json({ error: 'Contract reference, provider, dates, and price are required.' });
    }

    const { status } = computeContractStatus(endDate);
    const [created] = await db
      .insert(contracts)
      .values({
        reference: String(reference).trim(),
        providerId: Number(providerId),
        siteId: siteId ? Number(siteId) : null,
        startDate,
        endDate,
        negotiatedPrice: Number(negotiatedPrice),
        pricingUnit: pricingUnit || '€/tonne',
        wasteCategories: Array.isArray(wasteCategories) ? wasteCategories : [],
        status,
        notes: notes || null,
        isDemo,
      })
      .returning();

    await runAnomalyDetection(isDemo);
    await logAudit('contract', created.id, 'CREATE', `Created contract ${created.reference}`, req.appUser!.email);
    res.status(201).json(created);
  } catch (error) {
    console.error('Create contract failed:', error);
    res.status(500).json({ error: 'Failed to create contract. Verify unique reference.' });
  }
});

app.patch('/api/contracts/:id', requireAuth, async (req: AuthRequest, res: Response) => {
  try {
    const id = Number(req.params.id);
    const existingRows = await db.select().from(contracts).where(eq(contracts.id, id)).limit(1);
    if (existingRows.length === 0) return res.status(404).json({ error: 'Contract not found.' });
    const existing = existingRows[0];
    const body = req.body;

    const endDate = body.endDate ?? existing.endDate;
    const computed = computeContractStatus(endDate);

    const [updated] = await db
      .update(contracts)
      .set({
        reference: body.reference ?? existing.reference,
        providerId: body.providerId ? Number(body.providerId) : existing.providerId,
        siteId: body.siteId !== undefined ? (body.siteId ? Number(body.siteId) : null) : existing.siteId,
        startDate: body.startDate ?? existing.startDate,
        endDate,
        negotiatedPrice: body.negotiatedPrice !== undefined ? Number(body.negotiatedPrice) : existing.negotiatedPrice,
        pricingUnit: body.pricingUnit ?? existing.pricingUnit,
        wasteCategories: body.wasteCategories ?? existing.wasteCategories,
        status: body.status ?? computed.status,
        notes: body.notes !== undefined ? body.notes : existing.notes,
      })
      .where(eq(contracts.id, id))
      .returning();

    await runAnomalyDetection(existing.isDemo);
    await logAudit('contract', id, 'UPDATE', `Updated contract ${updated.reference}`, req.appUser!.email);
    res.json(updated);
  } catch {
    res.status(500).json({ error: 'Failed to update contract.' });
  }
});

app.delete('/api/contracts/:id', requireAuth, async (req: AuthRequest, res: Response) => {
  try {
    const id = Number(req.params.id);
    const [deleted] = await db.delete(contracts).where(eq(contracts.id, id)).returning();
    if (!deleted) return res.status(404).json({ error: 'Contract not found.' });
    await logAudit('contract', id, 'DELETE', `Deleted contract ${deleted.reference}`, req.appUser!.email);
    res.json({ deleted: true, id });
  } catch {
    res.status(500).json({ error: 'Failed to delete contract.' });
  }
});

// Alerts & Anomaly Detection
app.post('/api/alerts/scan', requireAuth, async (req: AuthRequest, res: Response) => {
  try {
    const isDemo = parseMode(req.body.mode);
    await runAnomalyDetection(isDemo);
    const alertRows = await db.select().from(alerts).where(eq(alerts.isDemo, isDemo)).orderBy(desc(alerts.id));
    res.json(alertRows);
  } catch {
    res.status(500).json({ error: 'Failed to run anomaly detection scan.' });
  }
});

app.patch('/api/alerts/:id/resolve', requireAuth, async (req: AuthRequest, res: Response) => {
  try {
    const id = Number(req.params.id);
    const status = req.body.status === 'Open' ? 'Open' : 'Resolved';
    const note = req.body.resolutionNote || '';
    const [updated] = await db
      .update(alerts)
      .set({
        status,
        resolvedByEmail: status === 'Resolved' ? req.appUser!.email : null,
        resolvedAt: status === 'Resolved' ? new Date().toISOString().slice(0, 10) : null,
        resolutionNote: note,
      })
      .where(eq(alerts.id, id))
      .returning();

    if (!updated) return res.status(404).json({ error: 'Alert not found.' });
    await logAudit('alert', id, 'RESOLVE', `${status} alert: ${updated.title}`, req.appUser!.email);
    res.json(updated);
  } catch {
    res.status(500).json({ error: 'Failed to update alert status.' });
  }
});

// Global Excel Import Workflow (ALWAYS writes to Company Data isDemo: false!)
app.get('/api/import/template', requireAuth, (_req: AuthRequest, res: Response) => {
  const sampleRows = [
    {
      Reference: 'CMP-2026-001',
      'Waste Code': '14 06 03*',
      Designation: 'Spent ethyl acetate solvent',
      Classification: 'Hazardous',
      Category: 'Solvents & Oils',
      Quantity: 6.4,
      Unit: 'tonnes',
      'Generation Date': '2026-12-01',
      Site: 'Lyon Production Site',
      'Storage Zone': 'Zone A - Solvents',
      Destination: 'Chimirec Regeneration',
      Provider: 'Chimirec Industrial',
      'BSD Reference': 'BSD-2026-99011',
      'Treatment Type': 'Regeneration',
      'Treatment Cost': 1520,
      'Transport Cost': 310,
      'Sales Revenue': 420,
      Comments: 'Q4 solvent batch',
    },
    {
      Reference: 'CMP-2026-002',
      'Waste Code': '15 01 01',
      Designation: 'Baled corrugated cardboard',
      Classification: 'Non-Hazardous',
      Category: 'Cardboard & Paper',
      Quantity: 11200,
      Unit: 'kg',
      'Generation Date': '2026-12-03',
      Site: 'Lyon Production Site',
      'Storage Zone': 'Zone C - Packaging',
      Destination: 'Paprec Recycling Mill',
      Provider: 'Paprec Group',
      'BSD Reference': '',
      'Treatment Type': 'Recycling',
      'Treatment Cost': 180,
      'Transport Cost': 220,
      'Sales Revenue': 1340,
      Comments: 'Converted from kg to tonnes automatically',
    },
  ];
  const wb = XLSX.utils.book_new();
  const ws = XLSX.utils.json_to_sheet(sampleRows);
  XLSX.utils.book_append_sheet(wb, ws, 'WasteImport');
  const buf = XLSX.write(wb, { type: 'buffer', bookType: 'xlsx' });
  res.setHeader('Content-Type', 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet');
  res.setHeader('Content-Disposition', 'attachment; filename="WasteTrack_Import_Template.xlsx"');
  res.send(buf);
});

app.post(
  '/api/import/analyze',
  requireAuth,
  upload.single('file'),
  async (req: AuthRequest, res: Response) => {
    try {
      const file = req.file;
      if (!file) {
        return res.status(400).json({ error: 'Please upload an XLSX, XLS, or CSV spreadsheet.' });
      }
      const parsed = parseSpreadsheetBuffer(file.buffer, file.originalname);
      const { mappings, usedGemini } = await aiAssistedSuggestMappings(parsed.headers, parsed.rows);

      res.json({
        fileName: file.originalname,
        sheetName: parsed.sheetName,
        headers: parsed.headers,
        rows: parsed.rows,
        suggestedMappings: mappings,
        usedGemini,
      });
    } catch (error) {
      console.error('Import analyze failed:', error);
      res.status(400).json({
        error: error instanceof Error ? error.message : 'Failed to parse spreadsheet.',
      });
    }
  }
);

app.post('/api/import/validate', requireAuth, async (req: AuthRequest, res: Response) => {
  try {
    const { rows, mappings } = req.body;
    if (!Array.isArray(rows) || !mappings) {
      return res.status(400).json({ error: 'Rows and column mappings are required.' });
    }

    // Check against existing company records (never mix with demo records)
    const existingWaste = await db
      .select({ reference: wasteRecords.reference })
      .from(wasteRecords)
      .where(eq(wasteRecords.isDemo, false));
    const existingRefs = new Set(existingWaste.map((w) => w.reference));

    const result = validateImportRows(rows, mappings, existingRefs);
    res.json(result);
  } catch (error) {
    console.error('Import validation failed:', error);
    res.status(500).json({ error: 'Failed to validate import rows.' });
  }
});

app.post('/api/import/commit', requireAuth, async (req: AuthRequest, res: Response) => {
  try {
    const { fileName, mappings, validatedRows } = req.body;
    if (!Array.isArray(validatedRows) || validatedRows.length === 0) {
      return res.status(400).json({ error: 'No validated rows provided.' });
    }

    const validRows = validatedRows.filter((r: { status: string }) => r.status === 'valid');
    const duplicateCount = validatedRows.filter((r: { status: string }) => r.status === 'duplicate').length;
    const errorCount = validatedRows.filter((r: { status: string }) => r.status === 'error').length;

    if (validRows.length === 0) {
      return res.status(400).json({ error: 'No valid rows available to import.' });
    }

    // Load or create Company sites & providers (isDemo: false)
    const companySites = await db.select().from(sites).where(eq(sites.isDemo, false));
    const companyProviders = await db.select().from(providers).where(eq(providers.isDemo, false));
    const siteByName = new Map(companySites.map((s) => [s.name.toLowerCase(), s]));
    const providerByName = new Map(companyProviders.map((p) => [p.name.toLowerCase(), p]));

    let importedCount = 0;

    for (const item of validRows) {
      const m = item.mapped;
      const siteKey = String(m.siteName).toLowerCase();
      let site = siteByName.get(siteKey);
      if (!site) {
        const code = `CMP-${String(siteByName.size + 1).padStart(2, '0')}-${Math.random().toString(36).slice(2, 5).toUpperCase()}`;
        const [newSite] = await db
          .insert(sites)
          .values({
            code,
            name: m.siteName,
            location: 'Imported Facility',
            managerName: req.appUser!.displayName || req.appUser!.email,
            isDemo: false,
          })
          .returning();
        site = newSite;
        siteByName.set(siteKey, newSite);
      }

      let providerId: number | null = null;
      if (m.providerName) {
        const provKey = String(m.providerName).toLowerCase();
        let prov = providerByName.get(provKey);
        if (!prov) {
          const [newProv] = await db
            .insert(providers)
            .values({
              name: m.providerName,
              contactName: 'Operations Desk',
              email: `contact@${m.providerName.toLowerCase().replace(/[^a-z0-9]/g, '') || 'provider'}.com`,
              phone: '—',
              address: 'Imported Provider Record',
              acceptedWasteTypes: [m.classification],
              treatmentServices: [m.treatmentType || 'Recycling'],
              associatedSiteIds: [site.id],
              isDemo: false,
            })
            .returning();
          prov = newProv;
          providerByName.set(provKey, newProv);
        }
        providerId = prov.id;
      }

      // Skip if reference somehow exists in company data
      const dupCheck = await db
        .select({ id: wasteRecords.id })
        .from(wasteRecords)
        .where(eq(wasteRecords.reference, m.reference))
        .limit(1);
      if (dupCheck.length > 0) {
        continue;
      }

      const [createdWaste] = await db
        .insert(wasteRecords)
        .values({
          reference: m.reference,
          wasteCode: m.wasteCode,
          designation: m.designation,
          classification: m.classification,
          category: m.category,
          quantity: Number(m.quantity),
          unit: m.unit,
          quantityTonnes: Number(m.quantityTonnes),
          generationDate: m.generationDate,
          siteId: site.id,
          storageLocation: m.storageLocation,
          treatmentDestination: m.treatmentDestination,
          providerId,
          bsdReference: m.bsdReference || null,
          bsdStatus: m.classification === 'Hazardous' ? (m.bsdReference ? 'Sealed' : 'Draft') : 'Not Required',
          treatmentStatus: m.treatmentStatus,
          comments: m.comments || null,
          isDemo: false,
          createdByUid: req.appUser!.uid,
        })
        .returning();

      const plannedRemoval = new Date(m.generationDate);
      plannedRemoval.setDate(plannedRemoval.getDate() + 30);
      const isRemoved = ['Collected', 'In Treatment', 'Treated', 'Recycled'].includes(m.treatmentStatus);

      await db.insert(storageRecords).values({
        wasteRecordId: createdWaste.id,
        siteId: site.id,
        storageZone: m.storageLocation,
        generatedQty: Number(m.quantity),
        storedQty: isRemoved ? 0 : Number(m.quantity),
        unit: m.unit,
        startDate: m.generationDate,
        plannedRemovalDate: plannedRemoval.toISOString().slice(0, 10),
        actualRemovalDate: isRemoved ? m.generationDate : null,
        destination: m.treatmentDestination,
        providerId,
        status: isRemoved ? 'Removed' : 'In storage',
        transferHistory: [],
        isDemo: false,
      });

      const colRef = `COL-IMP-${createdWaste.id}-${String(Date.now()).slice(-4)}`;
      const [createdCol] = await db
        .insert(collections)
        .values({
          collectionRef: colRef,
          wasteRecordId: createdWaste.id,
          siteId: site.id,
          providerId,
          collectionDate: m.generationDate,
          scheduledDate: m.generationDate,
          quantityTonnes: Number(m.quantityTonnes),
          bsdReference: m.bsdReference || null,
          destination: m.treatmentDestination,
          status: isRemoved ? 'Completed' : 'Scheduled',
          isDemo: false,
        })
        .returning();

      const tCost = Number(m.treatmentCost || 0);
      const trCost = Number(m.transportCost || 0);
      const rev = Number(m.salesRevenue || 0);
      await db.insert(treatments).values({
        collectionRef: colRef,
        wasteRecordId: createdWaste.id,
        collectionId: createdCol.id,
        siteId: site.id,
        providerId,
        bsdReference: m.bsdReference || null,
        treatmentType: m.treatmentType || 'Recycling',
        quantityTonnes: Number(m.quantityTonnes),
        treatmentDate: m.generationDate,
        treatmentCost: tCost,
        transportCost: trCost,
        salesRevenue: rev,
        netCost: tCost + trCost - rev,
        invoicedQuantityTonnes: Number(m.quantityTonnes),
        documentationStatus: m.classification === 'Hazardous' && !m.bsdReference ? 'BSD pending' : 'Missing documents',
        recoveryRatePct: m.treatmentType === 'Recycling' ? 92 : 50,
        notes: 'Imported via Excel wizard',
        isDemo: false,
      });

      importedCount++;
    }

    const status =
      importedCount === 0
        ? 'Failed'
        : errorCount > 0 || duplicateCount > 0
          ? 'Partial'
          : 'Completed';

    const [historyEntry] = await db
      .insert(importHistory)
      .values({
        fileName: fileName || 'upload.xlsx',
        importDate: new Date().toISOString().slice(0, 10),
        totalRows: validatedRows.length,
        importedCount,
        skippedDuplicates: duplicateCount,
        errorCount,
        columnMappings: mappings || {},
        status,
        importedByEmail: req.appUser!.email,
      })
      .returning();

    await runAnomalyDetection(false);
    await logAudit(
      'import',
      historyEntry.id,
      'IMPORT',
      `Imported ${importedCount} company waste records from ${historyEntry.fileName}`,
      req.appUser!.email
    );

    res.status(201).json({
      history: historyEntry,
      importedCount,
      skippedDuplicates: duplicateCount,
      errorCount,
    });
  } catch (error) {
    console.error('Import commit failed:', error);
    res.status(500).json({ error: 'Failed to commit imported records.' });
  }
});

// Vite / Static Middleware
async function startServer() {
  if (process.env.NODE_ENV !== 'production') {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distPath = path.resolve(__dirname, 'dist');
    app.use(express.static(distPath));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distPath, 'index.html'));
    });
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`WasteTrack server listening on port ${PORT}`);
  });
}

startServer();
