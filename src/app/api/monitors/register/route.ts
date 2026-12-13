import { authorizeIngestionRequest } from "@/lib/ingestionAuth";
import { createMonitor } from "@/lib/olostep/client";
import { DRAP_RECALL_ALERTS_URL } from "@/lib/olostep/drapIngestor";

export async function POST(request: Request): Promise<Response> {
  const authorizationError = authorizeIngestionRequest(request);
  if (authorizationError) return authorizationError;

  const appUrl = process.env.NEXT_PUBLIC_APP_URL;
  if (!appUrl) {
    return Response.json(
      { error: "NEXT_PUBLIC_APP_URL is not configured." },
      { status: 503 },
    );
  }

  let baseUrl: URL;
  try {
    baseUrl = new URL(appUrl);
  } catch {
    return Response.json(
      { error: "NEXT_PUBLIC_APP_URL must be an absolute URL." },
      { status: 500 },
    );
  }
  if (!["http:", "https:"].includes(baseUrl.protocol)) {
    return Response.json(
      { error: "NEXT_PUBLIC_APP_URL must use HTTP or HTTPS." },
      { status: 500 },
    );
  }

  const webhookUrl = new URL("/api/webhooks/olostep-drap", baseUrl);
  if (process.env.OLOSTEP_WEBHOOK_SECRET) {
    webhookUrl.searchParams.set("token", process.env.OLOSTEP_WEBHOOK_SECRET);
  }

  const schedule = process.env.OLOSTEP_DRAP_MONITOR_SCHEDULE || "every day at 9am";
  try {
    const monitor = await createMonitor(
      DRAP_RECALL_ALERTS_URL,
      schedule,
      webhookUrl.toString(),
    );
    return Response.json(
      { ok: true, monitor: { id: monitor.id, status: monitor.status } },
      { status: 202 },
    );
  } catch (error) {
    console.error("Olostep DRAP monitor registration failed:", error);
    return Response.json(
      {
        error: "Olostep monitor registration failed.",
        detail: error instanceof Error ? error.message : "Unknown monitor error",
      },
      { status: 502 },
    );
  }
}
