import { timingSafeEqual } from "node:crypto";

function matchesSecret(expectedSecret: string, suppliedSecret: string): boolean {
  const expected = Buffer.from(expectedSecret);
  const supplied = Buffer.from(suppliedSecret);
  return expected.length === supplied.length && timingSafeEqual(expected, supplied);
}

export function authorizeIngestionRequest(request: Request): Response | null {
  const secret = process.env.REGULATORY_INGEST_API_KEY;
  if (!secret) {
    if (process.env.NODE_ENV === "production") {
      return Response.json(
        { error: "REGULATORY_INGEST_API_KEY must be configured in production." },
        { status: 503 },
      );
    }
    return null;
  }

  const authorization = request.headers.get("authorization") ?? "";
  const supplied = authorization.startsWith("Bearer ")
    ? authorization.slice("Bearer ".length)
    : "";
  if (!matchesSecret(secret, supplied)) {
    return Response.json({ error: "Unauthorized" }, { status: 401 });
  }
  return null;
}

export function authorizeOlostepWebhook(request: Request): Response | null {
  const secret = process.env.OLOSTEP_WEBHOOK_SECRET;
  if (!secret) {
    if (process.env.NODE_ENV === "production") {
      return Response.json(
        { error: "OLOSTEP_WEBHOOK_SECRET must be configured in production." },
        { status: 503 },
      );
    }
    return null;
  }

  const supplied = new URL(request.url).searchParams.get("token") ?? "";
  if (!matchesSecret(secret, supplied)) {
    return Response.json({ error: "Unauthorized" }, { status: 401 });
  }
  return null;
}
