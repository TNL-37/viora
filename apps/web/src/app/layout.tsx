import type { Metadata, Viewport } from "next";
import { Inter, JetBrains_Mono } from "next/font/google";
import { SyncProvider } from "@/components/sync-provider";
import "./globals.css";

const inter = Inter({
  subsets: ["latin"],
  variable: "--font-inter",
});

const jetbrainsMono = JetBrains_Mono({
  subsets: ["latin"],
  variable: "--font-jetbrains-mono",
});

function resolveMetadataBase(): URL {
  const explicit = process.env["NEXT_PUBLIC_APP_URL"]?.trim();
  if (explicit) {
    try {
      return new URL(explicit);
    } catch {
      // Fallback below
    }
  }
  const vercelProd = process.env["VERCEL_PROJECT_PRODUCTION_URL"]?.trim();
  if (vercelProd) {
    return new URL(`https://${vercelProd.replace(/^https?:\/\//, "")}`);
  }
  return new URL("http://localhost:3000");
}

export const viewport: Viewport = {
  themeColor: "#090d16",
  width: "device-width",
  initialScale: 1,
  viewportFit: "cover",
};

export const metadata: Metadata = {
  metadataBase: resolveMetadataBase(),
  applicationName: "VIORA",
  title: {
    default: "VIORA \u2014 AI Fitness & Health Intelligence",
    template: "%s | VIORA",
  },
  description:
    "Data-driven fitness platform combining adaptive TDEE, readiness modeling, confidence-aware nutrition tracking, weekly meal planning, and explainable AI coaching.",
  manifest: "/manifest.webmanifest",
  appleWebApp: {
    capable: true,
    statusBarStyle: "black-translucent",
    title: "VIORA",
  },
  icons: {
    icon: [
      { url: "/icon-192.png", sizes: "192x192", type: "image/png" },
      { url: "/icon-512.png", sizes: "512x512", type: "image/png" },
    ],
    apple: [{ url: "/apple-touch-icon.png", sizes: "180x180", type: "image/png" }],
  },
  openGraph: {
    type: "website",
    siteName: "VIORA",
    locale: "en_US",
  },
  twitter: {
    card: "summary_large_image",
  },
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html
      lang="en"
      className={`dark ${inter.variable} ${jetbrainsMono.variable}`}
    >
      <body className="min-h-screen bg-background font-sans text-foreground antialiased">
        <SyncProvider>{children}</SyncProvider>
      </body>
    </html>
  );
}
