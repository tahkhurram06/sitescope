import { clientId } from "@/lib/client";
import { submit } from "@/service/audits";
import { getDeps } from "@/service/deps";

// The audit carries on after the reply is sent, so give it room to finish.
export const maxDuration = 60;

export async function POST(request: Request) {
  const reply = await submit(await getDeps(), request, clientId(request.headers));
  return Response.json(reply.body, { status: reply.status, headers: reply.headers });
}
