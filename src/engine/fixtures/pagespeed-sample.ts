/** The parts of a real PageSpeed answer that we read, trimmed to a few audits. */
export const PAGESPEED_SAMPLE = {
  lighthouseResult: {
    categories: {
      performance: { score: 0.62 },
      accessibility: {
        score: 0.8,
        auditRefs: [
          { id: "color-contrast", weight: 7 },
          { id: "image-alt", weight: 10 },
          { id: "label", weight: 7 },
          { id: "meta-viewport", weight: 10 },
        ],
      },
      seo: { score: 0.9 },
      "best-practices": { score: 0.75 },
    },
    audits: {
      "first-contentful-paint": { numericValue: 1500, displayValue: "1.5\u00a0s" },
      "largest-contentful-paint": { numericValue: 4800, displayValue: "4.8\u00a0s" },
      "total-blocking-time": { numericValue: 350, displayValue: "350\u00a0ms" },
      "cumulative-layout-shift": { numericValue: 0.02, displayValue: "0.02" },
      "speed-index": { numericValue: 3000, displayValue: "3.0\u00a0s" },
      "unused-javascript": {
        title: "Reduce unused JavaScript",
        description: "Reduce unused JavaScript and defer loading scripts until they are required to decrease bytes consumed by network activity. [Learn how to reduce unused JavaScript](https://web.dev/unused-javascript/).",
        score: 0.3,
        displayValue: "Potential savings of 410 KiB",
        details: { type: "opportunity", overallSavingsMs: 1800 },
      },
      "uses-optimized-images": {
        title: "Efficiently encode images",
        description: "Optimized images load faster. [Learn more](https://web.dev/x).",
        score: 0.5,
        details: { type: "opportunity", overallSavingsMs: 600 },
      },
      "render-blocking-resources": {
        title: "Eliminate render-blocking resources",
        description: "Resources are blocking the first paint of your page.",
        score: 0.9,
        details: { type: "opportunity", overallSavingsMs: 40 },
      },
      "image-alt": {
        title: "Image elements do not have `[alt]` attributes",
        description: "Informative elements should aim for short, descriptive alternative text. [Learn more](https://dequeuniversity.com/x).",
        score: 0,
        scoreDisplayMode: "binary",
        details: { items: [{}, {}, {}] },
      },
      "color-contrast": {
        title: "Background and foreground colors do not have a sufficient contrast ratio.",
        description: "Low-contrast text is difficult or impossible for many users to read.",
        score: 0,
        scoreDisplayMode: "binary",
        details: { items: [{}] },
      },
      label: { title: "Form elements have labels", description: "Labels ensure forms work.", score: 1, scoreDisplayMode: "binary" },
      "meta-viewport": { title: "ok", description: "ok", score: null, scoreDisplayMode: "notApplicable" },
    },
  },
};
