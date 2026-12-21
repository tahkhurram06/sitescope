import type { Metadata } from "next";
import Link from "next/link";
import { headers } from "next/headers";
import { notFound } from "next/navigation";
import { cache } from "react";
import AuditProgress from "@/components/AuditProgress";
import Report from "@/components/Report";
import { failIfStale, getAudit, getDb } from "@/db";
import { displayHost } from "@/lib/report";
import { originFrom } from "@/lib/site";

// Reports change while they run, so this page is built fresh on every visit.
export const dynamic = "force-dynamic";

const ID = /^[A-Za-z0-9_-]{12}$/;

const load = cache(async (id: string) => {
  if (!ID.test(id)) return null;
  const db = await getDb();
  await failIfStale(db, id);
  return getAudit(db, id);
});

export async function generateMetadata({ params }: PageProps<"/audit/[id]">): Promise<Metadata> {
  const { id } = await params;
  const record = await load(id);
  // Absolute address for the preview image and other links in the page head.
  const metadataBase = new URL(originFrom(await headers()));
  if (!record) return { metadataBase, title: "Audit not found | SiteScope", robots: { index: false } };
  const host = displayHost(record.url);
  if (record.status === "done" && record.report) {
    const title = `${host} scored ${record.report.scores.overall}/100 | SiteScope`;
    const description = `Website audit for ${host}: security, SEO, accessibility and speed, with what to fix first.`;
    return {
      metadataBase,
      title,
      description,
      openGraph: { type: "website", siteName: "SiteScope", title, description },
      twitter: { card: "summary_large_image", title, description },
      // Reports are shared by link, not for search results.
      robots: { index: false },
    };
  }
  return { metadataBase, title: `Auditing ${host} | SiteScope`, robots: { index: false } };
}

export default async function AuditPage({ params }: PageProps<"/audit/[id]">) {
  const { id } = await params;
  const record = await load(id);
  if (!record) notFound();

  if (record.status === "done" && record.report) {
    return <Report report={record.report} id={record.id} origin={originFrom(await headers())} />;
  }

  if (record.status === "failed") {
    return (
      <main className="mx-auto max-w-xl px-5 py-20 text-center">
        <p className="text-sm uppercase tracking-widest text-poor">Couldn&apos;t finish</p>
        <h1 className="mt-2 break-all text-3xl font-bold tracking-tight">{displayHost(record.url)}</h1>
        <p className="mt-4 text-lg text-muted">{record.error ?? "Something went wrong."}</p>
        <Link
          href="/"
          className="mt-8 inline-block rounded-xl bg-accent px-6 py-3 font-semibold text-bg transition hover:brightness-110"
        >
          Try another address
        </Link>
      </main>
    );
  }

  return <AuditProgress id={record.id} host={displayHost(record.url)} />;
}
