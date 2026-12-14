import type { Metadata, Viewport } from "next";
import localFont from "next/font/local";
import { Cinzel } from "next/font/google";
import "./globals.css";
import "katex/dist/katex.min.css";
import { SITE_URL } from "@/lib/site";
import { ForumAttenteProvider } from "./components/ForumAttenteProvider";
import AppDownloadBanner from "./components/AppDownloadBanner";
import CaptureGraine from "./components/CaptureGraine";
import { BarreExerciceProvider } from "./components/exercice/BarreExerciceProvider";
import { FilProvider } from "./components/FilProvider";

const geistSans = localFont({
  src: "./fonts/GeistVF.woff",
  variable: "--font-geist-sans",
  weight: "100 900",
});
const geistMono = localFont({
  src: "./fonts/GeistMonoVF.woff",
  variable: "--font-geist-mono",
  weight: "100 900",
});
const cinzel = Cinzel({ subsets: ["latin"], weight: ["600"], variable: "--font-cinzel" });

export const metadata: Metadata = {
  metadataBase: new URL(SITE_URL),
  title: "Monstro",
  description: "Application d'entraînement Monstro",
  itunes: { appId: "6768066030" },
};

// viewport-fit=cover : env(safe-area-inset-*) disponible (barre d'onglets).
export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  viewportFit: "cover",
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="fr">
      <body className={`${geistSans.variable} ${geistMono.variable} ${cinzel.variable} antialiased`}>
        <ForumAttenteProvider>
          {/* Inerte sauf pour les comptes du nouvel écran Exercice (lib/featureFlags.ts). */}
          <BarreExerciceProvider>
            {/* Conversations (ACT-127) : inerte sauf drapeau CONVERSATIONS (lib/featureFlags.ts). */}
            <FilProvider>
              <AppDownloadBanner />
              <CaptureGraine />
              {children}
            </FilProvider>
          </BarreExerciceProvider>
        </ForumAttenteProvider>
      </body>
    </html>
  );
}
