import type { Metadata } from "next";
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

export const metadata: Metadata = {
  title: "VIORA \u2014 AI Fitness & Health Intelligence",
  description:
    "Data-driven fitness platform combining adaptive TDEE, readiness modeling, confidence-aware nutrition tracking, and explainable AI coaching.",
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
