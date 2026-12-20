import { lookup } from "@/service/audits";
import { getDeps } from "@/service/deps";

export async function GET(_request: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const reply = await lookup(await getDeps(), id);
  // A report never changes once it's done, but a running one does.
  const done = reply.body.status === "done";
  return Response.json(reply.body, {
    status: reply.status,
    headers: { "cache-control": done ? "public, max-age=300" : "no-store" },
  });
}
