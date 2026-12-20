import type { MetadataRoute } from "next";

// Colours are the design tokens in globals.css: --action (#2074DA) for the theme, --page (#F7F9FB) for the splash.
export default function manifest(): MetadataRoute.Manifest {
  return {
    name: "Clip to Hevy",
    short_name: "Clip to Hevy",
    id: "/",
    scope: "/",
    start_url: "/",
    display: "standalone",
    theme_color: "#2074DA",
    background_color: "#F7F9FB",
    icons: [
      { src: "/icon-192.png", sizes: "192x192", type: "image/png", purpose: "any" },
      { src: "/icon-512.png", sizes: "512x512", type: "image/png", purpose: "any" },
      { src: "/icon-192.png", sizes: "192x192", type: "image/png", purpose: "maskable" },
      { src: "/icon-512.png", sizes: "512x512", type: "image/png", purpose: "maskable" },
    ],
    // Android's share sheet opens /add with title, text and url as query parameters.
    share_target: { action: "/add", method: "GET", params: { title: "title", text: "text", url: "url" } },
  };
}
