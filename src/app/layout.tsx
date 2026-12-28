import type { Metadata } from "next";
import { Geist, Geist_Mono } from "next/font/google";
import "./globals.css";

const geistSans = Geist({
  variable: "--font-sans",
  subsets: ["latin"],
});

const geistMono = Geist_Mono({
  variable: "--font-mono",
  subsets: ["latin"],
});

const BASE = process.env.NEXT_PUBLIC_BASE_URL || "https://wiki.tutla.net";

export const metadata: Metadata = {
  metadataBase: new URL(BASE),
  title: { default: "Tutla Wiki", template: "%s | Tutla Wiki" },
  description:
    "The official Tutla Wiki — documentation for Tutla plugins, mods, apps, developer tools, and libraries. Open-source and community-driven.",
  keywords: [
    "tutla",
    "tutla wiki",
    "documentation",
    "docs",
    "minecraft plugins",
    "minecraft mods",
    "developer tools",
    "open source",
    "tusan",
    "tums",
  ],
  authors: [{ name: "Tutla", url: "https://tutla.net" }],
  creator: "Tutla",
  robots: { index: true, follow: true },
  openGraph: {
    siteName: "Tutla Wiki",
    type: "website",
    url: BASE,
    locale: "en_US",
    title: "Tutla Wiki",
    description:
      "The official Tutla Wiki — documentation for Tutla plugins, mods, apps, developer tools, and libraries.",
  },
  twitter: {
    card: "summary_large_image",
    site: "@tutla",
    title: "Tutla Wiki",
    description:
      "The official Tutla Wiki — documentation for Tutla plugins, mods, apps, developer tools, and libraries.",
  },
  alternates: {
    canonical: BASE,
  },
};

// Applies the saved reading theme and text size before the first paint, so a
// light-theme reader never sees a dark flash. Values are checked against a
// fixed list, so nothing from localStorage reaches the DOM unvetted.
const READING_SCRIPT = `(function(){try{var d=document.documentElement,t=localStorage.getItem("wiki-theme"),s=localStorage.getItem("wiki-text");if(t==="dark"||t==="dim"||t==="light")d.dataset.theme=t;else if(window.matchMedia&&matchMedia("(prefers-color-scheme: light)").matches)d.dataset.theme="light";if(s==="small"||s==="large")d.dataset.text=s}catch(e){}})()`

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en" data-theme="dark" suppressHydrationWarning className={`${geistSans.variable} ${geistMono.variable}`}>
      <head>
        <script dangerouslySetInnerHTML={{ __html: READING_SCRIPT }} />
      </head>
      <body className="font-sans antialiased">{children}</body>
    </html>
  )
}