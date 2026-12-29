/** „Skanuj kilka dysków…”: one click for the disks ticked. Shown when there is more than one to choose from. */
import { useState } from 'react'
import { counted } from '@shared/format'
import { Dialog } from '../../components/Dialog'
import { Size } from '../../components/Size'
import { diskList, diskName } from './disks'
import { useScanBlock } from './DiskStrip'
import { startScans, useDisk } from './store'

export function ScanSeveral() {
  const volumes = useDisk((s) => s.volumes)
  const scans = useDisk((s) => s.scans)
  const blocked = useScanBlock()
  /** The ticks of the open question, by the path of the disk. */
  const [ticked, setTicked] = useState<string[] | null>(null)
  const disks = diskList(volumes ?? [], scans ?? []).flatMap((entry) => (entry.volume ? [{ volume: entry.volume, block: blocked(entry) }] : []))
  if (disks.length < 2) return null
  const ready = disks.filter((d) => !d.block).map((d) => d.volume)
  const chosen = ready.filter((v) => ticked?.includes(v.path))
  const close = () => setTicked(null)
  return (
    <>
      {/* A network disk is read folder by folder for a long time, so it waits for a tick of its own. */}
      {/* Never `disabled`: the window gives the focus back to it just when every disk has begun. */}
      <button type="button" className="btn" aria-disabled={ready.length === 0 || undefined} title={ready.length === 0 ? (disks[0]!.block ?? undefined) : undefined} onClick={() => ready.length > 0 && setTicked(ready.filter((v) => v.kind === 'internal').map((v) => v.path))} data-testid="scan-several">
        Skanuj kilka dysków…
      </button>
      {ticked && (
        <Dialog
          title="Które dyski przeskanować?"
          onClose={close}
          data-testid="scan-several-dialog"
          actions={
            <>
              <button type="button" className="btn" onClick={close}>
                Anuluj
              </button>
              <button
                type="button"
                className="btn btn-accent"
                disabled={chosen.length === 0}
                onClick={() => {
                  close()
                  startScans(chosen)
                }}
                data-autofocus=""
                data-testid="scan-several-start"
              >
                {chosen.length === 0 ? 'Skanuj' : `Skanuj ${counted(chosen.length, 'dysk', 'dyski', 'dysków')}`}
              </button>
            </>
          }
        >
          <ul className="flex flex-col gap-1">
            {disks.map(({ volume, block }) => (
              <li key={volume.path}>
                <label className={`flex items-baseline gap-2 rounded px-1 py-1 ${block ? 'text-muted' : 'hover:bg-hover'}`}>
                  <input
                    type="checkbox"
                    className="accent-accent"
                    disabled={block !== null}
                    checked={!block && ticked.includes(volume.path)}
                    onChange={(e) => setTicked(e.target.checked ? [...ticked, volume.path] : ticked.filter((p) => p !== volume.path))}
                    data-testid={`scan-several-${volume.letter ?? 'net'}`}
                  />
                  <span className="font-medium">{diskName(volume)}</span>
                  <span className="min-w-0 truncate text-muted">{volume.label}</span>
                  <span className="num ml-auto shrink-0 text-[12px] text-muted">{block ?? (volume.kind === 'network' ? 'sieciowy, trwa dłużej' : <>zajęte <Size bytes={volume.usedBytes} /></>)}</span>
                </label>
              </li>
            ))}
          </ul>
          <p className="mt-2 text-[12px] leading-snug text-muted">Osobne dyski są czytane naraz. Partycje tego samego dysku i to, co by sobie przeszkadzało, idą po kolei.</p>
        </Dialog>
      )}
    </>
  )
}
