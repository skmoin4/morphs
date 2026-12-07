import type { Metadata, Viewport } from "next";
import { Inter, JetBrains_Mono, Sora } from "next/font/google";
import { site } from "@/lib/content";
import { SITE_URL } from "@/lib/siteUrl";
import { INTRO_HEAD_SCRIPT } from "@/lib/intro";
import { CanvasLayer } from "@/components/three/CanvasLayer";
import "./globals.css";

const sora = Sora({
  variable: "--font-sora",
  subsets: ["latin"],
  display: "swap",
});

const inter = Inter({
  variable: "--font-inter",
  subsets: ["latin"],
  display: "swap",
});

const jetbrainsMono = JetBrains_Mono({
  variable: "--font-jetbrains-mono",
  subsets: ["latin"],
  display: "swap",
});

export const metadata: Metadata = {
  metadataBase: new URL(SITE_URL),
  title: site.title,
  description: site.description,
  applicationName: site.name,
  alternates: { canonical: "/" },
  // The image comes from app/opengraph-image.jpg (a still of the hero).
  openGraph: {
    type: "website",
    siteName: site.name,
    title: site.title,
    description: site.description,
    url: "/",
    locale: "en",
  },
  twitter: { card: "summary_large_image", title: site.title, description: site.description },
};

export const viewport: Viewport = {
  themeColor: "#04090D",
  colorScheme: "dark",
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html
      lang="en"
      className={`${sora.variable} ${inter.variable} ${jetbrainsMono.variable} h-full`}
      // The inline script below adds "js" / "intro-skip" before hydration.
      suppressHydrationWarning
    >
      <head>
        {/* Before first paint: marks JS visits (reveals start hidden, no flash) and
            visits that skip the logo intro (seen this session / reduced motion). */}
        <script dangerouslySetInnerHTML={{ __html: INTRO_HEAD_SCRIPT }} />
      </head>
      {/* Browser extensions (e.g. ColorZilla's cz-shortcut-listen) add attributes to <body> before hydration. */}
      <body className="min-h-full" suppressHydrationWarning>
        {/* ONE persistent WebGL canvas, fixed behind every route (never remounts). */}
        <CanvasLayer />
        {children}
      </body>
    </html>
  );
}
