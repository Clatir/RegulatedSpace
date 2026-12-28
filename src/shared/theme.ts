// adapted from RD src/shared/theme.ts @ 36452d6
/**
 * The look 6a in its dark mode – the only one here – in one place: the window's ground, the styles
 * (`renderer/styles/index.css` carries the same values; a test compares them) and drawings take the colours from here.
 */
export interface ThemeTokens {
  /** The window's ground. */
  bg: string
  /** The panels, cards and fields. */
  panel: string
  /** A raised surface – a button. */
  raised: string
  /** The row under the pointer. */
  hover: string
  /** The lines of 1 px, the tracks of the bars. */
  line: string
  /** A field's and a button's edge – a step stronger than the line. */
  lineStrong: string
  fg: string
  fgStrong: string
  /** The descriptions and labels. */
  muted: string
  /** The dimmed text – still at least 4.5 : 1 on every surface (it is read). */
  dim: string
  /** The one accent (green). */
  accent: string
  /** The accent's soft ground. */
  accentSoft: string
  /** A warning – ochre, never the accent. */
  warn: string
  /** An error, something that cannot be undone. */
  danger: string
  /** A text on the accent (the main button). */
  onAccent: string
  tint: string
  /** The side menu. */
  side: string
  /** The selected row. */
  selected: string
  /** The kinds of files on the map and in the lists; music shares the films' colour. Each takes a dark label (onAccent). */
  kindProgramy: string
  kindGry: string
  kindFilmy: string
  kindZdjecia: string
  kindDokumenty: string
  kindMaszyny: string
  kindKod: string
  kindArchiwa: string
  kindSystem: string
  kindKosz: string
  kindInne: string
}

export const THEME_TOKENS: Readonly<ThemeTokens> = {
  bg: '#121614',
  panel: '#1A1F1C',
  raised: '#1A1F1C',
  hover: '#232A25',
  line: '#2B322D',
  lineStrong: '#3A433C',
  fg: '#E4E8E3',
  fgStrong: '#E4E8E3',
  muted: '#9DA79F',
  dim: '#8F9991',
  accent: '#6CC497',
  accentSoft: '#1E3428',
  warn: '#D6A85C',
  danger: '#F08A6C',
  onAccent: '#121614',
  tint: '#1E3428',
  side: '#161B18',
  selected: '#232A25',
  kindProgramy: '#338CED',
  kindGry: '#9887EF',
  kindFilmy: '#E76624',
  kindZdjecia: '#00A888',
  kindDokumenty: '#D28E05',
  kindMaszyny: '#E24D8B',
  kindKod: '#0AAC23',
  kindArchiwa: '#EB6263',
  kindSystem: '#8B9BB4',
  kindKosz: '#B7A99A',
  kindInne: '#7F8A83'
}

/** The CSS custom property of a token: `lineStrong` → `--color-line-strong`. */
export const cssVarOf = (key: keyof ThemeTokens): string => `--color-${key.replace(/[A-Z]/g, (c) => `-${c.toLowerCase()}`)}`

/** WCAG relative luminance of `#RRGGBB`. */
export function luminance(hex: string): number {
  const h = hex.replace('#', '')
  const [r, g, b] = [0, 2, 4].map((at) => {
    const c = parseInt(h.slice(at, at + 2), 16) / 255
    return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4
  }) as [number, number, number]
  return 0.2126 * r + 0.7152 * g + 0.0722 * b
}

export function contrast(a: string, b: string): number {
  const [hi, lo] = [luminance(a), luminance(b)].sort((x, y) => y - x) as [number, number]
  return (hi + 0.05) / (lo + 0.05)
}
