import { eq } from 'drizzle-orm';
import { db } from './index.ts';
import {
  auditLogs,
  collections,
  contracts,
  documents,
  providers,
  sites,
  storageRecords,
  treatments,
  wasteRecords,
} from './schema.ts';
import { runAnomalyDetection } from '../server/complianceEngine.ts';

function toBase64Doc(content: string): string {
  return Buffer.from(content, 'utf-8').toString('base64');
}

export async function ensureDemoSeeded() {
  const existingSites = await db
    .select()
    .from(sites)
    .where(eq(sites.isDemo, true))
    .limit(1);

  if (existingSites.length > 0) {
    return;
  }

  // 1. Sites
  const insertedSites = await db
    .insert(sites)
    .values([
      {
        code: 'SITE-LYO',
        name: 'Lyon Chemical Plant',
        location: 'Saint-Fons, Auvergne-Rhône-Alpes',
        managerName: 'Claire Moreau',
        isDemo: true,
      },
      {
        code: 'SITE-MRS',
        name: 'Marseille Logistics Hub',
        location: 'Fos-sur-Mer, Provence-Alpes-Côte d’Azur',
        managerName: 'Marc Lefèvre',
        isDemo: true,
      },
      {
        code: 'SITE-TLS',
        name: 'Toulouse Assembly Unit',
        location: 'Blagnac, Occitanie',
        managerName: 'Sophie Bernard',
        isDemo: true,
      },
    ])
    .returning();

  const [lyon, marseille, toulouse] = insertedSites;

  // 2. Providers
  const insertedProviders = await db
    .insert(providers)
    .values([
      {
        name: 'Chimirec Solvent Regeneration',
        contactName: 'Laurent Mercier',
        email: 'l.mercier@chimirec-demo.fr',
        phone: '+33 4 72 89 41 10',
        address: '14 Rue de l’Industrie, 69200 Vénissieux',
        acceptedWasteTypes: ['Hazardous', 'Solvents & Oils', 'Chemical Sludge'],
        treatmentServices: ['Regeneration', 'Incineration', 'Energy Recovery'],
        associatedSiteIds: [lyon.id, toulouse.id],
        trackdechetsSiret: '41289012300045',
        isDemo: true,
      },
      {
        name: 'Veolia Hazardous Solutions',
        contactName: 'Nathalie Girard',
        email: 'n.girard@veolia-demo.fr',
        phone: '+33 4 91 55 18 02',
        address: 'Zone Industrielle Caban, 13270 Fos-sur-Mer',
        acceptedWasteTypes: ['Hazardous', 'Non-Hazardous', 'WEEE & Batteries', 'Chemical Sludge'],
        treatmentServices: ['Incineration', 'Controlled Landfill', 'Energy Recovery', 'Recycling'],
        associatedSiteIds: [lyon.id, marseille.id, toulouse.id],
        trackdechetsSiret: '38912045600081',
        isDemo: true,
      },
      {
        name: 'Paprec Metal & Packaging',
        contactName: 'Julien Roux',
        email: 'j.roux@paprec-demo.fr',
        phone: '+33 5 61 44 92 30',
        address: '8 Avenue Marcel Dassault, 31700 Blagnac',
        acceptedWasteTypes: ['Non-Hazardous', 'Packaging Plastics', 'Cardboard & Paper', 'Scrap Metals'],
        treatmentServices: ['Recycling', 'Reuse'],
        associatedSiteIds: [lyon.id, marseille.id, toulouse.id],
        trackdechetsSiret: '44500981200019',
        isDemo: true,
      },
      {
        name: 'Suez Industrial Recovery',
        contactName: 'Hélène Dupont',
        email: 'h.dupont@suez-demo.fr',
        phone: '+33 4 78 60 33 77',
        address: '29 Boulevard Pierre Sémard, 69190 Saint-Fons',
        acceptedWasteTypes: ['Non-Hazardous', 'Hazardous', 'Packaging Plastics', 'Solvents & Oils'],
        treatmentServices: ['Recycling', 'Energy Recovery', 'Regeneration', 'Controlled Landfill'],
        associatedSiteIds: [lyon.id, marseille.id],
        trackdechetsSiret: '50192837400033',
        isDemo: true,
      },
    ])
    .returning();

  const [chimirec, veolia, paprec, suez] = insertedProviders;

  // 3. Contracts (relative to current 2026-12-07 date so 30/60/90/expired alerts work dynamically)
  const addDays = (days: number) => {
    const d = new Date('2026-12-07T00:00:00Z');
    d.setUTCDate(d.getUTCDate() + days);
    return d.toISOString().slice(0, 10);
  };

  await db.insert(contracts).values([
    {
      reference: 'CTR-2025-CHM-01',
      providerId: chimirec.id,
      siteId: lyon.id,
      startDate: '2025-01-01',
      endDate: addDays(22), // 30-day alert
      negotiatedPrice: 245,
      pricingUnit: '€/tonne',
      wasteCategories: ['Solvents & Oils', 'Chemical Sludge'],
      status: 'Expiring Soon',
      notes: 'Includes closed-loop solvent regeneration rebate.',
      isDemo: true,
    },
    {
      reference: 'CTR-2025-VEO-02',
      providerId: veolia.id,
      siteId: marseille.id,
      startDate: '2025-02-01',
      endDate: addDays(51), // 60-day alert
      negotiatedPrice: 310,
      pricingUnit: '€/tonne',
      wasteCategories: ['Chemical Sludge', 'WEEE & Batteries'],
      status: 'Expiring Soon',
      notes: 'High-temperature thermal destruction & stabilization.',
      isDemo: true,
    },
    {
      reference: 'CTR-2025-SUEZ-03',
      providerId: suez.id,
      siteId: lyon.id,
      startDate: '2025-03-01',
      endDate: addDays(82), // 90-day alert
      negotiatedPrice: 115,
      pricingUnit: '€/tonne',
      wasteCategories: ['Packaging Plastics', 'Cardboard & Paper'],
      status: 'Expiring Soon',
      notes: 'SRF energy recovery + polymer sorting.',
      isDemo: true,
    },
    {
      reference: 'CTR-2024-VEO-09',
      providerId: veolia.id,
      siteId: toulouse.id,
      startDate: '2024-10-01',
      endDate: addDays(-12), // Expired!
      negotiatedPrice: 290,
      pricingUnit: '€/tonne',
      wasteCategories: ['WEEE & Batteries', 'Solvents & Oils'],
      status: 'Expired',
      notes: 'Pending addendum signature for 2027 extension.',
      isDemo: true,
    },
    {
      reference: 'CTR-2026-PAP-04',
      providerId: paprec.id,
      siteId: null, // Group-wide
      startDate: '2026-01-01',
      endDate: addDays(290),
      negotiatedPrice: 65,
      pricingUnit: '€/tonne',
      wasteCategories: ['Scrap Metals', 'Cardboard & Paper', 'Packaging Plastics'],
      status: 'Active',
      notes: 'Multi-site valorization agreement with metal index rebate.',
      isDemo: true,
    },
  ]);

  // 4. Waste records across 2026 (Jan - Dec) and 2025 baseline for comparisons
  const wasteSeed = [
    // Jan - Jun 2026
    {
      reference: 'WST-2026-0101',
      wasteCode: '14 06 03*',
      designation: 'Spent chlorinated & aromatic solvents',
      classification: 'Hazardous',
      category: 'Solvents & Oils',
      quantity: 14.8,
      unit: 'tonnes',
      generationDate: '2026-01-14',
      siteId: lyon.id,
      storageLocation: 'Zone A - Flammable Solvents',
      treatmentDestination: 'Chimirec Regeneration Unit Vénissieux',
      providerId: chimirec.id,
      bsdReference: 'BSD-2026-88101',
      bsdStatus: 'Processed',
      treatmentStatus: 'Recycled',
      treatmentType: 'Regeneration',
      treatmentCost: 3580,
      transportCost: 620,
      salesRevenue: 1120,
      invoicedQty: 14.8,
      docStatus: 'Complete',
      recoveryRate: 92,
    },
    {
      reference: 'WST-2026-0102',
      wasteCode: '17 04 05',
      designation: 'Stamped steel & alloy production offcuts',
      classification: 'Non-Hazardous',
      category: 'Scrap Metals',
      quantity: 32.5,
      unit: 'tonnes',
      generationDate: '2026-01-22',
      siteId: toulouse.id,
      storageLocation: 'Zone D - Ferrous Scrap Yard',
      treatmentDestination: 'Paprec Foundry Sorting Blagnac',
      providerId: paprec.id,
      bsdReference: '',
      bsdStatus: 'Not Required',
      treatmentStatus: 'Recycled',
      treatmentType: 'Recycling',
      treatmentCost: 420,
      transportCost: 480,
      salesRevenue: 5850,
      invoicedQty: 32.5,
      docStatus: 'Validated',
      recoveryRate: 98,
    },
    {
      reference: 'WST-2026-0201',
      wasteCode: '15 01 02',
      designation: 'HDPE & stretch wrap industrial packaging',
      classification: 'Non-Hazardous',
      category: 'Packaging Plastics',
      quantity: 18.4,
      unit: 'tonnes',
      generationDate: '2026-02-11',
      siteId: marseille.id,
      storageLocation: 'Zone C - Recyclable Polymers',
      treatmentDestination: 'Paprec Polymer Pelletizing',
      providerId: paprec.id,
      bsdReference: '',
      bsdStatus: 'Not Required',
      treatmentStatus: 'Recycled',
      treatmentType: 'Recycling',
      treatmentCost: 780,
      transportCost: 390,
      salesRevenue: 2450,
      invoicedQty: 18.4,
      docStatus: 'Complete',
      recoveryRate: 90,
    },
    {
      reference: 'WST-2026-0301',
      wasteCode: '13 02 05*',
      designation: 'Mineral-based hydraulic & gear oils',
      classification: 'Hazardous',
      category: 'Solvents & Oils',
      quantity: 9.6,
      unit: 'tonnes',
      generationDate: '2026-03-09',
      siteId: lyon.id,
      storageLocation: 'Zone A - Flammable Solvents',
      treatmentDestination: 'Chimirec Re-Refining Plant',
      providerId: chimirec.id,
      bsdReference: 'BSD-2026-88304',
      bsdStatus: 'Processed',
      treatmentStatus: 'Treated',
      treatmentType: 'Regeneration',
      treatmentCost: 2350,
      transportCost: 440,
      salesRevenue: 890,
      invoicedQty: 9.6,
      docStatus: 'Complete',
      recoveryRate: 88,
    },
    {
      reference: 'WST-2026-0401',
      wasteCode: '15 01 01',
      designation: 'Corrugated cardboard & kraft pallet liners',
      classification: 'Non-Hazardous',
      category: 'Cardboard & Paper',
      quantity: 26.2,
      unit: 'tonnes',
      generationDate: '2026-04-16',
      siteId: marseille.id,
      storageLocation: 'Zone C - Recyclable Polymers',
      treatmentDestination: 'Paprec Paper Mill Recovery',
      providerId: paprec.id,
      bsdReference: '',
      bsdStatus: 'Not Required',
      treatmentStatus: 'Recycled',
      treatmentType: 'Recycling',
      treatmentCost: 310,
      transportCost: 360,
      salesRevenue: 2880,
      invoicedQty: 26.2,
      docStatus: 'Complete',
      recoveryRate: 96,
    },
    {
      reference: 'WST-2026-0501',
      wasteCode: '08 01 11*',
      designation: 'Waste paint & varnish containing organic solvents',
      classification: 'Hazardous',
      category: 'Chemical Sludge',
      quantity: 11.2,
      unit: 'tonnes',
      generationDate: '2026-05-19',
      siteId: toulouse.id,
      storageLocation: 'Zone B - Bunded Hazardous Bay',
      treatmentDestination: 'Veolia High-Temp Incinerator',
      providerId: veolia.id,
      bsdReference: 'BSD-2026-88512',
      bsdStatus: 'Processed',
      treatmentStatus: 'Treated',
      treatmentType: 'Incineration',
      treatmentCost: 3920,
      transportCost: 590,
      salesRevenue: 0,
      invoicedQty: 11.2,
      docStatus: 'Complete',
      recoveryRate: 15,
    },
    {
      reference: 'WST-2026-0601',
      wasteCode: '15 01 10*',
      designation: 'Contaminated IBC totes & steel chemical drums',
      classification: 'Hazardous',
      category: 'Packaging Plastics',
      quantity: 8.4,
      unit: 'tonnes',
      generationDate: '2026-06-12',
      siteId: lyon.id,
      storageLocation: 'Zone B - Bunded Hazardous Bay',
      treatmentDestination: 'Suez Drum Reconditioning Center',
      providerId: suez.id,
      bsdReference: 'BSD-2026-88619',
      bsdStatus: 'Processed',
      treatmentStatus: 'Recycled',
      treatmentType: 'Reuse',
      treatmentCost: 1480,
      transportCost: 340,
      salesRevenue: 620,
      invoicedQty: 8.4,
      docStatus: 'Complete',
      recoveryRate: 85,
    },
    // Jul - Oct 2026
    {
      reference: 'WST-2026-0701',
      wasteCode: '19 08 13*',
      designation: 'Aqueous chemical treatment sludge',
      classification: 'Hazardous',
      category: 'Chemical Sludge',
      quantity: 16.5,
      unit: 'tonnes',
      generationDate: '2026-07-18',
      siteId: marseille.id,
      storageLocation: 'Zone B - Bunded Hazardous Bay',
      treatmentDestination: 'Veolia Class 1 Stabilization',
      providerId: veolia.id,
      bsdReference: 'BSD-2026-88721',
      bsdStatus: 'Processed',
      treatmentStatus: 'Treated',
      treatmentType: 'Controlled Landfill',
      treatmentCost: 4850,
      transportCost: 720,
      salesRevenue: 0,
      invoicedQty: 16.5,
      docStatus: 'Complete',
      recoveryRate: 0,
    },
    {
      reference: 'WST-2026-0801',
      wasteCode: '17 04 02',
      designation: 'Aerospace aluminum milling shavings',
      classification: 'Non-Hazardous',
      category: 'Scrap Metals',
      quantity: 28.0,
      unit: 'tonnes',
      generationDate: '2026-08-24',
      siteId: toulouse.id,
      storageLocation: 'Zone D - Ferrous Scrap Yard',
      treatmentDestination: 'Paprec Non-Ferrous Smelter',
      providerId: paprec.id,
      bsdReference: '',
      bsdStatus: 'Not Required',
      treatmentStatus: 'Recycled',
      treatmentType: 'Recycling',
      treatmentCost: 350,
      transportCost: 410,
      salesRevenue: 9800,
      invoicedQty: 28.0,
      docStatus: 'Validated',
      recoveryRate: 99,
    },
    {
      reference: 'WST-2026-0901',
      wasteCode: '15 02 02*',
      designation: 'Oil-soaked absorbents & PPE wipes',
      classification: 'Hazardous',
      category: 'Solvents & Oils',
      quantity: 7.5,
      unit: 'tonnes',
      generationDate: '2026-09-14',
      siteId: lyon.id,
      storageLocation: 'Zone B - Bunded Hazardous Bay',
      treatmentDestination: 'Suez Co-Processing Cement Kiln',
      providerId: suez.id,
      bsdReference: 'BSD-2026-88902',
      bsdStatus: 'Received',
      treatmentStatus: 'Treated',
      treatmentType: 'Energy Recovery',
      treatmentCost: 1950,
      transportCost: 320,
      salesRevenue: 0,
      invoicedQty: 8.3, // Triggers quantity discrepancy anomaly!
      docStatus: 'Awaiting confirmation',
      recoveryRate: 62,
    },
    {
      reference: 'WST-2026-1001',
      wasteCode: '20 01 36',
      designation: 'Decommissioned industrial control panels (WEEE)',
      classification: 'Non-Hazardous',
      category: 'WEEE & Batteries',
      quantity: 12.6,
      unit: 'tonnes',
      generationDate: '2026-10-19',
      siteId: toulouse.id,
      storageLocation: 'Zone C - Recyclable Polymers',
      treatmentDestination: 'Veolia WEEE Dismantling',
      providerId: veolia.id,
      bsdReference: '',
      bsdStatus: 'Not Required',
      treatmentStatus: 'Recycled',
      treatmentType: 'Recycling',
      treatmentCost: 1120,
      transportCost: 390,
      salesRevenue: 1980,
      invoicedQty: 12.6,
      docStatus: 'Complete',
      recoveryRate: 86,
    },
    // Nov - Dec 2026 (current & previous month comparisons!)
    {
      reference: 'WST-2026-1101',
      wasteCode: '14 06 03*',
      designation: 'Recovered acetone & washdown solvent batch',
      classification: 'Hazardous',
      category: 'Solvents & Oils',
      quantity: 13.4,
      unit: 'tonnes',
      generationDate: '2026-11-12',
      siteId: lyon.id,
      storageLocation: 'Zone A - Flammable Solvents',
      treatmentDestination: 'Chimirec Distillation Unit',
      providerId: chimirec.id,
      bsdReference: 'BSD-2026-89114',
      bsdStatus: 'Processed',
      treatmentStatus: 'Recycled',
      treatmentType: 'Regeneration',
      treatmentCost: 3890, // Rate 290/t > 245/t contract -> triggers Invoice Price Anomaly!
      transportCost: 540,
      salesRevenue: 1240,
      invoicedQty: 13.4,
      docStatus: 'Complete',
      recoveryRate: 91,
    },
    {
      reference: 'WST-2026-1102',
      wasteCode: '15 01 02',
      designation: 'Clean polypropylene big-bags & strapping',
      classification: 'Non-Hazardous',
      category: 'Packaging Plastics',
      quantity: 21.8,
      unit: 'tonnes',
      generationDate: '2026-11-18',
      siteId: marseille.id,
      storageLocation: 'Zone C - Recyclable Polymers',
      treatmentDestination: 'Paprec Polymer Recovery',
      providerId: paprec.id,
      bsdReference: '',
      bsdStatus: 'Not Required',
      treatmentStatus: 'Recycled',
      treatmentType: 'Recycling',
      treatmentCost: 890,
      transportCost: 420,
      salesRevenue: 3150,
      invoicedQty: 21.8,
      docStatus: 'Complete',
      recoveryRate: 93,
    },
    {
      reference: 'WST-2026-1103',
      wasteCode: '16 06 01*',
      designation: 'Forklift lead-acid & lithium traction batteries',
      classification: 'Hazardous',
      category: 'WEEE & Batteries',
      quantity: 6.2,
      unit: 'tonnes',
      generationDate: '2026-11-25',
      siteId: marseille.id,
      storageLocation: 'Zone B - Bunded Hazardous Bay',
      treatmentDestination: 'Veolia Battery Smelter',
      providerId: veolia.id,
      bsdReference: 'BSD-2026-89140',
      bsdStatus: 'Sent',
      treatmentStatus: 'In Treatment',
      treatmentType: 'Recycling',
      treatmentCost: 1240,
      transportCost: 380,
      salesRevenue: 1650,
      invoicedQty: 6.2,
      docStatus: 'BSD pending',
      recoveryRate: 94,
    },
    {
      reference: 'WST-2026-1201',
      wasteCode: '14 06 03*',
      designation: 'Spent xylene degreasing solvent',
      classification: 'Hazardous',
      category: 'Solvents & Oils',
      quantity: 10.5,
      unit: 'tonnes',
      generationDate: '2026-12-02',
      siteId: lyon.id,
      storageLocation: 'Zone A - Flammable Solvents',
      treatmentDestination: 'Chimirec Regeneration Unit Vénissieux',
      providerId: chimirec.id,
      bsdReference: 'BSD-2026-89201',
      bsdStatus: 'Sealed',
      treatmentStatus: 'In Storage',
      treatmentType: 'Regeneration',
      treatmentCost: 2570,
      transportCost: 450,
      salesRevenue: 940,
      invoicedQty: 10.5,
      docStatus: 'Missing documents',
      recoveryRate: 90,
    },
    {
      reference: 'WST-2026-1202',
      wasteCode: '17 04 05',
      designation: 'Stainless steel machining turnings',
      classification: 'Non-Hazardous',
      category: 'Scrap Metals',
      quantity: 24.6,
      unit: 'tonnes',
      generationDate: '2026-12-03',
      siteId: toulouse.id,
      storageLocation: 'Zone D - Ferrous Scrap Yard',
      treatmentDestination: 'Paprec Foundry Sorting Blagnac',
      providerId: paprec.id,
      bsdReference: '',
      bsdStatus: 'Not Required',
      treatmentStatus: 'Recycled',
      treatmentType: 'Recycling',
      treatmentCost: 320,
      transportCost: 350,
      salesRevenue: 6420,
      invoicedQty: 24.6,
      docStatus: 'Complete',
      recoveryRate: 98,
    },
    {
      reference: 'WST-2026-1203',
      wasteCode: '15 01 01',
      designation: 'Sorted baled warehouse cardboard',
      classification: 'Non-Hazardous',
      category: 'Cardboard & Paper',
      quantity: 15.2,
      unit: 'tonnes',
      generationDate: '2026-12-04',
      siteId: marseille.id,
      storageLocation: 'Zone C - Recyclable Polymers',
      treatmentDestination: 'Suez Paper Recycling Hub',
      providerId: suez.id,
      bsdReference: '',
      bsdStatus: 'Not Required',
      treatmentStatus: 'Awaiting Collection',
      treatmentType: 'Recycling',
      treatmentCost: 240,
      transportCost: 290,
      salesRevenue: 1820,
      invoicedQty: 15.2,
      docStatus: 'Partially complete',
      recoveryRate: 95,
    },
    {
      reference: 'WST-2026-1204',
      wasteCode: '08 01 11*',
      designation: 'Epoxy resin & curing agent residues',
      classification: 'Hazardous',
      category: 'Chemical Sludge',
      quantity: 5.8,
      unit: 'tonnes',
      generationDate: '2026-12-05',
      siteId: toulouse.id,
      storageLocation: 'Zone B - Bunded Hazardous Bay',
      treatmentDestination: 'Veolia Thermal Recovery',
      providerId: veolia.id,
      bsdReference: 'BSD-2026-89215',
      bsdStatus: 'Draft',
      treatmentStatus: 'In Storage',
      treatmentType: 'Energy Recovery',
      treatmentCost: 1850,
      transportCost: 390,
      salesRevenue: 0,
      invoicedQty: 5.8,
      docStatus: 'Missing documents',
      recoveryRate: 58,
    },
  ];

  // Insert waste records + linked storage, collections, treatments & docs
  let colIndex = 1;
  for (const w of wasteSeed) {
    const [insertedWaste] = await db
      .insert(wasteRecords)
      .values({
        reference: w.reference,
        wasteCode: w.wasteCode,
        designation: w.designation,
        classification: w.classification,
        category: w.category,
        quantity: w.quantity,
        unit: w.unit,
        quantityTonnes: w.quantity,
        generationDate: w.generationDate,
        siteId: w.siteId,
        storageLocation: w.storageLocation,
        treatmentDestination: w.treatmentDestination,
        providerId: w.providerId,
        bsdReference: w.bsdReference || null,
        bsdStatus: w.bsdStatus,
        treatmentStatus: w.treatmentStatus,
        comments: `Generated at ${w.storageLocation}`,
        isDemo: true,
        createdByUid: 'demo-seed',
      })
      .returning();

    // Storage record
    const isOldUnremoved =
      w.reference === 'WST-2026-1103' || w.reference === 'WST-2026-1201';
    const plannedRemoval =
      w.reference === 'WST-2026-1103'
        ? '2026-12-01' // Overdue!
        : w.reference === 'WST-2026-1201'
          ? '2026-12-10'
          : w.generationDate;
    const storageStatus =
      w.reference === 'WST-2026-1103'
        ? 'Overdue'
        : w.treatmentStatus === 'In Storage'
          ? 'In storage'
          : w.treatmentStatus === 'Awaiting Collection'
            ? 'Awaiting collection'
            : 'Removed';

    await db.insert(storageRecords).values({
      wasteRecordId: insertedWaste.id,
      siteId: w.siteId,
      storageZone: w.storageLocation,
      generatedQty: w.quantity,
      storedQty: storageStatus === 'Removed' ? 0 : w.quantity,
      unit: w.unit,
      startDate: w.generationDate,
      plannedRemovalDate: plannedRemoval,
      actualRemovalDate: storageStatus === 'Removed' ? w.generationDate : null,
      destination: w.treatmentDestination,
      providerId: w.providerId,
      status: storageStatus,
      transferHistory: isOldUnremoved
        ? [
            {
              date: w.generationDate,
              fromZone: 'Production Line Buffer',
              toZone: w.storageLocation,
              quantity: w.quantity,
              note: 'Initial containment transfer',
            },
          ]
        : [],
      isDemo: true,
    });

    // Collection + Treatment
    const colRef = `COL-2026-${String(colIndex).padStart(3, '0')}`;
    const isMissed = w.reference === 'WST-2026-1203';
    const [insertedCol] = await db
      .insert(collections)
      .values({
        collectionRef: colRef,
        wasteRecordId: insertedWaste.id,
        siteId: w.siteId,
        providerId: w.providerId,
        collectionDate: w.generationDate,
        scheduledDate: w.generationDate,
        quantityTonnes: w.quantity,
        bsdReference: w.bsdReference || null,
        destination: w.treatmentDestination,
        status: isMissed
          ? 'Missed'
          : w.treatmentStatus === 'In Storage'
            ? 'Scheduled'
            : 'Completed',
        isDemo: true,
      })
      .returning();

    const netCost = w.treatmentCost + w.transportCost - w.salesRevenue;
    const [insertedTr] = await db
      .insert(treatments)
      .values({
        collectionRef: colRef,
        wasteRecordId: insertedWaste.id,
        collectionId: insertedCol.id,
        siteId: w.siteId,
        providerId: w.providerId,
        bsdReference: w.bsdReference || null,
        treatmentType: w.treatmentType,
        quantityTonnes: w.quantity,
        treatmentDate: w.generationDate,
        treatmentCost: w.treatmentCost,
        transportCost: w.transportCost,
        salesRevenue: w.salesRevenue,
        netCost,
        invoicedQuantityTonnes: w.invoicedQty,
        documentationStatus: w.docStatus,
        recoveryRatePct: w.recoveryRate,
        notes: `Processed under ${w.treatmentType} pathway`,
        isDemo: true,
      })
      .returning();

    // Seed mandatory & supporting documents for complete/validated records
    if (w.docStatus === 'Complete' || w.docStatus === 'Validated') {
      const docsToInsert = [
        {
          documentType: 'Weighing ticket',
          isMandatory: true,
          fileName: `${w.reference}_weighing_ticket.txt`,
          ref: `WT-${colIndex}01`,
        },
        {
          documentType: 'Waste reception confirmation',
          isMandatory: true,
          fileName: `${w.reference}_reception_conf.txt`,
          ref: `RC-${colIndex}02`,
        },
        {
          documentType: 'Final treatment/recovery certificate',
          isMandatory: true,
          fileName: `${w.reference}_recovery_cert.txt`,
          ref: `CERT-${colIndex}03`,
        },
        {
          documentType: 'Provider invoice',
          isMandatory: false,
          fileName: `${w.reference}_invoice.txt`,
          ref: `INV-${colIndex}04`,
        },
      ];
      if (w.classification === 'Hazardous') {
        docsToInsert.unshift({
          documentType: 'BSD / Trackdéchets',
          isMandatory: true,
          fileName: `${w.bsdReference || w.reference}_bsd.txt`,
          ref: w.bsdReference || `BSD-${colIndex}`,
        });
      }

      await db.insert(documents).values(
        docsToInsert.map((d) => ({
          entityType: 'treatment',
          entityId: insertedTr.id,
          documentType: d.documentType,
          isMandatory: d.isMandatory,
          documentRef: d.ref,
          fileName: d.fileName,
          mimeType: 'text/plain',
          fileSize: 256,
          version: 1,
          fileDataBase64: toBase64Doc(
            `WasteTrack Compliance Document\nRef: ${d.ref}\nType: ${d.documentType}\nWaste: ${w.reference} (${w.wasteCode})\nDesignation: ${w.designation}\nQuantity: ${w.quantity} ${w.unit}\nDate: ${w.generationDate}\nStatus: Verified\n`
          ),
          uploadedByUid: 'demo-seed',
          uploadedByEmail: 'compliance@wastetrack.demo',
          uploadDate: w.generationDate,
          isDemo: true,
        }))
      );
    } else if (w.docStatus === 'Partially complete' || w.docStatus === 'Awaiting confirmation') {
      await db.insert(documents).values([
        {
          entityType: 'treatment',
          entityId: insertedTr.id,
          documentType: 'Weighing ticket',
          isMandatory: true,
          documentRef: `WT-${colIndex}01`,
          fileName: `${w.reference}_weighing_ticket.txt`,
          mimeType: 'text/plain',
          fileSize: 180,
          version: 1,
          fileDataBase64: toBase64Doc(
            `Weighing Ticket ${w.reference}\nMeasured Weight: ${w.quantity} t\nDate: ${w.generationDate}`
          ),
          uploadedByUid: 'demo-seed',
          uploadedByEmail: 'compliance@wastetrack.demo',
          uploadDate: w.generationDate,
          isDemo: true,
        },
      ]);
    }

    colIndex++;
  }

  // Initial audit trail entries
  await db.insert(auditLogs).values([
    {
      entityType: 'system',
      entityId: 1,
      action: 'CREATE',
      summary: 'Initialized WasteTrack demonstration industrial dataset across 3 sites and 4 providers.',
      actorEmail: 'system@wastetrack.io',
      timestamp: '2026-12-07T08:00:00Z',
    },
  ]);

  // Run automatic anomaly detection on demo dataset
  await runAnomalyDetection(true);
}
