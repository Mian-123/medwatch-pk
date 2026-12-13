import { createComplianceCertificatePdf } from "@/lib/documents/quarantinePdfs";
import { authorizeIngestionRequest } from "@/lib/ingestionAuth";
import { connectToDatabase } from "@/lib/mongodb";
import { QuarantineLog, RegulatoryAlert } from "@/models";

export async function GET(request: Request): Promise<Response> {
  const authorizationError = authorizeIngestionRequest(request);
  if (authorizationError) return authorizationError;

  try {
    await connectToDatabase();
    const [latestAlert, alertsScreened, quarantineStats] = await Promise.all([
      RegulatoryAlert.findOne({}).sort({ createdAt: -1 }).select({ createdAt: 1 }).lean(),
      RegulatoryAlert.countDocuments({}),
      QuarantineLog.aggregate<{
        quarantinedBatchCount: number;
        acknowledgedCount: number;
        unacknowledgedCount: number;
        lastAcknowledgedAt: Date | null;
      }>([
        {
          $group: {
            _id: null,
            quarantinedBatchKeys: {
              $addToSet: {
                $cond: [
                  { $in: ["$status", ["FLAGGED", "QUARANTINED", "DEBIT_NOTE_SENT"]] },
                  { storeId: "$storeId", batchNo: "$batchNo" },
                  null,
                ],
              },
            },
            acknowledgedCount: {
              $sum: { $cond: [{ $ne: ["$acknowledgedAt", null] }, 1, 0] },
            },
            unacknowledgedCount: {
              $sum: {
                $cond: [
                  {
                    $and: [
                      { $in: ["$status", ["FLAGGED", "QUARANTINED", "DEBIT_NOTE_SENT"]] },
                      { $eq: ["$acknowledgedAt", null] },
                    ],
                  },
                  1,
                  0,
                ],
              },
            },
            lastAcknowledgedAt: { $max: "$acknowledgedAt" },
          },
        },
        {
          $project: {
            _id: 0,
            quarantinedBatchCount: {
              $size: {
                $filter: {
                  input: "$quarantinedBatchKeys",
                  as: "batch",
                  cond: { $ne: ["$$batch", null] },
                },
              },
            },
            acknowledgedCount: 1,
            unacknowledgedCount: 1,
            lastAcknowledgedAt: 1,
          },
        },
      ]),
    ]);

    const stats = quarantineStats[0] ?? {
      quarantinedBatchCount: 0,
      acknowledgedCount: 0,
      unacknowledgedCount: 0,
      lastAcknowledgedAt: null,
    };
    const currentShopFloorStatus =
      stats.unacknowledgedCount > 0
        ? `${stats.unacknowledgedCount} active quarantine record(s) require staff acknowledgment.`
        : stats.quarantinedBatchCount > 0
          ? "No active quarantine acknowledgments are outstanding; isolated batches remain recorded."
          : "No active quarantine records are currently recorded.";
    const pdfBytes = await createComplianceCertificatePdf({
      latestSyncAt: latestAlert?.createdAt ?? null,
      alertsScreened,
      quarantinedBatchCount: stats.quarantinedBatchCount,
      acknowledgedCount: stats.acknowledgedCount,
      unacknowledgedCount: stats.unacknowledgedCount,
      lastAcknowledgedAt: stats.lastAcknowledgedAt,
      currentShopFloorStatus,
    });
    return new Response(Buffer.from(pdfBytes), {
      headers: {
        "Content-Type": "application/pdf",
        "Content-Disposition": 'attachment; filename="recall-compliance-certificate.pdf"',
        "Cache-Control": "no-store",
      },
    });
  } catch (error) {
    console.error("Inspector certificate generation failed:", error);
    return Response.json(
      { error: "Could not generate the recall due-diligence certificate." },
      { status: 500 },
    );
  }
}
