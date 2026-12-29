/** What the settings say about the updates and the helper in each of their states, and which buttons they offer. */
import type { HelperRemoved, HelperStatus, UpdateStatus } from '@shared/api'
import { counted, formatDateTime, plural } from '@shared/format'

export type Tone = 'plain' | 'good' | 'warn' | 'error'

export interface UpdateView {
  text: string
  tone: Tone
  /** Absent = no bar; null = the bar without a percentage. */
  progress?: number | null
  notes?: string
  actions: ReadonlyArray<'download' | 'install' | 'check'>
}

export function updateView(s: UpdateStatus | null): UpdateView {
  if (!s) return { text: 'Sprawdzam stan aktualizacji…', tone: 'plain', actions: [] }
  switch (s.state) {
    case 'off':
      return { text: 'Aktualizacje są wyłączone. Program nie łączy się z siecią.', tone: 'plain', actions: [] }
    case 'idle':
      return {
        text: s.checkedAt ? `Ostatnie sprawdzenie: ${formatDateTime(s.checkedAt)}.` : 'Jeszcze nie sprawdzano, czy jest nowsza wersja.',
        tone: 'plain',
        actions: ['check']
      }
    case 'checking':
      return { text: 'Sprawdzam, czy jest nowsza wersja…', tone: 'plain', progress: null, actions: [] }
    case 'current':
      return { text: `Masz najnowszą wersję.${s.checkedAt ? ` Sprawdzono ${formatDateTime(s.checkedAt)}.` : ''}`, tone: 'good', actions: ['check'] }
    case 'available':
      return { text: `Jest nowsza wersja ${s.version}.`, tone: 'good', notes: s.notes, actions: ['download', 'check'] }
    case 'downloading':
      return {
        text: s.percent === null ? `Pobieram wersję ${s.version}…` : `Pobieram wersję ${s.version}: ${Math.round(s.percent)}%.`,
        tone: 'plain',
        progress: s.percent,
        notes: s.notes,
        actions: []
      }
    case 'ready':
      return { text: `Wersja ${s.version} jest pobrana. Instalacja zamknie program i uruchomi instalator.`, tone: 'good', notes: s.notes, actions: ['install'] }
    case 'failed':
      return { text: s.error, tone: 'error', actions: ['check'] }
  }
}

export interface HelperView {
  text: string
  tone: Tone
  actions: ReadonlyArray<'install' | 'update' | 'repair' | 'remove'>
}

export function helperView(s: HelperStatus | null): HelperView {
  if (!s || s.agent === 'starting') return { text: 'Sprawdzam stan pomocnika…', tone: 'plain', actions: [] }
  if (s.agent === 'missing') return { text: s.note ?? 'Brakuje pliku rs-agent.exe. Zainstaluj program jeszcze raz.', tone: 'warn', actions: [] }
  if (s.agent === 'unavailable') return { text: s.note ?? 'Nie można połączyć się z pomocnikiem.', tone: 'warn', actions: [] }
  const h = s.helper
  if (!h) return { text: s.note ?? 'Stan pomocnika: nie wiadomo.', tone: 'plain', actions: [] }
  const unknown = 'nie wiadomo'
  switch (h.state) {
    case 'missing':
      return { text: 'Pomocnik nie jest zainstalowany.', tone: 'warn', actions: ['install'] }
    case 'ready': {
      const text = `Pomocnik jest zainstalowany, wersja ${h.installed ?? unknown}.`
      // It works, but a part of it is missing.
      return h.detail ? { text: `${text} ${h.detail}`, tone: 'warn', actions: ['repair', 'remove'] } : { text, tone: 'good', actions: ['remove'] }
    }
    case 'outdated':
      return { text: `Zainstalowany pomocnik ma wersję ${h.installed ?? unknown}, a program potrzebuje wersji ${h.bundled ?? unknown}.`, tone: 'warn', actions: ['update', 'remove'] }
    // No button: every one of them would be refused, or would take the helper from the account that has it.
    case 'newer':
      return { text: h.detail ?? 'Na tym komputerze jest już nowszy pomocnik. Zaktualizuj program na tym koncie.', tone: 'warn', actions: [] }
    case 'error':
      return { text: `Pomocnik nie działa.${h.detail ? ` ${h.detail}` : ''}`, tone: 'error', actions: ['repair', 'remove'] }
  }
}

/** The changes themselves are Windows' settings: they stay without the helper, only the way back waits for it. */
export const stayWords = (n: number): string => `${plural(n, 'Zostaje', 'Zostają', 'Zostaje')} w mocy ${counted(n, 'zmiana', 'zmiany', 'zmian')} z „Co zamula”.`

export function removedWords({ activeChanges, left }: HelperRemoved): string {
  const said = ['Pomocnik został usunięty.']
  if (activeChanges === null) said.push('Część zmian z „Co zamula” mogła zostać w mocy, ale ich zapisu nie da się odczytać.')
  else if (activeChanges > 0) said.push(stayWords(activeChanges))
  if (left.length > 0) said.push(`Na dysku ${left.length === 1 ? 'zostaje odłożony folder' : 'zostają odłożone foldery'}: ${left.join(', ')}.`)
  return said.join(' ')
}
