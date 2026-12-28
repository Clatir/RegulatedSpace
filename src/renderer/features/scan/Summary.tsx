/** The scan in one look: what Windows says is used and what it is made of, whether it is whole, when it was made. */
import { useState, type ReactNode } from 'react'
import type { ScanOverview, ScanSummary } from '@shared/api'
import { counted, formatDateTime, formatDuration, formatNumber, formatSize, formatSizeChange } from '@shared/format'
import { Dialog } from '../../components/Dialog'
import { cx } from '../../components/ui'
import { VirtualTable } from '../../components/VirtualTable'
import { diskKey, diskName } from './disks'
import { chooseScan, removeScan } from './store'
import { skipWords } from './words'

function Term({ label, bytes, testId }: { label: string; bytes: number; testId: string }) {
  return (
    <div>
      <div className="text-[11px] text-muted">{label}</div>
      <div className="num text-[17px] leading-tight font-semibold" data-testid={testId}>
        {formatSize(bytes)}
      </div>
    </div>
  )
}

const Sign = ({ children }: { children: ReactNode }) => <span className="self-end pb-0.5 text-[15px] text-muted">{children}</span>

function SkippedDialog({ overview, onClose }: { overview: ScanOverview; onClose: () => void }) {
  const [at, setAt] = useState(0)
  const rows = overview.skipped
  return (
    <Dialog
      title={`Pominięte miejsca na dysku ${diskName(overview.volume)}`}
      wide
      onClose={onClose}
      data-testid="skipped-dialog"
      actions={
        <button type="button" className="btn" onClick={onClose}>
          Zamknij
        </button>
      }
    >
      <div className="flex h-[360px] flex-col rounded-lg border border-line">
        <VirtualTable
          label="Pominięte miejsca"
          total={rows.length}
          rowAt={(i) => rows[i]}
          rowHeight={44}
          selected={at}
          onSelect={setAt}
          columns={[
            {
              id: 'path',
              header: 'Ścieżka',
              width: 'minmax(0,1fr)',
              cell: (r) => (
                <span className="selectable line-clamp-2 leading-tight break-all whitespace-normal" title={r.path}>
                  {r.path || '–'}
                </span>
              )
            },
            { id: 'reason', header: 'Powód', width: '220px', cell: (r) => <span className="line-clamp-2 leading-tight whitespace-normal">{skipWords(r)}</span> }
          ]}
        />
      </div>
    </Dialog>
  )
}

export function Summary({ overview, history }: { overview: ScanOverview; history: ScanSummary[] }) {
  const [dialog, setDialog] = useState<'skipped' | 'remove' | null>(null)
  const { balance, volume, skipped } = overview
  const network = volume.kind === 'network'
  return (
    <section className="flex shrink-0 flex-col gap-1.5 px-5 pt-2.5 short:gap-0.5 short:pt-1.5" aria-label="Podsumowanie skanu" data-testid="summary">
      <div className="flex flex-wrap items-start gap-x-3 gap-y-1">
        <Term label="Zajęte według Windowsa" bytes={balance.usedByWindows} testId="sum-windows" />
        {network ? (
          <>
            <span className="w-4" />
            <Term label="Pliki, które widać" bytes={balance.files} testId="sum-files" />
          </>
        ) : (
          <>
            <Sign>=</Sign>
            <Term label="Pliki" bytes={balance.files} testId="sum-files" />
            <Sign>+</Sign>
            <Term label="Dane systemu plików" bytes={balance.accounts} testId="sum-accounts" />
            <Sign>+</Sign>
            <Term label="Niewyjaśnione" bytes={balance.unexplained} testId="sum-unexplained" />
          </>
        )}
        <span
          className={cx('ml-auto rounded-full border px-2.5 py-0.5 text-[12px] font-medium', balance.complete ? 'border-accent text-accent' : 'border-warn text-warn')}
          data-testid="scan-state"
        >
          {balance.complete ? '✓ Skan pełny' : '! Skan niepełny'}
        </span>
      </div>
      {!balance.complete && (
        <ul className="flex flex-wrap gap-x-3 text-[12px] leading-snug text-warn" data-testid="scan-reasons">
          {balance.reasons.map((r) => (
            <li key={r}>{r}</li>
          ))}
        </ul>
      )}
      <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-[12px] text-muted">
        <label className="flex items-center gap-1.5">
          Skan z
          <select
            className="input num w-auto text-[12px]"
            value={overview.id}
            onChange={(e) => chooseScan(diskKey(volume), e.target.value)}
            data-testid="scan-history"
          >
            {history.map((s, i) => (
              <option key={s.id} value={s.id}>
                {formatDateTime(s.finishedAt)}
                {i === 0 ? ' (najnowszy)' : ''}
              </option>
            ))}
          </select>
        </label>
        <span className="num">trwał {formatDuration(overview.finishedAt - overview.startedAt)}</span>
        <span className="num" data-testid="scan-changed">
          {balance.changedDuring === 0 ? 'bez zmian w trakcie' : `w trakcie zmieniło się o ${formatSizeChange(balance.changedDuring)}`}
        </span>
        <span className="num" data-testid="scan-counts">
          {counted(overview.files, 'plik', 'pliki', 'plików')} w {formatNumber(overview.folders)} {overview.folders === 1 ? 'folderze' : 'folderach'}
        </span>
        {skipped.length > 0 ? (
          <button type="button" className="text-accent underline" onClick={() => setDialog('skipped')} data-testid="skipped-open">
            Pominięte miejsca: {formatNumber(skipped.length)}
          </button>
        ) : (
          <span>nic nie pominięto</span>
        )}
        <button type="button" className="ml-auto underline hover:text-fg" onClick={() => setDialog('remove')} data-testid="scan-remove">
          Usuń z historii
        </button>
      </div>
      {dialog === 'skipped' && <SkippedDialog overview={overview} onClose={() => setDialog(null)} />}
      {dialog === 'remove' && (
        <Dialog
          title="Usunąć ten skan z historii?"
          onClose={() => setDialog(null)}
          data-testid="scan-remove-dialog"
          actions={
            <>
              <button type="button" className="btn" onClick={() => setDialog(null)} data-autofocus="">
                Anuluj
              </button>
              <button
                type="button"
                className="btn btn-accent"
                onClick={() => {
                  setDialog(null)
                  void removeScan(overview.id)
                }}
                data-testid="scan-remove-confirm"
              >
                Usuń z historii
              </button>
            </>
          }
        >
          <p className="leading-snug">
            Zniknie zapisany wynik skanu dysku {diskName(volume)} z {formatDateTime(overview.finishedAt)}. Pliki na dysku zostają bez zmian.
          </p>
        </Dialog>
      )}
    </section>
  )
}
