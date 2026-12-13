import { connectToDatabase } from "@/lib/mongodb";
import { RegulatoryAlert } from "@/models";

export async function GET(): Promise<Response> {
  try {
    await connectToDatabase();
    const alerts = await RegulatoryAlert.find({})
      .sort({ publishDate: -1 })
      .lean();

    return Response.json({
      alerts: alerts.map((alert) => ({
        ...alert,
        _id: String(alert._id),
        publishDate: alert.publishDate.toISOString(),
        simulated: Boolean(alert.simulated),
      })),
    });
  } catch (error) {
    console.error("Regulatory alerts request failed:", error);
    return Response.json(
      { error: "Could not load regulatory alerts." },
      { status: 500 },
    );
  }
}
