import type { Metadata, Viewport } from "next";
import { Inter } from "next/font/google";
import "./globals.css";

const inter = Inter({ subsets: ["latin"], display: "swap", weight: ["400", "500", "600", "700"], variable: "--font-inter" });

export const metadata: Metadata = {
  title: "Clip to Hevy",
  description: "Turn a TikTok exercise clip into a Hevy routine.",
  metadataBase: new URL("https://clip-to-hevy.vercel.app"),
  openGraph: { title: "Clip to Hevy", description: "Save a TikTok exercise to Hevy", type: "website" },
  twitter: { card: "summary_large_image" },
};

export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  viewportFit: "cover",
  colorScheme: "light dark",
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html lang="en" className={inter.variable}>
      <body>
        {children}
        <footer className="site-footer">Clip to Hevy is an independent app. It is not made or endorsed by Hevy.</footer>
      </body>
    </html>
  );
}
