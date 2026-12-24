import type { Metadata, Viewport } from "next";
import { Inter_Tight, JetBrains_Mono } from "next/font/google";
import "./globals.css";
import LanguageNotice from "@/components/i18n/LanguageNotice";
import { I18nProvider } from "@/lib/i18n/I18nProvider";
import { LANGUAGE_INIT_SCRIPT } from "@/lib/i18n/initScript";
import { AuthProvider } from "@/context/AuthContext";
import AuthRouteGuard from "@/components/auth/AuthRouteGuard";
import KeepEarlyInput from "@/components/common/KeepEarlyInput";

// Self-hosted at build time: no render-blocking request to Google, and size-matched fallbacks avoid layout shift.
const interTight = Inter_Tight({ subsets: ["latin"], variable: "--font-inter-tight", display: "swap" });
const jetBrainsMono = JetBrains_Mono({ subsets: ["latin"], variable: "--font-jetbrains-mono", display: "swap", preload: false });

export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  maximumScale: 5,
  userScalable: true,
  // Lets env(safe-area-inset-*) report real values, and shrinks the layout when Android's keyboard opens.
  viewportFit: "cover",
  interactiveWidget: "resizes-content",
  themeColor: "#DC2626",
};

export const metadata: Metadata = {
  metadataBase: process.env.NEXT_PUBLIC_SITE_URL ? new URL(process.env.NEXT_PUBLIC_SITE_URL) : undefined,
  title: { default: "AETHRIZ — Intelligent Health, Personalized", template: "%s · AETHRIZ" },
  openGraph: {
    title: "AETHRIZ — Intelligent Health, Personalized",
    description: "Health check-ins, clinician consultations and plain-language health information.",
    images: ["/brand/apple-touch-icon.png"],
  },
  description: "Next-generation healthcare intelligence platform by Aethriz AI Healthcare And Advanced Research Private Limited. Real-time multi-modal diagnostics, 3D anatomical exploration, and clinical telehealth.",
  icons: {
    icon: [{ url: "/favicon.png", type: "image/png" }],
    apple: [{ url: "/brand/apple-touch-icon.png", sizes: "180x180", type: "image/png" }],
  },
};

export default function RootLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <html lang="en" data-scroll-behavior="smooth" className={`${interTight.variable} ${jetBrainsMono.variable} h-full scroll-smooth`} suppressHydrationWarning>
      <head>
        <script dangerouslySetInnerHTML={{ __html: LANGUAGE_INIT_SCRIPT }} />
      </head>
      <body
        suppressHydrationWarning
        className="min-h-full flex flex-col font-sans bg-[#F1F5F9] text-[#1D1F22] antialiased selection:bg-[#E3202B] selection:text-white relative"
      >
        {/* Signature Ethereal Ambient Red Navbar Glow Aura across ALL pages */}
        <div className="ae-top-nav-glow" aria-hidden="true" />
        <AuthProvider>
          <I18nProvider>
            <AuthRouteGuard>{children}</AuthRouteGuard>
            <LanguageNotice />
          </I18nProvider>
        </AuthProvider>
        <KeepEarlyInput />
      </body>
    </html>
  );
}
