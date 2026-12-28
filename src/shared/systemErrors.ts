/** What Windows says through Node, in Polish; the raw sentence stays in the log. */
const SAID: Record<string, string> = {
  ENOSPC: 'Na dysku zabrakło miejsca.',
  EPERM: 'Windows odmówił dostępu do pliku.',
  EACCES: 'Windows odmówił dostępu do pliku.',
  EROFS: 'Ten dysk jest tylko do odczytu.',
  EBUSY: 'Plik jest zajęty przez inny program.',
  ENOENT: 'Tego pliku albo folderu już nie ma.',
  EMFILE: 'Otwartych jest zbyt wiele plików naraz.',
  EIO: 'Dysk zgłosił błąd odczytu albo zapisu.'
}

/** null = not an error of the system. */
export function systemError(e: unknown): string | null {
  const code = e instanceof Error ? (e as { code?: unknown }).code : undefined
  if (typeof code !== 'string') return null
  if (Object.hasOwn(SAID, code)) return SAID[code]!
  return /^E[A-Z0-9]+$/.test(code) ? `Windows zgłosił błąd ${code}.` : null
}

export const errorSentence = (e: unknown): string => systemError(e) ?? (e instanceof Error ? e.message : String(e))
