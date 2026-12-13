import { Types } from "mongoose";
import { connectToDatabase } from "@/lib/mongodb";
import { QuarantineLog } from "@/models";

interface RouteContext {
  params: Promise<{ id: string }>;
}

export async function POST(
  request: Request,
  context: RouteContext,
): Promise<Response> {
  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return Response.json({ error: "Request body must be valid JSON." }, { status: 400 });
  }
  if (
    typeof body !== "object" ||
    body === null ||
    Array.isArray(body) ||
    typeof (body as { acknowledgedBy?: unknown }).acknowledgedBy !== "string"
  ) {
    return Response.json(
      { error: "Provide acknowledgedBy as the counter-staff member's name." },
      { status: 400 },
    );
  }
  const acknowledgedBy = (body as { acknowledgedBy: string }).acknowledgedBy.trim();
  if (!acknowledgedBy || acknowledgedBy.length > 120) {
    return Response.json(
      { error: "acknowledgedBy must be between 1 and 120 characters." },
      { status: 400 },
    );
  }

  const { id } = await context.params;
  if (!Types.ObjectId.isValid(id)) {
    return Response.json({ error: "Invalid quarantine record id." }, { status: 400 });
  }

  try {
    await connectToDatabase();
    const updated = await QuarantineLog.findByIdAndUpdate(
      id,
      {
        $set: {
          status: "QUARANTINED",
          acknowledgedBy,
          acknowledgedAt: new Date(),
        },
      },
      { new: true, runValidators: true },
    ).lean();
    if (!updated) {
      return Response.json({ error: "Quarantine record not found." }, { status: 404 });
    }

    return Response.json({
      ok: true,
      quarantineId: String(updated._id),
      status: updated.status,
      acknowledgedBy: updated.acknowledgedBy,
      acknowledgedAt: updated.acknowledgedAt,
      identityVerified: false,
    });
  } catch (error) {
    console.error("Quarantine acknowledgment failed:", error);
    return Response.json(
      { error: "Could not record quarantine acknowledgment." },
      { status: 500 },
    );
  }
}
