export const DEFAULT_GEMINI_MODEL = "gemini-3.5-flash-lite";

export function getGeminiApiKey(): string | null {
  const key = process.env["GEMINI_API_KEY"]?.trim();
  return key && key.length > 0 ? key : null;
}

export function getGeminiModel(): string {
  return process.env["GEMINI_MODEL"]?.trim() || DEFAULT_GEMINI_MODEL;
}

export function isGeminiApiConfigured(): boolean {
  return getGeminiApiKey() !== null;
}
