export function sanitizeText(input: string): string {
  return input.replace(/\s+/g, " ").trim();
}

export function normalizeWaId(input: string): string {
  return input.trim();
}
