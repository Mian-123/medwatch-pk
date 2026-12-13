import { timingSafeEqual } from "node:crypto";
import { seedDatabase } from "@/lib/seed";

function hasValidSeedKey(request: Request): boolean {
  const expectedKey = process.env.SEED_API_KEY;
  if (!expectedKey) {
    return process.env.NODE_ENV !== "production";
  }

  const authorization = request.headers.get("authorization") ?? "";
  const suppliedKey = authorization.startsWith("Bearer ")
    ? authorization.slice("Bearer ".length)
    : "";
  const expected = Buffer.from(expectedKey);
  const supplied = Buffer.from(suppliedKey);

  return (
    expected.length === supplied.length &&
    timingSafeEqual(expected, supplied)
  );
}

export async function POST(request: Request): Promise<Response> {
  if (process.env.NODE_ENV === "production" && !process.env.SEED_API_KEY) {
    return Response.json(
      { error: "SEED_API_KEY must be configured before seeding in production." },
      { status: 503 },
    );
  }

  if (!hasValidSeedKey(request)) {
    return Response.json({ error: "Unauthorized" }, { status: 401 });
  }

  try {
    const result = await seedDatabase();
    return Response.json({ ok: true, ...result });
  } catch (error) {
    console.error("Database seed failed:", error);
    return Response.json({ error: "Database seeding failed." }, { status: 500 });
  }
}
