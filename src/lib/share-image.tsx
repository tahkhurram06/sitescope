import { ImageResponse } from "next/og";
import { failIfStale, getAudit, getDb, type AuditRecord } from "@/db";
import { CATEGORY_LABEL, CATEGORY_ORDER, displayHost, gradeLabel, toneFor, type Tone } from "./report";

export const SHARE_SIZE = { width: 1200, height: 630 };

const COLOR: Record<Tone, string> = { good: "#34d399", ok: "#fbbf24", poor: "#f87171", none: "#8b9cb1" };
const ID = /^[A-Za-z0-9_-]{12}$/;

/** The room beside the ring, and roughly how wide a character is, as a fraction of its size. */
const TEXT_ROOM = 690;
const CHAR_WIDTH = 0.56;

/** Long host names shrink, then get cut, so they never run off the card. */
export function hostText(host: string) {
  const text = host.length > 30 ? `${host.slice(0, 29)}…` : host;
  const size = Math.max(36, Math.min(88, Math.floor(TEXT_ROOM / (CHAR_WIDTH * text.length))));
  return { text, size };
}

function Ring({ value }: { value: number }) {
  const size = 320;
  const stroke = 26;
  const r = (size - stroke) / 2;
  const c = 2 * Math.PI * r;
  const tone = COLOR[toneFor(value)];
  return (
    <div style={{ display: "flex", position: "relative", width: size, height: size }}>
      <svg width={size} height={size} viewBox={`0 0 ${size} ${size}`}>
        <circle cx={size / 2} cy={size / 2} r={r} fill="none" stroke="#243040" strokeWidth={stroke} />
        <circle
          cx={size / 2}
          cy={size / 2}
          r={r}
          fill="none"
          stroke={tone}
          strokeWidth={stroke}
          strokeLinecap="round"
          strokeDasharray={`${(c * value) / 100} ${c}`}
          transform={`rotate(-90 ${size / 2} ${size / 2})`}
        />
      </svg>
      <div
        style={{
          position: "absolute",
          top: 0,
          left: 0,
          width: size,
          height: size,
          display: "flex",
          flexDirection: "column",
          alignItems: "center",
          justifyContent: "center",
        }}
      >
        <div style={{ display: "flex", fontSize: 128, fontWeight: 700, color: tone, lineHeight: 1 }}>{value}</div>
        <div style={{ display: "flex", fontSize: 26, color: "#8b9cb1", marginTop: 8 }}>out of 100</div>
      </div>
    </div>
  );
}

function Frame({ children }: { children: React.ReactNode }) {
  return (
    <div
      style={{
        width: "100%",
        height: "100%",
        display: "flex",
        flexDirection: "column",
        justifyContent: "space-between",
        padding: "56px 64px",
        background: "linear-gradient(160deg, #0f1a22 0%, #0a0e13 55%)",
        color: "#e8eef5",
        fontFamily: "sans-serif",
      }}
    >
      {children}
      <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", fontSize: 26, color: "#8b9cb1" }}>
        <div style={{ display: "flex", alignItems: "center" }}>
          <svg width="34" height="34" viewBox="0 0 24 24" style={{ marginRight: 12 }}>
            <path d="M12 2l8.66 5v10L12 22l-8.66-5V7z" fill="none" stroke="#2dd4bf" strokeWidth="2" strokeLinejoin="round" />
            <circle cx="12" cy="12" r="3" fill="#fb7185" />
          </svg>
          <div style={{ display: "flex", color: "#e8eef5", fontWeight: 700 }}>SiteScope</div>
        </div>
        <div style={{ display: "flex" }}>Free website audit</div>
      </div>
    </div>
  );
}

/** The picture that shows when a report link is shared. Falls back to a generic card. */
export async function renderShareImage(id: string): Promise<ImageResponse> {
  let record: AuditRecord | null = null;
  try {
    if (ID.test(id)) {
      const db = await getDb();
      await failIfStale(db, id);
      record = await getAudit(db, id);
    }
  } catch {
    record = null;
  }

  if (record?.status === "done" && record.scores) {
    const scores = record.scores;
    const overall = Math.round(scores.overall);
    const host = hostText(displayHost(record.url));
    const tone = COLOR[toneFor(overall)];
    return new ImageResponse(
      (
        <Frame>
          <div style={{ display: "flex", alignItems: "center" }}>
            <Ring value={overall} />
            <div style={{ display: "flex", flexDirection: "column", marginLeft: 56, flex: 1 }}>
              <div style={{ display: "flex", fontSize: 26, letterSpacing: 4, color: "#2dd4bf" }}>WEBSITE AUDIT</div>
              <div style={{ display: "flex", fontSize: host.size, fontWeight: 700, lineHeight: 1.1, marginTop: 10 }}>
                {host.text}
              </div>
              <div style={{ display: "flex", fontSize: 40, fontWeight: 700, color: tone, marginTop: 14 }}>
                {gradeLabel(overall)}
              </div>
              <div style={{ display: "flex", marginTop: 34 }}>
                {CATEGORY_ORDER.map((category) => {
                  const value = scores[category];
                  const colour = COLOR[toneFor(value)];
                  return (
                    <div
                      key={category}
                      style={{
                        display: "flex",
                        flexDirection: "column",
                        marginRight: 18,
                        padding: "12px 18px",
                        borderRadius: 14,
                        background: "#101720",
                        border: "2px solid #243040",
                        minWidth: 118,
                      }}
                    >
                      <div style={{ display: "flex", fontSize: 38, fontWeight: 700, color: colour }}>
                        {value === null ? "n/a" : value}
                      </div>
                      <div style={{ display: "flex", fontSize: 20, color: "#8b9cb1" }}>{CATEGORY_LABEL[category]}</div>
                    </div>
                  );
                })}
              </div>
            </div>
          </div>
        </Frame>
      ),
      {
        ...SHARE_SIZE,
        // A finished report never changes, so let links and CDNs keep the picture.
        headers: { "cache-control": "public, max-age=86400, s-maxage=86400" },
      },
    );
  }

  return new ImageResponse(
    (
      <Frame>
        <div style={{ display: "flex", flexDirection: "column" }}>
          <div style={{ display: "flex", fontSize: 28, letterSpacing: 4, color: "#2dd4bf" }}>FREE. NO SIGN-UP.</div>
          <div style={{ display: "flex", fontSize: 84, fontWeight: 700, lineHeight: 1.1, marginTop: 16 }}>
            Is your website holding you back?
          </div>
          <div style={{ display: "flex", fontSize: 34, color: "#8b9cb1", marginTop: 24 }}>
            Security, SEO, accessibility and speed, in plain English.
          </div>
        </div>
      </Frame>
    ),
    { ...SHARE_SIZE, headers: { "cache-control": "no-store" } },
  );
}
