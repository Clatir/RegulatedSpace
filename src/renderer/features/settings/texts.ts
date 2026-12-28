/** What the settings say about the updates and the helper in each of their states, and which buttons they offer. */
import type { HelperStatus, UpdateStatus } from '@shared/api'
import { formatDateTime } from '@shared/format'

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
    case 'ready':
      return { text: `Pomocnik jest zainstalowany, wersja ${h.installed ?? unknown}.`, tone: 'good', actions: ['remove'] }
    case 'outdated':
      return { text: `Zainstalowany pomocnik ma wersję ${h.installed ?? unknown}, a program potrzebuje wersji ${h.bundled ?? unknown}.`, tone: 'warn', actions: ['update', 'remove'] }
    case 'error':
      return { text: `Pomocnik nie działa.${h.detail ? ` ${h.detail}` : ''}`, tone: 'error', actions: ['repair', 'remove'] }
  }
}
