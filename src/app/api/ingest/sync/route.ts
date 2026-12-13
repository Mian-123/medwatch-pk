import { authorizeIngestionRequest } from "@/lib/ingestionAuth";
import { ingestDrapAlerts } from "@/lib/olostep/drapIngestor";

export async function POST(request: Request): Promise<Response> {
  const authorizationError = authorizeIngestionRequest(request);
  if (authorizationError) return authorizationError;

  try {
    const summary = await ingestDrapAlerts();
    return Response.json({ ok: true, ...summary });
  } catch (error) {
    console.error("DRAP regulatory sync failed:", error);
    return Response.json(
      {
        error: "DRAP regulatory sync failed.",
        detail: error instanceof Error ? error.message : "Unknown ingestion error",
      },
      { status: 500 },
    );
  }
}
