import { ImageResponse } from "next/og";

/**
 * The app icon at a given square size, same artwork as apple-icon.tsx. Full-bleed background with the glyph inside the
 * inner 60%, so Android can mask it to a circle or squircle (maskable safe zone is the inner 80%).
 */
export function pwaIcon(size: number): ImageResponse {
  const glyph = Math.round(size * 0.6);
  return new ImageResponse(
    (
      <div style={{ width: "100%", height: "100%", display: "flex", alignItems: "center", justifyContent: "center", background: "#2074DA" }}>
        <svg width={glyph} height={glyph} viewBox="0 0 32 32">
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
    { width: size, height: size },
  );
}
