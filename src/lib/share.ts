export interface ShareInput {
  /** The public address of the report. */
  url: string;
  host: string;
  score: number;
}

/** Links that open each network's own "share this" screen. Nothing is sent from here. */
export function shareLinks({ url, host, score }: ShareInput) {
  const text = `${host} scored ${score}/100 on SiteScope`;
  const enc = encodeURIComponent;
  return {
    text,
    x: `https://twitter.com/intent/tweet?text=${enc(text)}&url=${enc(url)}`,
    linkedin: `https://www.linkedin.com/sharing/share-offsite/?url=${enc(url)}`,
    whatsapp: `https://wa.me/?text=${enc(`${text} ${url}`)}`,
    email: `mailto:?subject=${enc(text)}&body=${enc(`Here's the full report: ${url}`)}`,
  };
}

/** Copy-and-paste code for putting a report's badge on a website or README. */
export function embedSnippets(origin: string, id: string, score: number) {
  const page = `${origin}/audit/${id}`;
  const badge = `${origin}/api/badge/${id}`;
  const alt = `SiteScope score ${score}/100`;
  return {
    html: `<a href="${page}"><img src="${badge}" alt="${alt}" height="20"></a>`,
    markdown: `[![${alt}](${badge})](${page})`,
  };
}
