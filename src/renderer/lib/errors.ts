/** The sentence of a rejected `window.rs` call, without Electron's „Error invoking remote method …” in front of it. */
export function errorText(error: unknown): string {
  const message = error instanceof Error ? error.message : String(error)
  return message.replace(/^Error invoking remote method '[^']*':\s*(?:[A-Za-z]*Error:\s*)?/, '')
}
