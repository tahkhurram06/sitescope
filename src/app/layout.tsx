import type { Metadata } from "next";
import { headers } from "next/headers";
import Link from "next/link";
import { connection } from "next/server";
import { Geist, Geist_Mono } from "next/font/google";
import { originFrom } from "@/lib/site";
import "./globals.css";

const geistSans = Geist({
  variable: "--font-geist-sans",
  subsets: ["latin"],
});

const geistMono = Geist_Mono({
  variable: "--font-geist-mono",
  subsets: ["latin"],
});

const TITLE = "SiteScope: free website audit";
const DESCRIPTION =
  "Paste a website address and get a plain-English report on its speed, SEO, accessibility and security.";

export async function generateMetadata(): Promise<Metadata> {
  return {
    // Lets share-preview images and other links in the page head be absolute.
    metadataBase: new URL(originFrom(await headers())),
    title: TITLE,
    description: DESCRIPTION,
    openGraph: { type: "website", siteName: "SiteScope", title: TITLE, description: DESCRIPTION },
    twitter: { card: "summary_large_image", title: TITLE, description: DESCRIPTION },
  };
}

export default async function RootLayout({ children }: LayoutProps<"/">) {
  // Each page gets its own Content-Security-Policy nonce (see src/proxy.ts),
  // which only works if pages are built per request, never ahead of time.
  await connection();
  return (
    <html
      lang="en"
      className={`${geistSans.variable} ${geistMono.variable} h-full antialiased`}
    >
      <body className="flex min-h-full flex-col font-sans">
        <header className="mx-auto flex w-full max-w-5xl items-center justify-between px-5 py-5">
          <Link href="/" className="flex items-center gap-2 text-lg font-semibold tracking-tight">
            <svg width="22" height="22" viewBox="0 0 24 24" aria-hidden="true">
              <path d="M12 2l8.66 5v10L12 22l-8.66-5V7z" fill="none" stroke="var(--accent)" strokeWidth="2" strokeLinejoin="round" />
              <circle cx="12" cy="12" r="3" fill="var(--coral)" />
            </svg>
            SiteScope
          </Link>
          <span className="text-sm text-muted">Free website audit</span>
        </header>
        <div className="flex-1">{children}</div>
        <footer className="mx-auto w-full max-w-5xl px-5 py-8 text-sm text-muted">
          Built by{" "}
          <a className="text-fg underline decoration-line underline-offset-4 hover:decoration-accent" href="https://taha-khurram.vercel.app" target="_blank" rel="noopener noreferrer">
            Taha Khurram
          </a>
          . SiteScope only reads public pages. Reports are kept for 90 days.
        </footer>
      </body>
    </html>
  );
}
