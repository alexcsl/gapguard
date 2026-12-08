import type { Metadata, Viewport } from "next";
import { Geist, Geist_Mono } from "next/font/google";
import { Providers } from "@/components/providers";
import { SiteHeader } from "@/components/site-header";
import { THEME_SCRIPT } from "@/lib/web/theme";
import "./globals.css";

const geistSans = Geist({
  variable: "--font-geist-sans",
  subsets: ["latin"],
});

const geistMono = Geist_Mono({
  variable: "--font-geist-mono",
  subsets: ["latin"],
});

export const metadata: Metadata = {
  title: { default: "Gapguard", template: "%s | Gapguard" },
  description:
    "Gapguard warns Phoenix perp traders before earnings, weekend closes and macro prints that could gap a position through its liquidation price, and offers a one-tap fix.",
};

export const viewport: Viewport = {
  themeColor: [
    { media: "(prefers-color-scheme: dark)", color: "#0c0e12" },
    { media: "(prefers-color-scheme: light)", color: "#f6f7f9" },
  ],
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="en" data-theme="dark" suppressHydrationWarning>
      <head>
        <script dangerouslySetInnerHTML={{ __html: THEME_SCRIPT }} />
      </head>
      <body className={`${geistSans.variable} ${geistMono.variable} min-h-dvh antialiased`}>
        <a
          href="#main"
          className="sr-only focus:not-sr-only focus:fixed focus:left-4 focus:top-3 focus:z-50 focus:rounded-lg focus:border focus:border-border-control focus:bg-surface focus:px-3 focus:py-2 focus:text-sm focus:font-medium focus:text-fg focus:shadow-md"
        >
          Skip to content
        </a>
        <div className="gg-backdrop" aria-hidden />
        <div className="gg-priceline-wrap" aria-hidden>
          <svg viewBox="0 0 20 20" preserveAspectRatio="none" className="gg-priceline gg-priceline-glow" fill="none" stroke="currentColor">
            <path d="M2 13h5l2-6 2 9 2-4h5" strokeWidth="14" vectorEffect="non-scaling-stroke" />
          </svg>
          <svg viewBox="0 0 20 20" preserveAspectRatio="none" className="gg-priceline gg-priceline-hair" fill="none" stroke="currentColor">
            <path d="M2 13h5l2-6 2 9 2-4h5" strokeWidth="1.5" vectorEffect="non-scaling-stroke" />
          </svg>
        </div>
        <Providers>
          <SiteHeader />
          <main id="main" tabIndex={-1} className="mx-auto max-w-6xl px-4 pb-16 outline-none">
            {children}
          </main>
        </Providers>
      </body>
    </html>
  );
}
