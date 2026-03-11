export type ToolErrorCode =
  | "INVALID_INPUT"
  | "NOT_FOUND"
  | "MISSING_REQUIRED_FIELDS"
  | "NO_PRICE_FOUND"
  | "NO_AUTOMATIC_PRICING";

export class ToolError extends Error {
  constructor(
    public readonly code: ToolErrorCode,
    message: string,
    public readonly details?: Record<string, unknown>,
  ) {
    super(message);
    this.name = "ToolError";
  }
}
