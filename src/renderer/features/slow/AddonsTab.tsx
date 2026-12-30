/** Add-ons of Explorer are switched off here; a browser's own only in the browser, whose page of add-ons is opened. */
import { useEffect } from 'react'
import type { AddonEntry } from '@shared/slow'
import { addonOffer } from './offers'
import { EntryBar, EntryList, Name, rowMenu, StaleReading, useNow, Waiting } from './parts'
import { load, useSlow } from './store'
import { ADDON_PAGE } from './words'

const WHERE: Record<AddonEntry['where'], string> = { chrome: 'Chrome', edge: 'Edge', firefox: 'Firefox', eksplorator: 'Eksplorator Windows' }
const state = (a: AddonEntry): string => (a.changeTrouble ? 'zmieniony, wymaga uwagi' : a.enabled === null ? 'nie wiadomo' : a.enabled ? 'włączony' : a.changeId ? 'wyłączony przez RegulatedSpace' : 'wyłączony')
const where = (a: AddonEntry): string => (a.profile ? `${WHERE[a.where]}, profil „${a.profile}”` : WHERE[a.where])
export function AddonsTab() {
  const read = useSlow((s) => s.read.addons)
  const now = useNow()
  useEffect(() => {
    const again = () => void load('addons')
    again()
    // Back from the browser, where one may have been switched.
    window.addEventListener('focus', again)
    return () => window.removeEventListener('focus', again)
  }, [])
  if (!read.data) return <Waiting of={read} id="addons" />
  const unknown = read.data.changesUnknown
  return (
    <>
      <StaleReading id="addons" />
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
          { id: 'state', header: 'Stan', width: '210px', cell: (a) => <span className={a.enabled ? undefined : 'text-muted'}>{state(a)}</span> }
        ]}
        bar={(a) => (
          <EntryBar offer={addonOffer(a, now, unknown)} program={a.program} guarded={a.protected}>
            <p className="selectable font-medium break-all" data-testid="slow-name">
              {a.name}
            </p>
            {a.program && <p className="selectable text-[12px] break-all text-muted">{a.program}</p>}
            <p className="text-[12px] text-muted">{where(a)}</p>
            {a.where !== 'eksplorator' && (
              <p className="text-[12px] text-muted">
                Adres strony z dodatkami:{' '}
                <span className="selectable text-fg" data-testid="addon-address">
                  {ADDON_PAGE[a.where].address}
                </span>
              </p>
            )}
          </EntryBar>
        )}
        menu={(a) => rowMenu(addonOffer(a, now, unknown), a.program, a.protected)}
      />
    </>
  )
}
