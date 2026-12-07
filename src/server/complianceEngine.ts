import { and, eq } from 'drizzle-orm';
import { db } from '../db/index.ts';
import {
  alerts,
  collections,
  contracts,
  documents,
  storageRecords,
  treatments,
  wasteRecords,
} from '../db/schema.ts';

export const MANDATORY_TREATMENT_DOC_TYPES = [
  'Weighing ticket',
  'Waste reception confirmation',
  'Final treatment/recovery certificate',
] as const;

export const RECOMMENDED_TREATMENT_DOC_TYPES = [
  'Collection/removal receipt',
  'Provider invoice',
  'Supporting photo / other',
] as const;

export function getMandatoryDocTypes(classification: string): string[] {
  const base: string[] = [...MANDATORY_TREATMENT_DOC_TYPES];
  if (classification === 'Hazardous') {
    base.unshift('BSD / Trackdéchets');
  }
  return base;
}

export function computeDocumentationStatus(
  classification: string,
  bsdReference: string | null | undefined,
  treatmentDocs: Array<{ documentType: string }>
): {
  status: string;
  mandatoryTotal: number;
  mandatoryPresent: number;
  missingMandatory: string[];
} {
  const mandatoryTypes = getMandatoryDocTypes(classification);
  const presentTypes = new Set(treatmentDocs.map((d) => d.documentType));
  const missingMandatory = mandatoryTypes.filter((t) => !presentTypes.has(t));

  if (missingMandatory.length === 0) {
    return {
      status: 'Complete',
      mandatoryTotal: mandatoryTypes.length,
      mandatoryPresent: mandatoryTypes.length,
      missingMandatory: [],
    };
  }

  if (
    classification === 'Hazardous' &&
    (!bsdReference || missingMandatory.includes('BSD / Trackdéchets'))
  ) {
    return {
      status: 'BSD pending',
      mandatoryTotal: mandatoryTypes.length,
      mandatoryPresent: mandatoryTypes.length - missingMandatory.length,
      missingMandatory,
    };
  }

  if (
    missingMandatory.includes('Waste reception confirmation') ||
    missingMandatory.includes('Final treatment/recovery certificate')
  ) {
    return {
      status:
        presentTypes.size > 0 ? 'Awaiting confirmation' : 'Missing documents',
      mandatoryTotal: mandatoryTypes.length,
      mandatoryPresent: mandatoryTypes.length - missingMandatory.length,
      missingMandatory,
    };
  }

  return {
    status: presentTypes.size > 0 ? 'Partially complete' : 'Missing documents',
    mandatoryTotal: mandatoryTypes.length,
    mandatoryPresent: mandatoryTypes.length - missingMandatory.length,
    missingMandatory,
  };
}

export function computeContractStatus(endDateStr: string): {
  status: string;
  daysRemaining: number;
} {
  const today = new Date();
  today.setHours(0, 0, 0, 0);
  const end = new Date(endDateStr);
  end.setHours(0, 0, 0, 0);
  const diffMs = end.getTime() - today.getTime();
  const daysRemaining = Math.ceil(diffMs / (1000 * 60 * 60 * 24));

  if (daysRemaining < 0) {
    return { status: 'Expired', daysRemaining };
  }
  if (daysRemaining <= 90) {
    return { status: 'Expiring Soon', daysRemaining };
  }
  return { status: 'Active', daysRemaining };
}

async function upsertOpenAlert(params: {
  alertType: string;
  severity: 'Critical' | 'High' | 'Medium' | 'Low';
  title: string;
  description: string;
  siteId?: number | null;
  providerId?: number | null;
  entityType: string;
  entityId: number;
  isDemo: boolean;
}) {
  const existing = await db
    .select()
    .from(alerts)
    .where(
      and(
        eq(alerts.alertType, params.alertType),
        eq(alerts.entityType, params.entityType),
        eq(alerts.entityId, params.entityId),
        eq(alerts.isDemo, params.isDemo)
      )
    )
    .limit(1);

  if (existing.length > 0) {
    return;
  }

  const todayStr = new Date().toISOString().slice(0, 10);
  await db.insert(alerts).values({
    alertType: params.alertType,
    severity: params.severity,
    title: params.title,
    description: params.description,
    siteId: params.siteId ?? null,
    providerId: params.providerId ?? null,
    entityType: params.entityType,
    entityId: params.entityId,
    detectedDate: todayStr,
    status: 'Open',
    isDemo: params.isDemo,
  });
}

export async function runAnomalyDetection(isDemo: boolean) {
  const today = new Date();
  today.setHours(0, 0, 0, 0);
  const todayStr = today.toISOString().slice(0, 10);

  // 1. Contract expiration checks (90, 60, 30 days & expired)
  const contractRows = await db
    .select()
    .from(contracts)
    .where(eq(contracts.isDemo, isDemo));

  for (const contract of contractRows) {
    const { status, daysRemaining } = computeContractStatus(contract.endDate);
    if (contract.status !== status) {
      await db
        .update(contracts)
        .set({ status })
        .where(eq(contracts.id, contract.id));
    }

    if (daysRemaining < 0) {
      await upsertOpenAlert({
        alertType: 'Contract Expiration',
        severity: 'Critical',
        title: `Contract ${contract.reference} expired`,
        description: `Contract expired ${Math.abs(daysRemaining)} days ago (${contract.endDate}). Immediate renewal required.`,
        siteId: contract.siteId,
        providerId: contract.providerId,
        entityType: 'contract',
        entityId: contract.id,
        isDemo,
      });
    } else if (daysRemaining <= 30) {
      await upsertOpenAlert({
        alertType: 'Contract Expiration',
        severity: 'High',
        title: `Contract ${contract.reference} expires within 30 days`,
        description: `Contract expires on ${contract.endDate} (${daysRemaining} days remaining).`,
        siteId: contract.siteId,
        providerId: contract.providerId,
        entityType: 'contract',
        entityId: contract.id,
        isDemo,
      });
    } else if (daysRemaining <= 60) {
      await upsertOpenAlert({
        alertType: 'Contract Expiration',
        severity: 'Medium',
        title: `Contract ${contract.reference} expires within 60 days`,
        description: `Contract expires on ${contract.endDate} (${daysRemaining} days remaining).`,
        siteId: contract.siteId,
        providerId: contract.providerId,
        entityType: 'contract',
        entityId: contract.id,
        isDemo,
      });
    } else if (daysRemaining <= 90) {
      await upsertOpenAlert({
        alertType: 'Contract Expiration',
        severity: 'Low',
        title: `Contract ${contract.reference} expires within 90 days`,
        description: `Contract expires on ${contract.endDate} (${daysRemaining} days remaining).`,
        siteId: contract.siteId,
        providerId: contract.providerId,
        entityType: 'contract',
        entityId: contract.id,
        isDemo,
      });
    }
  }

  // 2. Overdue storage checks
  const storageList = await db
    .select()
    .from(storageRecords)
    .where(eq(storageRecords.isDemo, isDemo));

  for (const st of storageList) {
    if (st.status !== 'Removed' && st.plannedRemovalDate < todayStr) {
      if (st.status !== 'Overdue') {
        await db
          .update(storageRecords)
          .set({ status: 'Overdue' })
          .where(eq(storageRecords.id, st.id));
      }
      await upsertOpenAlert({
        alertType: 'Overdue Storage',
        severity: 'High',
        title: `Overdue storage in ${st.storageZone}`,
        description: `Planned removal date ${st.plannedRemovalDate} has passed with ${st.storedQty} ${st.unit} still on site.`,
        siteId: st.siteId,
        providerId: st.providerId,
        entityType: 'storage',
        entityId: st.id,
        isDemo,
      });
    }
  }

  // 3. Treatment mandatory docs, invoice price vs contract, quantity discrepancies
  const treatmentRows = await db
    .select()
    .from(treatments)
    .where(eq(treatments.isDemo, isDemo));
  const wasteRows = await db
    .select()
    .from(wasteRecords)
    .where(eq(wasteRecords.isDemo, isDemo));
  const docRows = await db
    .select()
    .from(documents)
    .where(eq(documents.isDemo, isDemo));

  const wasteMap = new Map(wasteRows.map((w) => [w.id, w]));

  for (const tr of treatmentRows) {
    const waste = wasteMap.get(tr.wasteRecordId);
    const trDocs = docRows.filter(
      (d) => d.entityType === 'treatment' && d.entityId === tr.id
    );

    if (waste) {
      const comp = computeDocumentationStatus(
        waste.classification,
        tr.bsdReference || waste.bsdReference,
        trDocs
      );
      if (tr.documentationStatus !== 'Validated' && tr.documentationStatus !== comp.status) {
        await db
          .update(treatments)
          .set({ documentationStatus: comp.status })
          .where(eq(treatments.id, tr.id));
      }

      if (comp.missingMandatory.length > 0) {
        await upsertOpenAlert({
          alertType: 'Missing Mandatory Document',
          severity: waste.classification === 'Hazardous' ? 'High' : 'Medium',
          title: `Missing mandatory docs for ${waste.reference}`,
          description: `Missing: ${comp.missingMandatory.join(', ')} (Collection ${tr.collectionRef}).`,
          siteId: tr.siteId,
          providerId: tr.providerId,
          entityType: 'treatment',
          entityId: tr.id,
          isDemo,
        });
      }
    }

    // Invoice price anomaly vs contract
    if (tr.providerId && tr.quantityTonnes > 0 && tr.treatmentCost > 0) {
      const unitCost = tr.treatmentCost / tr.quantityTonnes;
      const matchingContract = contractRows.find(
        (c) =>
          c.providerId === tr.providerId &&
          c.pricingUnit === '€/tonne' &&
          (c.siteId === null || c.siteId === tr.siteId)
      );
      if (matchingContract && unitCost > matchingContract.negotiatedPrice * 1.03) {
        await upsertOpenAlert({
          alertType: 'Invoice Price Anomaly',
          severity: 'High',
          title: `Invoice rate exceeds contract ${matchingContract.reference}`,
          description: `Billed €${unitCost.toFixed(2)}/t vs contractual €${matchingContract.negotiatedPrice.toFixed(2)}/t on ${tr.collectionRef}.`,
          siteId: tr.siteId,
          providerId: tr.providerId,
          entityType: 'treatment',
          entityId: tr.id,
          isDemo,
        });
      }
    }

    // Quantity discrepancy
    if (
      tr.invoicedQuantityTonnes !== null &&
      tr.invoicedQuantityTonnes !== undefined &&
      Math.abs(tr.invoicedQuantityTonnes - tr.quantityTonnes) >
        Math.max(0.05, tr.quantityTonnes * 0.03)
    ) {
      await upsertOpenAlert({
        alertType: 'Quantity Discrepancy',
        severity: 'Medium',
        title: `Quantity discrepancy on ${tr.collectionRef}`,
        description: `Collected ${tr.quantityTonnes.toFixed(2)} t vs invoiced ${tr.invoicedQuantityTonnes.toFixed(2)} t.`,
        siteId: tr.siteId,
        providerId: tr.providerId,
        entityType: 'treatment',
        entityId: tr.id,
        isDemo,
      });
    }
  }

  // 4. Missed scheduled collections
  const colRows = await db
    .select()
    .from(collections)
    .where(eq(collections.isDemo, isDemo));

  for (const col of colRows) {
    if (col.status === 'Missed') {
      await upsertOpenAlert({
        alertType: 'Missed Scheduled Collection',
        severity: 'Critical',
        title: `Missed collection ${col.collectionRef}`,
        description: `Scheduled pickup on ${col.scheduledDate || col.collectionDate} was not completed.`,
        siteId: col.siteId,
        providerId: col.providerId,
        entityType: 'collection',
        entityId: col.id,
        isDemo,
      });
    }
  }
}
