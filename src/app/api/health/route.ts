/** Lets Docker, the host and uptime monitoring ask "is it running?". */
export function GET() {
  return Response.json({ status: "ok" });
}
