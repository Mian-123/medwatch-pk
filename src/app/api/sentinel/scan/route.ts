import { authorizeIngestionRequest } from "@/lib/ingestionAuth";
import { scanMarketplaceListings } from "@/lib/olostep/marketplaceSentinel";

export async function POST(request: Request): Promise<Response> {
  const authorizationError = authorizeIngestionRequest(request);
  if (authorizationError) return authorizationError;

  try {
    const summary = await scanMarketplaceListings();
    return Response.json({ ok: true, ...summary });
  } catch (error) {
    console.error("Marketplace sentinel scan failed:", error);
    return Response.json(
      {
        error: "Marketplace scan failed.",
        detail: error instanceof Error ? error.message : "Unknown scan error",
      },
      { status: 502 },
    );
  }
}
