import { getDb } from "@/db";
import { checkDatabase } from "@/service/health";

/**
 * Lets Docker, the host and uptime monitoring ask "is it running?".
 * Plain GET is cheap and only says the server is up. Add ?deep=1 to also
 * check the database, which answers 503 when it can't be reached.
 */
export async function GET(request?: Request) {
  const deep = request ? new URL(request.url).searchParams.get("deep") === "1" : false;
  if (!deep) return Response.json({ status: "ok" });

  let database = false;
  try {
    database = await checkDatabase(await getDb());
  } catch {
    database = false;
  }
  return Response.json(
    { status: database ? "ok" : "error", database: database ? "ok" : "down" },
    { status: database ? 200 : 503, headers: { "cache-control": "no-store" } },
  );
}
