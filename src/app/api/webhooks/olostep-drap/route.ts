import { authorizeOlostepWebhook } from "@/lib/ingestionAuth";
import { ingestDrapAlerts } from "@/lib/olostep/drapIngestor";

const MAX_WEBHOOK_BODY_BYTES = 1_000_000;

export async function POST(request: Request): Promise<Response> {
  const authorizationError = authorizeOlostepWebhook(request);
  if (authorizationError) return authorizationError;

  const body = await request.text();
  if (new TextEncoder().encode(body).byteLength > MAX_WEBHOOK_BODY_BYTES) {
    return Response.json({ error: "Webhook payload is too large." }, { status: 413 });
  }

  let payload: unknown;
  try {
    payload = JSON.parse(body);
  } catch {
    return Response.json({ error: "Webhook payload must be valid JSON." }, { status: 400 });
  }
  if (typeof payload !== "object" || payload === null || Array.isArray(payload)) {
    return Response.json({ error: "Webhook payload must be a JSON object." }, { status: 400 });
  }

  try {
    const summary = await ingestDrapAlerts();
    return Response.json({ ok: true, ...summary });
  } catch (error) {
    console.error("Olostep DRAP webhook ingestion failed:", error);
    return Response.json(
      {
        error: "Webhook-triggered DRAP ingestion failed.",
        detail: error instanceof Error ? error.message : "Unknown ingestion error",
      },
      { status: 500 },
    );
  }
}
