import { ImageResponse } from "next/og";

export const size = { width: 180, height: 180 };
export const contentType = "image/png";

export default function AppleIcon() {
  return new ImageResponse(
    (
      <div style={{ width: "100%", height: "100%", display: "flex", alignItems: "center", justifyContent: "center", background: "#2074DA" }}>
        <svg width="120" height="120" viewBox="0 0 32 32">
          <path
            d="M21.5 14.2 14.6 21a3.2 3.2 0 0 1-4.5-4.5l7.2-7.2a2.1 2.1 0 0 1 3 3l-7.1 7.1a1.1 1.1 0 0 1-1.5-1.5l6.3-6.3"
            fill="none"
            stroke="#FFFFFF"
            strokeWidth="1.9"
            strokeLinecap="round"
            strokeLinejoin="round"
          />
        </svg>
      </div>
    ),
    { ...size },
  );
}
