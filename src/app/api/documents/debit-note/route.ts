import { Types } from "mongoose";
import { createDebitNotePdf } from "@/lib/documents/quarantinePdfs";
import { authorizeIngestionRequest } from "@/lib/ingestionAuth";
import { connectToDatabase } from "@/lib/mongodb";
import { QuarantineLog } from "@/models";

const MAX_RECORDS = 500;

export async function POST(request: Request): Promise<Response> {
  const authorizationError = authorizeIngestionRequest(request);
  if (authorizationError) return authorizationError;

  try {
    const body: unknown = await request.json();
    if (typeof body !== "object" || body === null || Array.isArray(body)) {
      return Response.json({ error: "Request body must be an object." }, { status: 400 });
    }

    const input = body as { ids?: unknown; storeId?: unknown };
    const ids =
      input.ids === undefined
        ? []
        : Array.isArray(input.ids) &&
            input.ids.every((id) => typeof id === "string")
          ? input.ids
          : null;
    if (!ids || ids.some((id) => !Types.ObjectId.isValid(id))) {
      return Response.json(
        { error: "ids must be an array of valid quarantine record IDs." },
        { status: 400 },
      );
    }
    if (ids.length > MAX_RECORDS) {
      return Response.json(
        { error: `A maximum of ${MAX_RECORDS} quarantine IDs may be requested.` },
        { status: 413 },
      );
    }

    const storeId =
      typeof input.storeId === "string" ? input.storeId.trim() : "";
    if (ids.length === 0 && !storeId) {
      return Response.json(
        { error: "Provide at least one quarantine ID or a storeId." },
        { status: 400 },
      );
    }

    await connectToDatabase();
    const filter =
      ids.length > 0 && storeId
        ? { _id: { $in: ids }, storeId }
        : ids.length > 0
          ? { _id: { $in: ids } }
          : { storeId };
    const records = await QuarantineLog.find(filter)
      .sort({ createdAt: 1 })
      .limit(MAX_RECORDS)
      .lean();

    if (records.length === 0) {
      return Response.json({ error: "No quarantine records matched the request." }, { status: 404 });
    }
    if (ids.length > 0 && records.length !== ids.length) {
      return Response.json(
        { error: "One or more requested quarantine records were not found." },
        { status: 404 },
      );
    }

    const pdfBytes = await createDebitNotePdf(
      records.map((record) => ({ ...record, _id: String(record._id) })),
    );
    return new Response(Buffer.from(pdfBytes), {
      headers: {
        "Content-Type": "application/pdf",
        "Content-Disposition": 'attachment; filename="supplier-recall-debit-note.pdf"',
        "Cache-Control": "no-store",
      },
    });
  } catch (error) {
    if (error instanceof SyntaxError) {
      return Response.json({ error: "Request body must be valid JSON." }, { status: 400 });
    }
    console.error("Debit note PDF generation failed:", error);
    return Response.json(
      { error: "Could not generate the supplier debit note." },
      { status: 500 },
    );
  }
}
