/**
 * The disks of the computer and of the history, each with how full it is, its last scan and „Skanuj”. In a low window a
 * disk whose result is on view shrinks the cards to one line, so that the result's list keeps its rows.
 */
import { useState } from 'react'
import { counted, formatDateTime, formatSize } from '@shared/format'
import { Dialog } from '../../components/Dialog'
import { Size } from '../../components/Size'
import { cx } from '../../components/ui'
import { useApp } from '../../store/app'
import { useShort } from '../../lib/useShort'
import { diskList, diskName, type DiskEntry } from './disks'
import { chooseDisk, currentDisk, currentScan, reloadScans, removeDamaged, startScan, useDisk } from './store'

/** Why „Skanuj” cannot be pressed, null = it can. */
export function useScanBlock(): (entry: DiskEntry) => string | null {
  const helper = useApp((s) => s.helper)
  const progress = useDisk((s) => s.progress)
  return (entry) => {
    const { volume } = entry
    if (!volume) return 'Dysk nie jest teraz podłączony.'
    if (progress.some((p) => p.volume === volume.path)) return 'Skan tego dysku już trwa.'
    if (helper?.agent !== 'running') return 'Program pomocniczy nie działa.'
    if (volume.method === 'mft' && helper.helper?.state !== 'ready') return 'Najpierw potrzebny jest pomocnik.'
    return null
  }
}

const OWN = 'Folder tego komputera, udostępniony w sieci. Te same pliki są też na jego zwykłym dysku.'

interface CardProps {
  entry: DiskEntry
  chosen: boolean
  block: string | null
  /** The list of connected disks was read. */
  known: boolean
}

/** One line: the name and the free space; „Skanuj” stands by the chosen disk. */
function Chip({ entry, chosen, block, known }: CardProps) {
  const { volume, info } = entry
  const name = diskName(info)
  return (
    <div
      className={cx('flex min-w-0 items-center rounded-lg border', chosen ? 'border-accent bg-accent-soft' : 'border-line bg-panel hover:bg-hover')}
      title={volume?.own ? OWN : info.kind === 'network' ? 'Dysk sieciowy: widać tylko to, do czego konto ma dostęp.' : undefined}
      data-testid={`disk-${info.letter ?? 'net'}`}
    >
      <button type="button" aria-pressed={chosen} className="flex min-w-0 items-baseline gap-2 px-3 py-1 text-left" onClick={() => chooseDisk(entry.key)}>
        <span className="font-semibold">{name}</span>
        <span className="max-w-[140px] truncate text-[12px] text-muted">{info.label}</span>
        <span className={cx('num text-[12px]', !volume && 'text-warn')}>{volume ? `wolne ${formatSize(volume.freeBytes)}` : known ? 'niepodłączony' : 'nie wiadomo, czy podłączony'}</span>
      </button>
      {chosen && volume && (
        <button type="button" className="btn mr-0.5 my-0.5 h-[24px] shrink-0" disabled={block !== null} title={block ?? undefined} aria-label={`Skanuj dysk ${name}`} onClick={() => void startScan(volume)} data-testid="scan-start">
          Skanuj
        </button>
      )}
    </div>
  )
}

function Card({ entry, chosen, block, known }: CardProps) {
  const { volume, info, last } = entry
  const name = diskName(info)
  const network = info.kind === 'network'
  return (
    <div
      className={cx('flex min-w-0 flex-col gap-0.5 rounded-lg border px-3 py-1.5', chosen ? 'border-accent bg-accent-soft' : 'border-line bg-panel hover:bg-hover')}
      onClick={() => chooseDisk(entry.key)}
      title={volume?.own ? OWN : network ? 'Dysk sieciowy: widać tylko to, do czego konto ma dostęp.' : undefined}
      data-testid={`disk-${info.letter ?? 'net'}`}
    >
      <div className="flex items-center gap-2">
        <button type="button" aria-pressed={chosen} className="flex min-w-0 flex-1 items-baseline gap-2 text-left">
          <span className="text-[15px] font-semibold">{name}</span>
          <span className="min-w-0 truncate text-[12px] text-muted">{info.label}</span>
        </button>
        {volume && (
          <button
            type="button"
            className={cx('btn shrink-0', chosen && !last && !block && 'btn-accent')}
            disabled={block !== null}
            title={block ?? undefined}
            aria-label={`Skanuj dysk ${name}`}
            onClick={(e) => {
              e.stopPropagation()
              void startScan(volume)
            }}
            data-testid="scan-start"
          >
            Skanuj
          </button>
        )}
      </div>
      {volume ? (
        <>
          <div aria-hidden="true" className="my-0.5 h-[4px] overflow-hidden rounded-full bg-line-strong">
            <div className="h-full bg-accent" style={{ width: `${volume.totalBytes > 0 ? (volume.usedBytes / volume.totalBytes) * 100 : 0}%` }} />
          </div>
          <div className="num text-[12px]">
            Wolne <Size bytes={volume.freeBytes} /> z <Size bytes={volume.totalBytes} />
          </div>
        </>
      ) : (
        <div className="text-[12px] text-warn">{known ? 'Teraz niepodłączony' : 'Nie wiadomo, czy jest podłączony'}</div>
      )}
      <div className="num text-[12px] text-muted">{last ? `Ostatni skan: ${formatDateTime(last.finishedAt)}` : 'Jeszcze nie skanowany'}</div>
      {network && <div className="text-[11.5px] leading-snug text-muted">{volume?.own ? 'Folder tego komputera, udostępniony w sieci.' : 'Widać tylko to, do czego masz dostęp.'}</div>}
    </div>
  )
}

export function DiskStrip() {
  const volumes = useDisk((s) => s.volumes)
  const scans = useDisk((s) => s.scans)
  const chosen = useDisk(currentDisk)
  const all = useDisk((s) => s.all)
  const error = useDisk((s) => s.volumesError)
  const silent = useDisk((s) => s.silent)
  const damaged = useDisk((s) => s.damaged)
  const broken = damaged.filter((d) => !d.held)
  const [asking, setAsking] = useState(false)
  const blocked = useScanBlock()
  const short = useShort()
  const result = useDisk((s) => currentScan(s) !== null)
  const compact = short && result
  const One = compact ? Chip : Card
  if (!volumes || !scans) return <p className="px-5 pt-3 text-muted">Wczytuję listę dysków…</p>
  return (
    <div className={cx('shrink-0 px-5', compact ? 'pt-2' : 'pt-3')}>
      {error && (
        <p className="mb-2 text-danger" role="alert" data-testid="volumes-error">
          Nie udało się odczytać listy dysków. {error}
        </p>
      )}
      <div role="group" aria-label="Dyski" className={compact ? 'flex flex-wrap gap-2' : 'grid grid-cols-[repeat(auto-fill,minmax(256px,1fr))] gap-2'}>
        {diskList(volumes, scans).map((entry) => (
          <One key={entry.key} entry={entry} chosen={!all && entry.key === chosen} block={blocked(entry)} known={error === null} />
        ))}
      </div>
      {broken.length > 0 && (
        <p className="mt-1.5 text-[12px] text-warn" data-testid="scans-damaged">
          Nie da się odczytać {counted(broken.length, 'zapisanego skanu', 'zapisanych skanów', 'zapisanych skanów')}, bo {broken.length === 1 ? 'jego plik jest uszkodzony' : 'ich pliki są uszkodzone'}. Razem{' '}
          <Size bytes={broken.reduce((sum, x) => sum + x.bytes, 0)} />.{' '}
          <button type="button" className="underline hover:text-fg" onClick={() => setAsking(true)} data-testid="scans-damaged-remove">
            Usuń z historii
          </button>
        </p>
      )}
      {broken.length < damaged.length && (
        <p className="mt-1.5 text-[12px] text-warn" data-testid="scans-held">
          Inny program trzyma teraz {counted(damaged.length - broken.length, 'plik historii skanów', 'pliki historii skanów', 'plików historii skanów')}, więc lista jest niepełna.{' '}
          <button type="button" className="underline hover:text-fg" onClick={() => void reloadScans()}>
            Spróbuj ponownie
          </button>
        </p>
      )}
      {asking && (
        <Dialog
          title="Usunąć uszkodzone skany z historii?"
          onClose={() => setAsking(false)}
          data-testid="scans-damaged-dialog"
          actions={
            <>
              <button type="button" className="btn" onClick={() => setAsking(false)} data-autofocus="">
                Anuluj
              </button>
              <button
                type="button"
                className="btn btn-accent"
                onClick={() => {
                  setAsking(false)
                  void removeDamaged()
                }}
                data-testid="scans-damaged-confirm"
              >
                Usuń z historii
              </button>
            </>
          }
        >
          <p className="leading-snug">Znikną tylko zapisane wyniki, których program nie potrafi już otworzyć. Pliki na dyskach zostają bez zmian.</p>
        </Dialog>
      )}
      {silent.map((v) => (
        <p key={v.path} className="mt-1.5 text-[12px] text-warn" data-testid="disk-silent">
          {v.path} – nie da się teraz zeskanować. {v.detail}
        </p>
      ))}
    </div>
  )
}
