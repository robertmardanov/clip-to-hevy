import { ImageResponse } from "next/og";

export const size = { width: 1200, height: 630 };
export const contentType = "image/png";
export const alt = "Clip to Hevy: save a TikTok exercise to Hevy";

export default function OpengraphImage() {
  return new ImageResponse(
    (
      <div
        style={{
          width: "100%",
          height: "100%",
          display: "flex",
          flexDirection: "column",
          alignItems: "center",
          justifyContent: "center",
          background: "#2074DA",
          color: "#FFFFFF",
        }}
      >
        <svg width="200" height="200" viewBox="0 0 32 32">
          <path
            d="M21.5 14.2 14.6 21a3.2 3.2 0 0 1-4.5-4.5l7.2-7.2a2.1 2.1 0 0 1 3 3l-7.1 7.1a1.1 1.1 0 0 1-1.5-1.5l6.3-6.3"
            fill="none"
            stroke="#FFFFFF"
            strokeWidth="1.9"
            strokeLinecap="round"
            strokeLinejoin="round"
          />
        </svg>
        <div style={{ display: "flex", fontSize: 96, fontWeight: 700, marginTop: 24 }}>Clip to Hevy</div>
        <div style={{ display: "flex", fontSize: 48, marginTop: 16 }}>Save a TikTok exercise to Hevy</div>
      </div>
    ),
    { ...size },
  );
}
