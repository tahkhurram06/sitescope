export type Logger = (event: string, fields?: Record<string, unknown>) => void;

/**
 * One JSON object per line on stdout, which hosts like Vercel and Docker
 * collect and let you search ("event":"audit.failed"). Never pass an
 * address, query string or anything about the visitor: hosts and counts only.
 */
export const jsonLog: Logger = (event, fields = {}) => {
  console.log(JSON.stringify({ time: new Date().toISOString(), event, ...fields }));
};
