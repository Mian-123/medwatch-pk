import { connectToDatabase } from "@/lib/mongodb";
import { normalizeBatch } from "@/lib/normalize";
import {
  ManufacturerRiskScore,
  PharmacyInventory,
  RegulatoryAlert,
  type DefectClass,
  type PharmacyInventory as PharmacyInventoryRecord,
  type RegulatoryAlert as RegulatoryAlertRecord,
} from "@/models";

type AlertSeed = Omit<RegulatoryAlertRecord, "createdAt">;

const alertSeeds: AlertSeed[] = [
  {
    alertNo: "DEMO-DRAP-2026-001",
    source: "DRAP",
    publishDate: new Date("2026-01-18T00:00:00.000Z"),
    alertType: "BATCH_RECALL",
    brandName: "Reliefa",
    genericSalt: "Paracetamol",
    dosageStrength: "500mg",
    manufacturer: "Crescent Pharma Labs",
    batchNumbers: ["CRP24001"],
    defectClass: "SUBSTANDARD",
    failureRootCause: "Sample dissolution test below the illustrative acceptance limit.",
    visualMarkers: ["Blister foil has a faint silver crescent emblem."],
    sourceUrl: "https://example.com/demo-alerts/DEMO-DRAP-2026-001",
    pdfUrl: null,
    rawText:
      "[SYNTHETIC DEMO DATA] Illustrative batch recall for training and development; not an actual DRAP notice.",
  },
  {
    alertNo: "DEMO-DRAP-2026-002",
    source: "DRAP",
    publishDate: new Date("2026-02-11T00:00:00.000Z"),
    alertType: "BATCH_RECALL",
    brandName: "Cardiozen",
    genericSalt: "Amlodipine",
    dosageStrength: "5mg",
    manufacturer: "Darya Therapeutics",
    batchNumbers: ["DTX26104"],
    defectClass: "PACKAGING_DEFECT",
    failureRootCause: "Illustrative packaging investigation found inconsistent lot coding.",
    visualMarkers: ["Batch code is printed near the right edge of the foil."],
    sourceUrl: "https://example.com/demo-alerts/DEMO-DRAP-2026-002",
    pdfUrl: null,
    rawText:
      "[SYNTHETIC DEMO DATA] Illustrative batch-specific packaging notice; not an actual DRAP notice.",
  },
  {
    alertNo: "DEMO-DRAP-2026-003",
    source: "DRAP",
    publishDate: new Date("2026-03-04T00:00:00.000Z"),
    alertType: "UNREGISTERED_BANNED",
    brandName: "Nervion-X",
    genericSalt: "Pregabalin",
    dosageStrength: "75mg",
    manufacturer: "Unknown",
    batchNumbers: [],
    defectClass: "UNREGISTERED",
    failureRootCause: "Product represented as a medicine without a verifiable registration.",
    visualMarkers: ["No verifiable registration number on the sample carton."],
    sourceUrl: "https://example.com/demo-alerts/DEMO-DRAP-2026-003",
    pdfUrl: null,
    rawText:
      "[SYNTHETIC DEMO DATA] Illustrative blanket notice concerning an unregistered product; not an actual DRAP notice.",
  },
  {
    alertNo: "DEMO-DRAP-2026-004",
    source: "DRAP",
    publishDate: new Date("2026-04-15T00:00:00.000Z"),
    alertType: "SPURIOUS_FALSIFIED",
    brandName: "Gastrocalm",
    genericSalt: "Omeprazole",
    dosageStrength: "20mg",
    manufacturer: "Saffron Biocare",
    batchNumbers: [],
    defectClass: "SPURIOUS",
    failureRootCause: "Packaging and tablet markings do not match the illustrative reference sample.",
    visualMarkers: ["Carton uses a teal band instead of the reference navy band."],
    sourceUrl: "https://example.com/demo-alerts/DEMO-DRAP-2026-004",
    pdfUrl: null,
    rawText:
      "[SYNTHETIC DEMO DATA] Illustrative blanket spurious-product alert; not an actual DRAP notice.",
  },
  {
    alertNo: "DEMO-DTL-2026-005",
    source: "DTL_PUNJAB",
    publishDate: new Date("2026-05-07T00:00:00.000Z"),
    alertType: "BATCH_RECALL",
    brandName: "Cefraxin",
    genericSalt: "Cefixime",
    dosageStrength: "200mg",
    manufacturer: "IndusMed Laboratories",
    batchNumbers: ["IMS26001"],
    defectClass: "SUBSTANDARD",
    failureRootCause: "Illustrative sample failed an assay specification.",
    visualMarkers: ["Lot number appears below the blue band on the carton."],
    sourceUrl: "https://example.com/demo-alerts/DEMO-DTL-2026-005",
    pdfUrl: null,
    rawText:
      "[SYNTHETIC DEMO DATA] Illustrative Punjab testing-laboratory batch notice; not an actual DTL notice.",
  },
  {
    alertNo: "DEMO-DTL-2026-006",
    source: "DTL_PUNJAB",
    publishDate: new Date("2026-06-19T00:00:00.000Z"),
    alertType: "SPURIOUS_FALSIFIED",
    brandName: "Glycomet",
    genericSalt: "Metformin hydrochloride",
    dosageStrength: "500mg",
    manufacturer: "Pakwell Pharma",
    batchNumbers: [],
    defectClass: "SPURIOUS",
    failureRootCause: "Illustrative market sample showed inconsistent tablet imprint and carton details.",
    visualMarkers: ["Tablet imprint differs from the example reference image."],
    sourceUrl: "https://example.com/demo-alerts/DEMO-DTL-2026-006",
    pdfUrl: null,
    rawText:
      "[SYNTHETIC DEMO DATA] Illustrative blanket spurious-product notice; not an actual DTL notice.",
  },
  {
    alertNo: "DEMO-DTL-2026-007",
    source: "DTL_PUNJAB",
    publishDate: new Date("2026-07-23T00:00:00.000Z"),
    alertType: "COLD_CHAIN_ADVISORY",
    brandName: "InsuSure",
    genericSalt: "Human insulin",
    dosageStrength: "100IU/ml",
    manufacturer: "ValleyCare Labs",
    batchNumbers: ["VCL26007"],
    defectClass: "SUBSTANDARD",
    failureRootCause: "Illustrative temperature excursion recorded during distribution.",
    visualMarkers: ["Temperature indicator on the pack is outside its example range."],
    sourceUrl: "https://example.com/demo-alerts/DEMO-DTL-2026-007",
    pdfUrl: null,
    rawText:
      "[SYNTHETIC DEMO DATA] Illustrative cold-chain advisory; not an actual DTL notice.",
  },
  {
    alertNo: "DEMO-FDA-2026-008",
    source: "US_FDA",
    publishDate: new Date("2026-08-09T00:00:00.000Z"),
    alertType: "BATCH_RECALL",
    brandName: "Clearfen",
    genericSalt: "Ibuprofen",
    dosageStrength: "200mg",
    manufacturer: "NorthStar Therapeutics",
    batchNumbers: ["NST26881"],
    defectClass: "CONTAMINATION",
    failureRootCause: "Illustrative testing detected a trace contaminant in a finished batch.",
    visualMarkers: ["Bottle cap has a small white lot label."],
    sourceUrl: "https://example.com/demo-alerts/DEMO-FDA-2026-008",
    pdfUrl: null,
    rawText:
      "[SYNTHETIC DEMO DATA] Fictional FDA-style training record; not an actual FDA recall.",
  },
  {
    alertNo: "DEMO-FDA-2026-009",
    source: "US_FDA",
    publishDate: new Date("2026-09-12T00:00:00.000Z"),
    alertType: "UNREGISTERED_BANNED",
    brandName: "SlimPro Max",
    genericSalt: "Undeclared active ingredients",
    dosageStrength: "Not stated",
    manufacturer: "Unknown",
    batchNumbers: [],
    defectClass: "UNREGISTERED",
    failureRootCause: "Illustrative product label omits verifiable ingredients and registration details.",
    visualMarkers: ["No manufacturer address is shown on the example label."],
    sourceUrl: "https://example.com/demo-alerts/DEMO-FDA-2026-009",
    pdfUrl: null,
    rawText:
      "[SYNTHETIC DEMO DATA] Fictional FDA-style training record; not an actual FDA notice.",
  },
  {
    alertNo: "DEMO-SFDA-2026-010",
    source: "SFDA",
    publishDate: new Date("2026-10-03T00:00:00.000Z"),
    alertType: "BATCH_RECALL",
    brandName: "Rehydra-ORS",
    genericSalt: "Oral rehydration salts",
    dosageStrength: "20.5g sachet",
    manufacturer: "BioVale Laboratories",
    batchNumbers: ["BVL26119"],
    defectClass: "SUBSTANDARD",
    failureRootCause: "Illustrative batch showed a deviation in prepared-solution pH.",
    visualMarkers: ["Sachet has a pale green diagonal stripe."],
    sourceUrl: "https://example.com/demo-alerts/DEMO-SFDA-2026-010",
    pdfUrl: null,
    rawText:
      "[SYNTHETIC DEMO DATA] Fictional SFDA-style training record; not an actual SFDA recall.",
  },
  {
    alertNo: "DEMO-SFDA-2026-011",
    source: "SFDA",
    publishDate: new Date("2026-11-06T00:00:00.000Z"),
    alertType: "SPURIOUS_FALSIFIED",
    brandName: "D3Plus",
    genericSalt: "Cholecalciferol",
    dosageStrength: "2000IU",
    manufacturer: "ValleyCare Labs",
    batchNumbers: [],
    defectClass: "SPURIOUS",
    failureRootCause: "Illustrative market sample has a counterfeit security seal.",
    visualMarkers: ["Hologram repeats the word SAMPLE in the training artwork."],
    sourceUrl: "https://example.com/demo-alerts/DEMO-SFDA-2026-011",
    pdfUrl: null,
    rawText:
      "[SYNTHETIC DEMO DATA] Fictional SFDA-style training record; not an actual SFDA notice.",
  },
  {
    alertNo: "DEMO-DRAP-2026-012",
    source: "DRAP",
    publishDate: new Date("2026-12-01T00:00:00.000Z"),
    alertType: "BATCH_RECALL",
    brandName: "ParaSure",
    genericSalt: "Paracetamol",
    dosageStrength: "500mg",
    manufacturer: "MedAxis Pakistan",
    batchNumbers: ["MAP26129"],
    defectClass: "PACKAGING_DEFECT",
    failureRootCause: "Illustrative blister seal inspection found incomplete edge bonding.",
    visualMarkers: ["One blister corner may appear partially lifted."],
    sourceUrl: "https://example.com/demo-alerts/DEMO-DRAP-2026-012",
    pdfUrl: null,
    rawText:
      "[SYNTHETIC DEMO DATA] Illustrative batch packaging record; not an actual DRAP notice.",
  },
];

type ProductSeed = {
  skuCode: string;
  brandName: string;
  genericSalt: string;
  dosageStrength: string;
  manufacturer: string;
  batchPrefix: string;
  unitPurchasePricePkr: number;
  unitMrpPkr: number;
};

const inventoryProducts: ProductSeed[] = [
  {
    skuCode: "TAB-PARA-500-001",
    brandName: "Reliefa",
    genericSalt: "Paracetamol",
    dosageStrength: "500mg",
    manufacturer: "Crescent Pharma Labs",
    batchPrefix: "CRP240",
    unitPurchasePricePkr: 2.4,
    unitMrpPkr: 3,
  },
  {
    skuCode: "TAB-PARA-500-002",
    brandName: "ParaSure",
    genericSalt: "Paracetamol",
    dosageStrength: "500mg",
    manufacturer: "MedAxis Pakistan",
    batchPrefix: "MAP261",
    unitPurchasePricePkr: 2.7,
    unitMrpPkr: 3.5,
  },
  {
    skuCode: "TAB-AMLO-5-001",
    brandName: "Cardiozen",
    genericSalt: "Amlodipine",
    dosageStrength: "5mg",
    manufacturer: "Darya Therapeutics",
    batchPrefix: "DTX261",
    unitPurchasePricePkr: 5.2,
    unitMrpPkr: 6.5,
  },
  {
    skuCode: "TAB-AMLO-5-002",
    brandName: "AmloCare",
    genericSalt: "Amlodipine",
    dosageStrength: "5mg",
    manufacturer: "NorthStar Therapeutics",
    batchPrefix: "NST262",
    unitPurchasePricePkr: 4.8,
    unitMrpPkr: 6,
  },
  {
    skuCode: "TAB-CEFI-200-001",
    brandName: "Cefraxin",
    genericSalt: "Cefixime",
    dosageStrength: "200mg",
    manufacturer: "IndusMed Laboratories",
    batchPrefix: "IMS260",
    unitPurchasePricePkr: 29,
    unitMrpPkr: 36,
  },
  {
    skuCode: "TAB-CEFI-200-002",
    brandName: "CefiSure",
    genericSalt: "Cefixime",
    dosageStrength: "200mg",
    manufacturer: "BioVale Laboratories",
    batchPrefix: "BVL262",
    unitPurchasePricePkr: 27,
    unitMrpPkr: 34,
  },
  {
    skuCode: "TAB-METF-500-001",
    brandName: "Glycomet",
    genericSalt: "Metformin hydrochloride",
    dosageStrength: "500mg",
    manufacturer: "Pakwell Pharma",
    batchPrefix: "PWP261",
    unitPurchasePricePkr: 3.2,
    unitMrpPkr: 4,
  },
  {
    skuCode: "CAP-OMEP-20-001",
    brandName: "Omecare",
    genericSalt: "Omeprazole",
    dosageStrength: "20mg",
    manufacturer: "Saffron Biocare",
    batchPrefix: "SFB262",
    unitPurchasePricePkr: 8,
    unitMrpPkr: 10,
  },
  {
    skuCode: "SACH-ORS-205-001",
    brandName: "Rehydra-ORS",
    genericSalt: "Oral rehydration salts",
    dosageStrength: "20.5g sachet",
    manufacturer: "BioVale Laboratories",
    batchPrefix: "BVL261",
    unitPurchasePricePkr: 19,
    unitMrpPkr: 25,
  },
  {
    skuCode: "CAP-CHOL-2000-001",
    brandName: "D3Plus",
    genericSalt: "Cholecalciferol",
    dosageStrength: "2000IU",
    manufacturer: "ValleyCare Labs",
    batchPrefix: "VCL263",
    unitPurchasePricePkr: 6,
    unitMrpPkr: 8,
  },
];

const standardExpiryDates = [
  "2027-06-30",
  "2027-09-30",
  "2028-01-31",
  "2028-04-30",
  "2028-07-31",
];
const suppliers = [
  "CityMed Distributors",
  "Punjab Pharma Supply",
  "Ravi Medical Wholesalers",
  "Crescent Distribution",
  "Lahore Healthcare Traders",
];

function createInventorySeeds(): PharmacyInventoryRecord[] {
  return inventoryProducts.flatMap((product, productIndex) =>
    Array.from({ length: 5 }, (_, lotIndex) => {
      const rowNumber = productIndex * 5 + lotIndex + 1;
      const specialExpiry =
        productIndex === 6 && lotIndex === 0
          ? "2027-01-15"
          : productIndex === 9 && lotIndex === 1
            ? "2027-02-20"
            : standardExpiryDates[lotIndex];
      const batch = `${product.batchPrefix}${String(lotIndex + 1).padStart(2, "0")}`;

      return {
        storeId: "LAHORE-MAIN-01",
        skuCode: product.skuCode,
        brandName: product.brandName,
        genericSalt: product.genericSalt,
        dosageStrength: product.dosageStrength,
        manufacturer: product.manufacturer,
        batchNo: normalizeBatch(batch),
        expiryDate: new Date(`${specialExpiry}T00:00:00.000Z`),
        quantityInStock: 25 + productIndex * 6 + lotIndex * 4,
        unitPurchasePricePkr: product.unitPurchasePricePkr,
        unitMrpPkr: product.unitMrpPkr,
        supplierDistributor: suppliers[lotIndex],
        purchaseInvoiceNo: `INV-LHR-2026-${String(rowNumber).padStart(4, "0")}`,
      };
    }),
  );
}

function countDefects(alerts: RegulatoryAlertRecord[], defectClasses: DefectClass[]) {
  return alerts.filter((alert) => defectClasses.includes(alert.defectClass)).length;
}

export async function seedDatabase(): Promise<{
  alerts: number;
  inventory: number;
  manufacturers: number;
}> {
  await connectToDatabase();

  const createdAt = new Date();
  await RegulatoryAlert.bulkWrite(
    alertSeeds.map((alert) => ({
      updateOne: {
        filter: { alertNo: alert.alertNo },
        update: { $set: alert, $setOnInsert: { createdAt } },
        upsert: true,
      },
    })),
  );

  const inventorySeeds = createInventorySeeds();
  await PharmacyInventory.bulkWrite(
    inventorySeeds.map((item) => ({
      updateOne: {
        filter: {
          storeId: item.storeId,
          skuCode: item.skuCode,
          batchNo: item.batchNo,
        },
        update: { $set: item },
        upsert: true,
      },
    })),
  );

  const manufacturerNames = [
    ...new Set(alertSeeds.map((alert) => alert.manufacturer)),
  ];
  const twelveMonthsAgo = new Date();
  twelveMonthsAgo.setFullYear(twelveMonthsAgo.getFullYear() - 1);
  const allManufacturerAlerts = await RegulatoryAlert.find({
    manufacturer: { $in: manufacturerNames },
  }).lean();

  await Promise.all(
    manufacturerNames.map(async (manufacturerName) => {
      const alerts = allManufacturerAlerts.filter(
        (alert) => alert.manufacturer === manufacturerName,
      );
      const recentAlerts = alerts.filter(
        (alert) => alert.publishDate >= twelveMonthsAgo,
      );
      const lastIncidentDate = alerts.reduce(
        (latest, alert) =>
          alert.publishDate > latest ? alert.publishDate : latest,
        alerts[0].publishDate,
      );
      const totalRecalls12m = recentAlerts.filter(
        (alert) => alert.alertType === "BATCH_RECALL",
      ).length;
      const substandardCount = countDefects(alerts, [
        "SUBSTANDARD",
        "CONTAMINATION",
        "PACKAGING_DEFECT",
      ]);
      const spuriousCount = countDefects(alerts, ["SPURIOUS"]);
      const reliabilityScore = Math.max(
        0,
        Math.min(
          100,
          100 -
            totalRecalls12m * 8 -
            substandardCount * 12 -
            spuriousCount * 20,
        ),
      );

      await ManufacturerRiskScore.updateOne(
        { manufacturerName },
        {
          $set: {
            manufacturerName,
            totalRecalls12m,
            substandardCount,
            spuriousCount,
            reliabilityScore,
            lastIncidentDate,
          },
        },
        { upsert: true },
      );
    }),
  );

  return {
    alerts: alertSeeds.length,
    inventory: inventorySeeds.length,
    manufacturers: manufacturerNames.length,
  };
}
