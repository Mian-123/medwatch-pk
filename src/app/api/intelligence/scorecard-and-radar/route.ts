import { authorizeIngestionRequest } from "@/lib/ingestionAuth";
import { connectToDatabase } from "@/lib/mongodb";
import { getShortageRadarOpportunities } from "@/lib/matching/shortageRadar";
import { ManufacturerRiskScore } from "@/models";

export async function GET(request: Request): Promise<Response> {
  const authorizationError = authorizeIngestionRequest(request);
  if (authorizationError) return authorizationError;

  try {
    await connectToDatabase();
    const [manufacturerScores, shortageRadar] = await Promise.all([
      ManufacturerRiskScore.find({})
        .sort({ reliabilityScore: 1, totalRecalls12m: -1, manufacturerName: 1 })
        .limit(100)
        .lean(),
      getShortageRadarOpportunities(),
    ]);

    return Response.json({
      ok: true,
      manufacturerScores,
      shortageRadar,
    });
  } catch (error) {
    console.error("Intelligence scorecard request failed:", error);
    return Response.json(
      { error: "Could not load the manufacturer scorecard and shortage radar." },
      { status: 500 },
    );
  }
}
