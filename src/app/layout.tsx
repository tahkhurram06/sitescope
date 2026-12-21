import type { Metadata } from "next";
import Link from "next/link";
import { Geist, Geist_Mono } from "next/font/google";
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
  title: "SiteScope: free website audit",
  description:
    "Paste a website address and get a plain-English report on its speed, SEO, accessibility and security.",
};

export default function RootLayout({ children }: LayoutProps<"/">) {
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
          . SiteScope only reads public pages, and never stores anything but the report.
        </footer>
      </body>
    </html>
  );
}
