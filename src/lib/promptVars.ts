const VAR = /\{\{\s*([\p{L}\p{N}_ -]{1,40}?)\s*\}\}/gu;

/** Variáveis {{assunto}} de um prompt, sem repetir, na ordem em que aparecem. */
export function promptVariables(body: string): string[] {
  return [...new Set([...body.matchAll(VAR)].map((m) => m[1]!.trim()))];
}

export function fillPrompt(body: string, values: Record<string, string>): string {
  return body.replace(VAR, (_, name: string) => values[name.trim()] ?? '');
}
