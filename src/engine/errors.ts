export type AuditErrorCode =
  | "invalid-url"
  | "blocked"
  | "unreachable"
  | "timeout"
  | "too-many-redirects"
  | "bad-response"
  | "certificate";

/** A failure with a message safe to show to the visitor. */
export class AuditError extends Error {
  readonly code: AuditErrorCode;

  constructor(code: AuditErrorCode, message: string) {
    super(message);
    this.name = "AuditError";
    this.code = code;
  }
}
