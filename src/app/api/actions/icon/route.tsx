import { ImageResponse } from "next/og";

export const runtime = "edge";

const TONE: Record<string, string> = { danger: "#ff7a7a", watch: "#f0c062", safe: "#5fd39a" };

export function GET(req: Request) {
  const url = new URL(req.url);
  const symbol = (url.searchParams.get("symbol") ?? "").toUpperCase().slice(0, 10);
  const level = url.searchParams.get("level") ?? "safe";
  const tone = TONE[level] ?? TONE.safe;
  return new ImageResponse(
    (
      <div
        style={{
          width: "100%",
          height: "100%",
          display: "flex",
          flexDirection: "column",
          justifyContent: "space-between",
          background: "#0c0e12",
          color: "#e7e9ee",
          padding: 56,
          fontFamily: "sans-serif",
        }}
      >
        <div style={{ display: "flex", alignItems: "center", gap: 16, fontSize: 40, fontWeight: 600 }}>
          <svg width="56" height="56" viewBox="0 0 20 20" fill="none" stroke="#82a8ff" strokeWidth="1.8">
            <path d="M2 13h5l2-6 2 9 2-4h5" />
          </svg>
          Gapguard
        </div>
        <div style={{ display: "flex", fontSize: 140, fontWeight: 700, letterSpacing: -4 }}>{symbol || "PHOENIX"}</div>
        <div style={{ display: "flex", alignItems: "center", gap: 16, fontSize: 40, color: tone }}>
          <div style={{ width: 28, height: 28, borderRadius: 14, background: tone }} />
          {level === "danger" ? "Gap could liquidate" : level === "watch" ? "Watch this gap" : "Gap risk low"}
        </div>
      </div>
    ),
    { width: 600, height: 600 },
  );
}
