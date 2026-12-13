import { Types } from "mongoose";
import { authorizeIngestionRequest } from "@/lib/ingestionAuth";
import { connectToDatabase } from "@/lib/mongodb";
import { QuarantineLog, RegulatoryAlert } from "@/models";

export async function POST(request: Request): Promise<Response> {
  const authorizationError = authorizeIngestionRequest(request);
  if (authorizationError) return authorizationError;

  try {
    const body: unknown = await request.json();
    if (
      typeof body !== "object" ||
      body === null ||
      Array.isArray(body) ||
      typeof (body as { id?: unknown }).id !== "string"
    ) {
      return Response.json({ error: "Provide a quarantine record id." }, { status: 400 });
    }
    const id = (body as { id: string }).id;
    if (!Types.ObjectId.isValid(id)) {
      return Response.json({ error: "Invalid quarantine record id." }, { status: 400 });
    }
    const appUrl = process.env.NEXT_PUBLIC_APP_URL;
    if (!appUrl) {
      return Response.json({ error: "NEXT_PUBLIC_APP_URL is not configured." }, { status: 503 });
    }

    const baseUrl = new URL(appUrl);
    if (!["http:", "https:"].includes(baseUrl.protocol)) {
      return Response.json(
        { error: "NEXT_PUBLIC_APP_URL must use HTTP or HTTPS." },
        { status: 500 },
      );
    }

    await connectToDatabase();
    const quarantine = await QuarantineLog.findById(id).lean();
    if (!quarantine) {
      return Response.json({ error: "Quarantine record not found." }, { status: 404 });
    }
    const alert = await RegulatoryAlert.findById(String(quarantine.alertId))
      .select({ alertNo: 1, visualMarkers: 1 })
      .lean();
    const acknowledgeUrl = new URL(
      `/acknowledge/${encodeURIComponent(id)}`,
      baseUrl,
    ).toString();
    const markers = alert?.visualMarkers.length
      ? alert.visualMarkers.join("; ")
      : "Koi specific visual marker record nahin hai; batch aur label verify karein.";
    const message = [
      "PHARMACY SAFETY ALERT — PLEASE CHECK COUNTER STOCK",
      `Brand: ${quarantine.brandName}`,
      `Batch: ${quarantine.batchNo}`,
      `Alert: ${alert?.alertNo ?? quarantine.alertNo}`,
      `Visual markers: ${markers}`,
      "Do not dispense this quarantined batch. Segregate it and confirm the alert reference with the responsible pharmacist.",
      `Acknowledge: ${acknowledgeUrl}`,
      "",
      "COUNTER STAFF / COUNTER STAFF KE LIYE:",
      `Brand ${quarantine.brandName}, batch ${quarantine.batchNo} ko dispense na karein. Isay alag rakhein aur pharmacist se tasdeeq karein.`,
      `Tasdeeq ke liye link: ${acknowledgeUrl}`,
    ].join("\n");
    const whatsappUrl = `https://wa.me/?text=${encodeURIComponent(message)}`;
    return Response.json({
      ok: true,
      quarantineId: id,
      message,
      whatsappUrl,
    });
  } catch (error) {
    if (error instanceof SyntaxError) {
      return Response.json({ error: "Request body must be valid JSON." }, { status: 400 });
    }
    if (error instanceof TypeError) {
      return Response.json({ error: "NEXT_PUBLIC_APP_URL must be an absolute URL." }, { status: 500 });
    }
    console.error("WhatsApp counter-staff alert generation failed:", error);
    return Response.json(
      { error: "Could not build the counter-staff alert." },
      { status: 500 },
    );
  }
}
