import { failIfStale, getAudit, getDb } from "@/db";
import { badgeFor, badgeSvg } from "@/lib/badge";

const ID = /^[A-Za-z0-9_-]{12}$/;

/** GET /api/badge/:id: a small SVG showing a report's score, for embedding on other sites. */
export async function GET(_request: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;

  let record = null;
  if (ID.test(id)) {
    const db = await getDb();
    await failIfStale(db, id);
    record = await getAudit(db, id);
  }

  const badge = badgeFor(record);
  const finished = record?.status === "done";
  return new Response(badgeSvg(badge), {
    status: ID.test(id) && record ? 200 : 404,
    headers: {
      "content-type": "image/svg+xml; charset=utf-8",
      // A finished score never changes; anything else is about to.
      "cache-control": finished ? "public, max-age=3600" : "public, max-age=15",
      // If someone opens the image directly, it still can't run anything.
      "content-security-policy": "default-src 'none'; style-src 'unsafe-inline'; sandbox",
      "x-content-type-options": "nosniff",
    },
  });
}
