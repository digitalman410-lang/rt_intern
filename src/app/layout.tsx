import type { Metadata, Viewport } from "next";
import { Sora } from "next/font/google";

import { getBrandLogo } from "@/lib/brand";
import { EVENT } from "@/lib/constants";
import "./globals.css";

const sora = Sora({
  subsets: ["latin"],
  variable: "--font-sora",
  display: "swap",
});

export function generateMetadata(): Metadata {
  // Favicon uses the owner-provided logo (public/logo/logo.png or logo.webp)
  // — never redrawn. While no logo file is present, omit the icon links so
  // browsers do not request a 404 asset.
  const logo = getBrandLogo();

  return {
    title: {
      default: EVENT.pageTitle,
      template: `%s · ${EVENT.code}`,
    },
    description: `${EVENT.name} — ${EVENT.organizer} (${EVENT.organizerShort}). ${EVENT.eventLine} ${EVENT.location}.`,
    applicationName: `${EVENT.organizerShort} ${EVENT.code}`,
    icons: logo
      ? {
          icon: [{ url: logo.src, type: logo.type }],
          shortcut: [logo.src],
          apple: [{ url: logo.src }],
        }
      : undefined,
    robots: { index: false, follow: false },
  };
}

export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  themeColor: "#F7F9FB",
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html lang="rw" className={sora.variable}>
      <body className="min-h-dvh bg-canvas font-sans text-ink antialiased">
        {children}
      </body>
    </html>
  );
}
