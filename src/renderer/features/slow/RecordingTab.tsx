/** Recording before a stutter (D21): on before a game, the shortcut keeps the last two minutes and names the culprit. */
import { useEffect, useMemo, useState } from 'react'
import { formatDateTime, formatNumber, counted } from '@shared/format'
import type { Recording, SavedRecording } from '@shared/slow'
import { Dialog } from '../../components/Dialog'
import { Segmented, cx } from '../../components/ui'
import { VirtualTable } from '../../components/VirtualTable'
import { go } from '../../store/nav'
import { useAsked } from '../scan/useAsked'
import { readingAt, readingsInSecond, series } from './chart'
import { Culprits } from './Culprits'
import { framesOf, stutterCount } from './frameWords'
import { Frames } from './Frames'
import { RecordingChart } from './RecordingChart'
import { keepRecording, loadRecordings, removeRecording, toggleRecording, useSlow } from './store'
import { momentWords, spanWords } from './words'

function Controls() {
  const r = useSlow((s) => s.recorder)
  if (!r) return <p className="px-5 py-3 text-muted">Czytam stan nagrywania…</p>
  return (
    <div className="flex shrink-0 flex-col gap-1 border-b border-line px-5 py-2">
      <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
        <button type="button" className={cx('btn', !r.on && 'btn-accent')} onClick={() => void toggleRecording(!r.on)} data-testid="record-toggle">
          {r.on ? 'Wyłącz nagrywanie' : 'Włącz nagrywanie'}
        </button>
        <button type="button" className={cx('btn', r.on && 'btn-accent')} disabled={!r.on} onClick={() => void keepRecording()} data-testid="record-mark">
          Zachowaj ostatnie 2 minuty
        </button>
        <span className="num" role="status" data-testid="record-state">
          {r.on ? `Nagrywa od ${formatDateTime(r.startedAt).slice(-5)}.` : 'Nagrywanie jest wyłączone.'}
        </span>
        <button type="button" className="ml-auto text-[12px] text-muted underline hover:text-fg" onClick={() => go('settings')} data-testid="record-settings">
          Zmień skrót w ustawieniach
        </button>
      </div>
      <p className="text-[12px] leading-snug text-muted">
        Włącz przed grą. Gdy przytnie, naciśnij <b className="text-fg">{r.shortcut.replaceAll('+', ' + ')}</b>: program zachowa ostatnie 2 minuty i powie, co było u granicy. Skrót
        działa tylko w trakcie nagrywania, a w grze usłyszysz sygnał.
      </p>
      {r.on && !r.shortcutFree && <p className="text-[12px] text-warn">Ten skrót zajął inny program. Zostaje przycisk albo inny skrót.</p>}
      {r.on && r.frames.on && (
        <p className="text-[12px] text-muted" data-testid="record-frames">
          Nagrywa też klatki gry.
        </p>
      )}
      {r.on && r.frames.why && (
        <p className="text-[12px] leading-snug text-warn" data-testid="record-frames">
          {r.frames.why}
        </p>
      )}
      {r.note && <p className="text-[12px] text-warn">{r.note}</p>}
    </div>
  )
}

function Numbers({ recording }: { recording: Recording }) {
  const [at, setAt] = useState(0)
  const panels = useMemo(() => series(recording), [recording])
  // One row per second is what a person can read; the chart has every reading. Counted from the end, so the last one is there.
  const second = readingsInSecond(recording.samples)
  const rows = recording.samples.flatMap((_, i, all) => ((all.length - 1 - i) % second === 0 ? [i] : []))
  return (
    <div className="flex h-[300px] flex-col rounded-lg border border-line" data-testid="recording-numbers">
      <VirtualTable
        label="Liczby z nagrania"
        total={rows.length}
        rowAt={(i) => rows[i]}
        selected={at}
        onSelect={setAt}
        columns={[
          { id: 't', header: 'Przed skrótem', width: '110px', cell: (i) => <span className="num">{formatNumber(Math.max(0, Math.round((recording.markedAt - recording.samples[i]!.t) / 1000)))} s</span> },
          ...panels.map((p) => ({ id: p.id, header: p.short, width: 'minmax(0,1fr)', align: 'right' as const, cell: (i: number) => <span className="num">{p.write(readingAt(p, i, second))}</span> }))
        ]}
      />
    </div>
  )
}

function Report({ saved, recording }: { saved: SavedRecording; recording: Recording }) {
  const [show, setShow] = useState<'chart' | 'numbers'>('chart')
  const frames = useMemo(() => framesOf(recording), [recording])
  const stutters = frames?.report?.stutters ?? []
  const blamed = [...saved.moments, ...stutters.flatMap((s) => (s.moment ? [s.moment] : []))]
  return (
    <>
      {frames && <Frames {...frames} markedAt={recording.markedAt} />}
      {frames && <h3 className="font-medium">Co było u granicy</h3>}
      {saved.moments.length === 0 ? (
        <p data-testid="moment">W tym nagraniu ({spanWords(saved.seconds)}) nic nie było u granicy: ani procesor, ani pamięć, dysk, karta graficzna czy sterowniki.</p>
      ) : (
        <ol className="flex flex-col gap-2">
          {saved.moments.map((m) => {
            const w = momentWords(m, recording.markedAt)
            return (
              <li key={m.from} className="rounded-lg border border-warn/50 bg-panel px-3 py-2 leading-snug" data-testid="moment">
                <p className="num">
                  <b>{w.cause}</b> <span className="text-[12px] text-muted">{w.when}</span>
                </p>
                <p>{w.text}</p>
                <p className="selectable">{w.culprit}</p>
                {w.also && <p className="text-[12px] text-muted">{w.also}</p>}
              </li>
            )
          })}
        </ol>
      )}
      <Culprits id={saved.id} moments={blamed} />
      <div>
        <Segmented
          aria-label="Przebieg nagrania jako"
          value={show}
          options={[
            { value: 'chart', label: 'Wykres' },
            { value: 'numbers', label: 'Liczby' }
          ]}
          onChange={setShow}
          data-testid="recording-as"
        />
      </div>
      {show === 'chart' ? <RecordingChart recording={recording} moments={saved.moments} stutters={stutters} /> : <Numbers recording={recording} />}
    </>
  )
}

function Detail({ saved }: { saved: SavedRecording }) {
  const asked = useAsked(`recording ${saved.id}`, 0, () => window.rs.slow.recording(saved.id))
  const r = asked.data
  const recording = r?.ok ? r.value : null
  return (
    <>
      <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
        <h2 className="num text-[14px] font-medium">Nagranie z {formatDateTime(saved.at)}</h2>
        <button type="button" className="ml-auto text-[12px] text-muted underline hover:text-fg" onClick={() => useSlow.setState({ removing: saved })} data-testid="recording-remove">
          Usuń nagranie…
        </button>
      </div>
      {recording ? <Report saved={saved} recording={recording} /> : !r ? <p className="text-muted">{asked.error ?? 'Czytam nagranie…'}</p> : <p className="text-danger">{r.ok ? '' : r.error}</p>}
    </>
  )
}

export function RemoveDialog() {
  const saved = useSlow((s) => s.removing)
  if (!saved) return null
  const close = () => useSlow.setState({ removing: null })
  return (
    <Dialog
      title="Usunąć to nagranie?"
      onClose={close}
      data-testid="recording-remove-dialog"
      actions={
        <>
          <button type="button" className="btn" onClick={close} data-autofocus="">
            Anuluj
          </button>
          <button
            type="button"
            className="btn btn-accent"
            onClick={() => {
              close()
              void removeRecording(saved.id)
            }}
            data-testid="recording-remove-confirm"
          >
            Usuń nagranie
          </button>
        </>
      }
    >
      <p className="leading-snug">Nagranie z {formatDateTime(saved.at)} zniknie z dysku i nie da się go przywrócić.</p>
    </Dialog>
  )
}

export function RecordingTab() {
  const recordings = useSlow((s) => s.recordings)
  const error = useSlow((s) => s.recordingsError)
  const chosen = useSlow((s) => s.recording)
  useEffect(() => void loadRecordings(), [])
  const saved = recordings?.find((r) => r.id === chosen) ?? recordings?.[0]
  return (
    <>
      <Controls />
      {error ? (
        <p className="px-5 py-3 text-danger" role="alert">
          Nie udało się odczytać listy nagrań. {error}
        </p>
      ) : !recordings ? (
        <p className="px-5 py-3 text-muted">Czytam listę nagrań…</p>
      ) : !saved ? (
        <p className="px-5 py-3 text-muted">Nie ma jeszcze żadnego nagrania.</p>
      ) : (
        <div className="flex min-h-[200px] flex-1 narrow:flex-none narrow:flex-col">
          <ul className="w-[190px] shrink-0 overflow-y-auto border-r border-line py-2 narrow:max-h-[130px] narrow:w-full narrow:border-r-0 narrow:border-b" aria-label="Nagrania">
            {recordings.map((r) => (
              <li key={r.id}>
                <button
                  type="button"
                  aria-pressed={r.id === saved.id}
                  className={cx('num block w-full px-5 py-1.5 text-left leading-snug', r.id === saved.id ? 'bg-accent-soft' : 'hover:bg-hover')}
                  onClick={() => useSlow.setState({ recording: r.id })}
                  data-testid="recording-row"
                >
                  <span className="block">{formatDateTime(r.at)}</span>
                  <span className="block text-[12px] text-muted">{r.unreadable ? 'nie da się odczytać' : [stutterCount(r), r.moments.length ? counted(r.moments.length, 'moment', 'momenty', 'momentów') : 'nic u granicy'].filter(Boolean).join(', ')}</span>
                </button>
              </li>
            ))}
          </ul>
          <div className="flex min-w-0 flex-1 flex-col gap-3 overflow-y-auto px-5 pt-3 pb-20 *:shrink-0">
            <Detail key={saved.id} saved={saved} />
          </div>
        </div>
      )}
    </>
  )
}
