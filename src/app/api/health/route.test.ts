import { describe, expect, it } from "vitest";
import { GET } from "./route";

describe("GET /api/health", () => {
  it("says the app is running, without touching the database", async () => {
    const response = await GET(new Request("http://x/api/health"));
    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({ status: "ok" });
  });

  it("works when called with no request at all", async () => {
    expect((await GET()).status).toBe(200);
  });
});
