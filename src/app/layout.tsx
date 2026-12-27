import type { Metadata, Viewport } from "next";
import { Geist, Geist_Mono } from "next/font/google";
import { TooltipProvider } from "@/components/ui/tooltip";
import { VisitCounter } from "@/components/visit-counter";
import "./globals.css";

const geistSans = Geist({ variable: "--font-geist-sans", subsets: ["latin"] });
const geistMono = Geist_Mono({ variable: "--font-geist-mono", subsets: ["latin"] });

const siteUrl = process.env.NEXT_PUBLIC_SITE_URL || "http://localhost:3000";
const goatcounterUrl = process.env.NEXT_PUBLIC_GOATCOUNTER_URL;

export const metadata: Metadata = {
  metadataBase: new URL(siteUrl),
  title: { default: "Surtidor · Precios de gasolineras en España", template: "%s · Surtidor" },
  description:
    "Mapa de todas las gasolineras de España con los precios oficiales de carburantes del Ministerio para la Transición Ecológica. Encuentra la más barata cerca de ti.",
  openGraph: { type: "website", locale: "es_ES", siteName: "Surtidor" },
};

export const viewport: Viewport = {
  themeColor: "#ffffff",
  width: "device-width",
  initialScale: 1,
  viewportFit: "cover",
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html lang="es" className={`${geistSans.variable} ${geistMono.variable} h-full antialiased`}>
      <body className="min-h-full">
        <TooltipProvider>{children}</TooltipProvider>
        {goatcounterUrl && <VisitCounter endpoint={goatcounterUrl} />}
      </body>
    </html>
  );
}
