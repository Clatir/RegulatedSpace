/** Temperatures and what the disks say about their health. What cannot be read says why. */
import { useEffect } from 'react'
import type { SensorRow } from '@shared/slow'
import { cx } from '../../components/ui'
import { Again, StaleReading, Waiting } from './parts'
import { load, useSlow } from './store'

const KIND = { karta: 'Karta graficzna', dysk: 'Dysk', procesor: 'Procesor' } as const
const HEALTH = { dobry: ['dobry', 'text-accent'], uwaga: ['wymaga uwagi', 'text-warn'], zly: ['zły', 'text-danger'] } as const

function Card({ row }: { row: SensorRow }) {
  const health = row.health ? HEALTH[row.health] : null
  return (
    <li className="flex flex-col gap-1.5 rounded-lg border border-line bg-panel px-4 py-3" data-testid={`sensor-${row.id}`}>
      <p className="text-[11px] text-muted">{KIND[row.kind]}</p>
      <p className="font-medium break-words">{row.name}</p>
      <p className="num text-[22px] leading-tight font-semibold">{row.celsius === null ? <span className="text-[15px] font-normal text-muted">temperatura: nie wiadomo</span> : `${row.celsius}\u00a0°C`}</p>
      {row.kind === 'dysk' && (
        <p>
          Stan dysku: <span className={cx('font-medium', health?.[1] ?? 'text-muted')}>{health?.[0] ?? 'nie wiadomo'}</span>
        </p>
      )}
      {row.detail && <p className="text-[12px] leading-snug text-muted">{row.detail}</p>}
    </li>
  )
}

export function SensorsTab() {
  const read = useSlow((s) => s.read.sensors)
  useEffect(() => void load('sensors'), [])
  if (!read.data) return <Waiting of={read} id="sensors" />
  return (
    <>
      <StaleReading id="sensors" />
      <div className="min-h-0 flex-1 overflow-y-auto px-5 pt-3 pb-20">
        <div className="mb-3 flex flex-wrap items-center gap-x-3 gap-y-1">
          <Again ids={['sensors']} data-testid="sensors-again" />
          <p className="text-[12px] text-muted">To same pomiary, więc nie ma tu czego wyłączać.</p>
        </div>
        {read.data.length === 0 ? (
          <p className="text-muted">Nie udało się odczytać żadnego czujnika.</p>
        ) : (
          <ul className="grid grid-cols-[repeat(auto-fill,minmax(250px,1fr))] gap-3">
            {read.data.map((row) => (
              <Card key={row.id} row={row} />
            ))}
          </ul>
        )}
      </div>
    </>
  )
}
