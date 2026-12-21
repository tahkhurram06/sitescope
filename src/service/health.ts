import type { Db } from "@/db";

/** Can we reach the database and get an answer back? Never throws. */
export async function checkDatabase(db: Db): Promise<boolean> {
  try {
    const rows = await db.query<{ ok: number }>("SELECT 1 AS ok");
    return rows[0]?.ok === 1;
  } catch {
    return false;
  }
}
