/** Add-ons of the browsers and of Explorer: shown only, each is switched in its own program. */
import { useEffect } from 'react'
import type { AddonEntry } from '@shared/slow'
import { EntryList, Name, Waiting } from './parts'
import { load, useSlow } from './store'

const WHERE: Record<AddonEntry['where'], string> = { chrome: 'Chrome', edge: 'Edge', firefox: 'Firefox', eksplorator: 'Eksplorator Windows' }
const state = (a: AddonEntry): string => (a.enabled === null ? 'nie wiadomo' : a.enabled ? 'włączony' : 'wyłączony')
const where = (a: AddonEntry): string => (a.profile ? `${WHERE[a.where]}, profil „${a.profile}”` : WHERE[a.where])
const HOW: Record<AddonEntry['where'], string> = {
  chrome: 'Włączysz go i wyłączysz w Chrome, pod adresem chrome://extensions.',
  edge: 'Włączysz go i wyłączysz w Edge, pod adresem edge://extensions.',
  firefox: 'Włączysz go i wyłączysz w Firefoksie, pod adresem about:addons.',
  eksplorator: 'Włączysz go i wyłączysz w programie, który go dodał.'
}

export function AddonsTab() {
  const read = useSlow((s) => s.read.addons)
  useEffect(() => void load('addons'), [])
  if (!read.data) return <Waiting of={read} id="addons" />
  return (
    <>
      <p className="shrink-0 border-b border-line px-5 py-1.5 text-[12px] text-muted">RegulatedSpace tylko pokazuje dodatki. Włącza się je i wyłącza w programach, do których należą.</p>
      <EntryList
        tab="addons"
        label="Dodatki przeglądarek i Eksploratora"
        noun={['dodatek', 'dodatki', 'dodatków']}
        entries={read.data.entries}
        gaps={read.data.gaps}
        text={(a) => `${a.name} ${where(a)} ${a.program ?? ''}`}
        first={{ key: 'name', desc: false }}
        by={{ name: { by: (a) => a.name }, version: { by: (a) => a.version }, state: { by: state } }}
        empty="Nie znaleziono żadnych dodatków."
        columns={[
          { id: 'name', header: 'Dodatek', width: 'minmax(0,1fr)', cell: (a) => <Name name={a.name} below={where(a)} /> },
          { id: 'version', header: 'Wersja', width: '140px', cell: (a) => <span className="num">{a.version ?? 'nie wiadomo'}</span> },
          { id: 'state', header: 'Stan', width: '130px', cell: (a) => <span className={a.enabled ? undefined : 'text-muted'}>{state(a)}</span> }
        ]}
        bar={(a) => (
          <div className="min-w-0">
            <p className="selectable font-medium break-all" data-testid="slow-name">
              {a.name}
            </p>
            {a.program && <p className="selectable text-[12px] break-all text-muted">{a.program}</p>}
            <p className="text-[12px] text-muted">
              {where(a)}. {HOW[a.where]}
            </p>
          </div>
        )}
      />
    </>
  )
}
