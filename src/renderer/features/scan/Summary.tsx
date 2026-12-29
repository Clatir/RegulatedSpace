/** The scan in one look: what Windows says is used and what it is made of, whether it is whole, when it was made. */
import { useState, type ReactNode } from 'react'
import type { ScanOverview, ScanSummary } from '@shared/api'
import { counted, formatDateTime, formatDuration, formatNumber, formatSize, formatSizeChange, shortPath } from '@shared/format'
import { LINKS_UNKNOWN } from '@shared/net'
import { Dialog } from '../../components/Dialog'
import { Size } from '../../components/Size'
import { cx } from '../../components/ui'
import { VirtualTable } from '../../components/VirtualTable'
import { diskKey, diskName } from './disks'
import { RemoveScanDialog } from './RemoveScanDialog'
import { chooseScan, showInFolders, useDisk } from './store'
import { skipWords } from './words'

const TERMS = {
  windows: ['Zajęte według Windowsa', 'Tyle zajętego miejsca podaje Windows dla tego dysku. Reszta programu musi dać tę samą sumę.'],
  files: ['Pliki', 'Miejsce, które pliki naprawdę zajmują na dysku. Plik z kilkoma nazwami liczy się raz, a plik tylko w chmurze nie zajmuje nic.'],
  accounts: ['Dane systemu plików', 'To, czego dysk i Windows używają same dla siebie: spis plików, dzienniki zmian, miejsce zarezerwowane na aktualizacje. Każda część ma swój wiersz w widoku „Foldery”.'],
  unexplained: ['Niewyjaśnione', 'Tego nie udało się przypisać do żadnego pliku ani do danych systemu plików. Skan jest pełny, gdy to najwyżej 0,1% zajętego miejsca i nic nie zostało pominięte.']
} as const
const NETWORK_TERMS = {
  windows: [TERMS.windows[0], 'Tyle podaje serwer dla całego swojego dysku, razem z tym, czego Twoje konto nie widzi.'],
  files: ['Pliki, które widać', 'Miejsce, które zajmują pliki dostępne dla Twojego konta. Ta liczba nie musi się zgadzać z poprzednią, więc skan dysku sieciowego jest pełny, gdy nic nie zostało pominięte. Próg 0,1%, którego program pilnuje na innych dyskach, tu nie obowiązuje.']
} as const
/** What this program has for other disks and not for one on another computer, each with the reason. */
const NOT_HERE = [
  ['Kosz', 'Windows nie ma Kosza na dyskach sieciowych. To, co stąd usuniesz, trafia do kwarantanny na tym samym dysku.'],
  ['Trzyma Windows', 'Pamięć zapasowa, hibernacja i punkty przywracania są tylko na dyskach tego komputera.'],
  ['Zdrowie dysku', 'Program widzi stąd pliki, a nie sam dysk. O jego stanie wie komputer albo serwer, w którym on jest.'],
  ['Tylko w chmurze', 'Miejsce zwalniają tak programy chmury w swoich folderach na tym komputerze.']
] as const

const Terms = ({ of }: { of: readonly (readonly [string, string])[] }) => (
  <dl className="flex flex-col gap-3">
    {of.map(([name, what]) => (
      <div key={name}>
        <dt className="font-medium">{name}</dt>
        <dd className="leading-snug text-muted">{what}</dd>
      </div>
    ))}
  </dl>
)

function TermsDialog({ network, onClose }: { network: boolean; onClose: () => void }) {
  return (
    <Dialog
      title="Skąd te liczby"
      wide={network}
      onClose={onClose}
      data-testid="terms-dialog"
      actions={
        <button type="button" className="btn" onClick={onClose} data-autofocus="">
          Zamknij
        </button>
      }
    >
      <Terms of={Object.values(network ? NETWORK_TERMS : TERMS)} />
      {network && (
        <>
          <h3 className="mt-2 border-t border-line pt-3 font-medium">Czego nie ma dla dysku sieciowego</h3>
          <Terms of={NOT_HERE} />
        </>
      )}
    </Dialog>
  )
}

function Term({ label, bytes, testId }: { label: string; bytes: number; testId: string }) {
  return (
    <div>
      <div className="text-[11px] text-muted">{label}</div>
      <div className="num text-[17px] leading-tight font-semibold">
        <Size bytes={bytes} data-testid={testId} />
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
                <span className="selectable line-clamp-2 leading-tight break-all whitespace-normal" title={shortPath(r.path)}>
                  {r.path || '–'}
                </span>
              )
            },
            { id: 'reason', header: 'Powód', width: '220px', cell: (r) => <span className="line-clamp-2 leading-tight whitespace-normal" title={skipWords(r)}>{skipWords(r)}</span> }
          ]}
        />
      </div>
    </Dialog>
  )
}

const sum = (rows: ScanOverview['held']): number => rows.reduce((s, r) => s + r.bytes, 0)

function HeldDialog({ overview, onClose }: { overview: ScanOverview; onClose: () => void }) {
  return (
    <Dialog
      title={`Co Windows trzyma na dysku ${diskName(overview.volume)}`}
      wide
      onClose={onClose}
      data-testid="held-dialog"
      actions={
        <button type="button" className="btn" onClick={onClose} data-autofocus="">
          Zamknij
        </button>
      }
    >
      <p className="mb-2 leading-snug text-muted">
        Razem <Size bytes={sum(overview.held)} />. Tu tylko do obejrzenia: co to jest i gdzie się to zmienia.
      </p>
      <ul className="flex flex-col">
        {overview.held.map((h) => (
          <li key={h.name} className="flex flex-col gap-0.5 border-t border-line py-2" data-testid="held-row">
            <div className="flex items-baseline gap-3">
              <span className="min-w-0 flex-1 font-medium">{h.name}</span>
              {h.node !== null && (
                <button
                  type="button"
                  className="text-[12px] text-accent underline"
                  aria-label={`Pokaż w folderach: ${h.name}`}
                  onClick={() => {
                    onClose()
                    showInFolders(h.node!)
                  }}
                >
                  Pokaż w folderach
                </button>
              )}
              <span className="num w-[80px] text-right font-medium">
                <Size bytes={h.bytes} />
              </span>
            </div>
            <span className="text-[12px] leading-snug text-muted">
              {h.what} {h.how}
            </span>
          </li>
        ))}
      </ul>
    </Dialog>
  )
}

export function Summary({ overview, history }: { overview: ScanOverview; history: ScanSummary[] }) {
  const [dialog, setDialog] = useState<'skipped' | 'remove' | 'terms' | 'held' | null>(null)
  const { balance, volume, skipped, held } = overview
  const network = volume.kind === 'network'
  // Whose share it is may change, so it is asked of the disk that is here now.
  const own = useDisk((s) => s.volumes?.some((v) => v.own && diskKey(v) === diskKey(volume)) ?? false)
  return (
    <section className="flex shrink-0 flex-col gap-1.5 px-5 pt-2.5 short:gap-0.5 short:pt-1.5" aria-label="Podsumowanie skanu" data-testid="summary">
      <div className="flex flex-wrap items-start gap-x-3 gap-y-1">
        <Term label={TERMS.windows[0]} bytes={balance.usedByWindows} testId="sum-windows" />
        {network ? (
          <>
            <span className="w-4" />
            <Term label={NETWORK_TERMS.files[0]} bytes={balance.files} testId="sum-files" />
          </>
        ) : (
          <>
            <Sign>=</Sign>
            <Term label={TERMS.files[0]} bytes={balance.files} testId="sum-files" />
            <Sign>+</Sign>
            <Term label={TERMS.accounts[0]} bytes={balance.accounts} testId="sum-accounts" />
            <Sign>+</Sign>
            <Term label={TERMS.unexplained[0]} bytes={balance.unexplained} testId="sum-unexplained" />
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
      {own && (
        <p className="text-[12px] leading-snug text-warn" data-testid="own-share">
          To folder tego komputera, udostępniony w sieci. Te same pliki są też na jego zwykłym dysku, więc usunięcie ich tutaj usuwa je i tam.
        </p>
      )}
      {volume.serverLinks && (
        <p className="text-[12px] leading-snug text-warn" data-testid="server-links">
          {LINKS_UNKNOWN} Jeśli są, te same pliki mogą być policzone więcej niż raz.
        </p>
      )}
      {overview.unsaved && (
        <p className="text-[12px] leading-snug text-warn" data-testid="scan-unsaved">
          Ten skan nie został zapisany i zniknie po zamknięciu programu. {overview.unsaved}
        </p>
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
        {held.length > 0 && (
          <button type="button" className="num text-accent underline" onClick={() => setDialog('held')} data-testid="held-open">
            Trzyma Windows: {formatSize(sum(held))}
          </button>
        )}
        <button type="button" className="ml-auto underline hover:text-fg" onClick={() => setDialog('terms')} data-testid="terms-open">
          Skąd te liczby
        </button>
        <button type="button" className="underline hover:text-fg" onClick={() => setDialog('remove')} data-testid="scan-remove">
          Usuń z historii…
        </button>
      </div>
      {dialog === 'held' && <HeldDialog overview={overview} onClose={() => setDialog(null)} />}
      {dialog === 'terms' && <TermsDialog network={network} onClose={() => setDialog(null)} />}
      {dialog === 'skipped' && <SkippedDialog overview={overview} onClose={() => setDialog(null)} />}
      {dialog === 'remove' && <RemoveScanDialog scan={overview} onClose={() => setDialog(null)} />}
    </section>
  )
}
