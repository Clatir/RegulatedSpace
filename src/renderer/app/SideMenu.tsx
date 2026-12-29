// adapted from RD src/renderer/app/SideMenu.tsx @ 36452d6
import { go } from '../store/nav'
import { cx } from '../components/ui'
import { useApp } from '../store/app'
import { PAGES, pageKeys } from './pages'

const ITEM = 'flex h-[32px] w-full shrink-0 items-center gap-2 rounded-lg px-2.5 text-left narrow:justify-center narrow:px-0 transition-colors duration-100'

export function SideMenu({ page }: { page: string }) {
  const updates = useApp((s) => s.updates)
  const version = updates?.state === 'available' || updates?.state === 'ready' ? updates.version : null
  return (
    <nav
      aria-label="Menu programu"
      className="flex w-[176px] narrow:w-[52px] shrink-0 flex-col gap-0.5 overflow-y-auto border-r border-line bg-side px-2 py-3"
      data-testid="side-menu"
      onKeyDown={(e) => {
        if (e.key !== 'ArrowDown' && e.key !== 'ArrowUp') return
        const items = Array.from(e.currentTarget.querySelectorAll('button'))
        const at = items.indexOf(document.activeElement as HTMLButtonElement)
        e.preventDefault()
        items[(at + (e.key === 'ArrowDown' ? 1 : -1) + items.length) % items.length]?.focus()
      }}
    >
      {PAGES.map((p) => {
        const active = p.id === page
        const keys = pageKeys(p.id)
        return (
          <button
            key={p.id}
            type="button"
            onClick={() => go(p.id)}
            title={keys ? `${p.name} (${keys})` : p.name}
            aria-current={active ? 'page' : undefined}
            data-testid={`nav-${p.id}`}
            className={cx(ITEM, 'relative', active ? 'bg-accent-soft font-medium' : 'hover:bg-line')}
          >
            <span className={active ? 'text-accent' : 'text-muted'}>
              <p.icon />
            </span>
            {/* Only its icon is seen in a narrow window; the name stays for a screen reader. */}
            <span className="min-w-0 flex-1 truncate narrow:sr-only">{p.name}</span>
            {p.id === 'settings' && version && (
              <span className="num shrink-0 rounded-full bg-accent px-1.5 text-[11px] leading-[17px] text-on-accent narrow:absolute narrow:top-1 narrow:right-1 narrow:h-2 narrow:w-2 narrow:overflow-hidden narrow:p-0 narrow:text-transparent" title={`Jest nowa wersja ${version}`} data-testid="nav-update">
                <span className="sr-only">nowa wersja </span>
                {version}
              </span>
            )}
          </button>
        )
      })}
    </nav>
  )
}
