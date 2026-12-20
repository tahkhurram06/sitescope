import type { Check } from "../types";
import { clip, make, tidy } from "./helpers";

const C = "seo" as const;
const A = "accessibility" as const;

const status: Check = {
  id: "seo.status",
  category: C,
  run(ctx) {
    const id = "seo.status";
    if (ctx.page.status >= 400) {
      return [
        make(id, C, "high", `The page returns an error (${ctx.page.status})`,
          "Search engines and visitors both get an error page instead of your content.",
          { fix: "Make sure this address serves a normal page (status 200), or redirect it to one that does.", details: `${ctx.url.href} answered ${ctx.page.status}` }),
      ];
    }
    return [make(id, C, "pass", "The page loads normally", `It answered ${ctx.page.status}.`)];
  },
};

const title: Check = {
  id: "seo.title",
  category: C,
  run(ctx) {
    const id = "seo.title";
    const text = tidy(ctx.$("head title").first().text());
    if (!text) {
      return [make(id, C, "high", "The page has no title",
        "The title is the big blue link in Google results and the text on the browser tab. Without one, search engines make something up.",
        { fix: "Add a <title> in the page's <head>: say what the page is, in 30 to 60 characters." })];
    }
    if (text.length < 10 || text.length > 60) {
      return [make(id, C, "low", text.length < 10 ? "The page title is very short" : "The page title is too long",
        text.length < 10
          ? "A very short title wastes the best spot to say what the page is about."
          : "Google cuts titles off at around 60 characters, so the end of yours won't show.",
        { fix: "Aim for 30 to 60 characters, with the most important words first.", details: `"${clip(text)}" (${text.length} characters)` })];
    }
    return [make(id, C, "pass", "The page has a good title", "It's a sensible length.", { details: text })];
  },
};

const description: Check = {
  id: "seo.description",
  category: C,
  run(ctx) {
    const id = "seo.description";
    const text = tidy(ctx.$('meta[name="description"]').attr("content"));
    if (!text) {
      return [make(id, C, "medium", "No meta description",
        "This is the short text under your link in Google. Without one, Google picks a random snippet, which is usually less persuasive.",
        { fix: "Add <meta name=\"description\" content=\"...\"> with one or two sentences (70 to 160 characters) that make someone want to click." })];
    }
    if (text.length < 70 || text.length > 160) {
      return [make(id, C, "low", "The meta description is the wrong length",
        "Too short wastes space; too long gets cut off in search results.",
        { fix: "Aim for 70 to 160 characters.", details: `${text.length} characters: "${clip(text)}"` })];
    }
    return [make(id, C, "pass", "The page has a good meta description", "It's a sensible length.")];
  },
};

const headings: Check = {
  id: "seo.h1",
  category: C,
  run(ctx) {
    const id = "seo.h1";
    const count = ctx.$("h1").length;
    if (count === 0) {
      return [make(id, C, "medium", "The page has no main heading (h1)",
        "The h1 tells search engines, and people using screen readers, what the page is about.",
        { fix: "Give each page exactly one <h1> that says what it's about." })];
    }
    if (count > 1) {
      return [make(id, C, "low", `The page has ${count} main headings (h1)`,
        "More than one h1 muddies what the page is mainly about.",
        { fix: "Keep one h1 and make the others h2 or lower." })];
    }
    return [make(id, C, "pass", "The page has one main heading", "Clear structure for search engines.")];
  },
};

const canonical: Check = {
  id: "seo.canonical",
  category: C,
  run(ctx) {
    const id = "seo.canonical";
    const href = ctx.$('link[rel="canonical"]').attr("href");
    if (!href) {
      return [make(id, C, "low", "No canonical link",
        "If the same page can be reached at several addresses (with or without www, with tracking parameters), search engines may split its ranking between them.",
        { fix: "Add <link rel=\"canonical\" href=\"https://your-site/this-page\"> to tell search engines the main address." })];
    }
    return [make(id, C, "pass", "A canonical link is set", "Search engines know the main address of this page.", { details: href })];
  },
};

const viewport: Check = {
  id: "seo.viewport",
  category: C,
  run(ctx) {
    const id = "seo.viewport";
    const content = ctx.$('meta[name="viewport"]').attr("content");
    if (!content) {
      return [make(id, C, "medium", "No mobile viewport setting",
        "Without it, phones show a tiny zoomed-out desktop page. Google ranks on the mobile version of your site.",
        { fix: "Add <meta name=\"viewport\" content=\"width=device-width, initial-scale=1\"> to the <head>." })];
    }
    if (/user-scalable\s*=\s*(no|0)|maximum-scale\s*=\s*1(\.0)?\b/i.test(content)) {
      return [make(id, A, "medium", "Visitors can't zoom the page",
        "Blocking pinch-to-zoom makes the page unusable for people with poor eyesight.",
        { fix: "Remove user-scalable=no and maximum-scale=1 from the viewport tag.", details: content })];
    }
    return [make(id, C, "pass", "The page is set up for phones", "The viewport is configured.")];
  },
};

const indexable: Check = {
  id: "seo.indexable",
  category: C,
  run(ctx) {
    const id = "seo.indexable";
    const meta = (ctx.$('meta[name="robots"], meta[name="googlebot"]').map((_, el) => ctx.$(el).attr("content") ?? "").get().join(",")).toLowerCase();
    const header = (ctx.page.headers["x-robots-tag"] ?? "").toLowerCase();
    const hit = /noindex|none/.test(meta) ? `meta robots: ${meta}` : /noindex|none/.test(header) ? `X-Robots-Tag: ${header}` : "";
    if (hit) {
      return [make(id, C, "high", "The page tells search engines not to list it",
        "A noindex instruction keeps this page out of Google completely. That's right for private pages and a disaster for a real one, often left over from when the site was being built.",
        { fix: "If this page should appear in search, remove the noindex instruction.", details: hit })];
    }
    return [make(id, C, "pass", "Search engines may list the page", "No noindex instruction found.")];
  },
};

const social: Check = {
  id: "seo.social",
  category: C,
  run(ctx) {
    const id = "seo.social";
    const missing = ["og:title", "og:description", "og:image"].filter(
      (p) => !tidy(ctx.$(`meta[property="${p}"]`).attr("content")),
    );
    if (missing.length) {
      return [make(id, C, "low", "Link previews are incomplete",
        "When someone shares your link on WhatsApp, Slack, LinkedIn or X, these tags decide the title, text and picture shown. Without them the link looks bare and gets fewer clicks.",
        { fix: "Add Open Graph tags (og:title, og:description, og:image, and og:url) to the <head>.", details: `Missing: ${missing.join(", ")}` })];
    }
    return [make(id, C, "pass", "Link previews are set up", "Shared links will show a title, text and image.")];
  },
};

const language: Check = {
  id: "a11y.lang",
  category: A,
  run(ctx) {
    const id = "a11y.lang";
    const lang = tidy(ctx.$("html").attr("lang"));
    if (!lang) {
      return [make(id, A, "medium", "The page doesn't declare its language",
        "Screen readers use it to pick the right pronunciation, and browsers use it to offer translation.",
        { fix: "Add a lang attribute to the opening tag, for example <html lang=\"en\">." })];
    }
    return [make(id, A, "pass", "The page declares its language", `lang="${lang}"`)];
  },
};

const imageAlt: Check = {
  id: "a11y.image-alt",
  category: A,
  run(ctx) {
    const id = "a11y.image-alt";
    const images = ctx.$("img").toArray().filter((el) => ctx.$(el).attr("role") !== "presentation");
    const missing = images.filter((el) => ctx.$(el).attr("alt") === undefined);
    if (!images.length) return [];
    if (missing.length) {
      const names = missing.slice(0, 3).map((el) => clip(ctx.$(el).attr("src") ?? "?", 60));
      return [make(id, A, missing.length > 3 ? "medium" : "low", `${missing.length} of ${images.length} images have no alt text`,
        "Alt text is what a screen reader says about a picture, and what Google reads to understand images. Without the attribute, blind visitors hear a file name or nothing.",
        { fix: "Add a short description to each image: alt=\"A red bicycle outside a cafe\". Use alt=\"\" for purely decorative ones.", details: names.join(", ") })];
    }
    return [make(id, A, "pass", "All images have alt text", `${images.length} checked.`)];
  },
};

export const seoChecks: Check[] = [
  status, title, description, headings, canonical, viewport, indexable, social, language, imageAlt,
];
