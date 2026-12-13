import { connectToDatabase } from "@/lib/mongodb";
import {
  MarketplaceHit,
  QuarantineLog,
  RegulatoryAlert,
} from "@/models";

export async function GET(): Promise<Response> {
  try {
    await connectToDatabase();
    const yearStart = new Date("2026-01-01T00:00:00.000Z");
    const nextYearStart = new Date("2027-01-01T00:00:00.000Z");
    const [
      alertsMonitored,
      quarantinedBatches,
      capitalResult,
      marketplaceHits,
      alerts,
    ] = await Promise.all([
      RegulatoryAlert.countDocuments({
        publishDate: { $gte: yearStart, $lt: nextYearStart },
      }),
      QuarantineLog.countDocuments({
        status: { $in: ["FLAGGED", "QUARANTINED", "DEBIT_NOTE_SENT"] },
      }),
      QuarantineLog.aggregate<{ total: number }>([
        {
          $match: {
            status: { $in: ["FLAGGED", "QUARANTINED", "DEBIT_NOTE_SENT"] },
          },
        },
        { $group: { _id: null, total: { $sum: "$recoverableValuePkr" } } },
      ]),
      MarketplaceHit.countDocuments({}),
      RegulatoryAlert.find({})
        .sort({ publishDate: -1 })
        .limit(100)
        .lean(),
    ]);

    return Response.json({
      ok: true,
      metrics: {
        alertsMonitored,
        quarantinedBatches,
        recoverableCapitalPkr: capitalResult[0]?.total ?? 0,
        marketplaceHits,
      },
      alerts: alerts.map((alert) => ({
        ...alert,
        _id: String(alert._id),
        publishDate: alert.publishDate.toISOString(),
      })),
    });
  } catch (error) {
    console.error("Dashboard data request failed:", error);
    return Response.json({ error: "Could not load dashboard data." }, { status: 500 });
  }
}
