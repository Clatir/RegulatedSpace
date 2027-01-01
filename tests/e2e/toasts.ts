/** Messages over an open window: what they cover of it, in the sizes a person may have. */
import { writeFileSync } from 'node:fs'
import { expect, type ElectronApplication, type Page } from '@playwright/test'

const SIZES = [
  { name: 'najmniejsze', width: 1000, height: 680, zoom: 1 },
  { name: '1440x900', width: 1440, height: 900, zoom: 1 },
  { name: '150', width: 1000, height: 680, zoom: 1.5 }
]

/** For RS_FAKE_LOST: two things of the fake's quarantine, one of them with a long path. */
export const TWO_LOST = { RS_FAKE_QUARANTINE: '1', RS_FAKE_LOST: 'dytor' }

/** Two errors on view: unlike the other messages they stay, however long the test takes. Needs TWO_LOST. */
export async function twoErrors(page: Page): Promise<void> {
  await page.getByTestId('nav-quarantine').click()
  const errors = page.getByTestId('toast').filter({ hasText: 'Błąd' })
  for (const [i, name] of ['instalator starego', 'wersja poprzednia'].entries()) {
    await page.getByTestId('bin-table').getByTestId('table-row').filter({ hasText: name }).click()
    await page.getByTestId('row-restore').click()
    await expect(errors).toHaveCount(i + 1)
  }
}

const soft = expect.configure({ soft: true })
/** What of open windows a message lies on, and windows or messages that stick out of the page. */
const covered = (page: Page): Promise<string[]> =>
  page.evaluate(() => {
    // Of a message only what its list, which may scroll, lets be seen.
    const rect = (e: Element): DOMRect => {
      const r = e.getBoundingClientRect()
      if (!e.matches('[data-testid="toast"]')) return r
      const list = e.parentElement!.getBoundingClientRect()
      const top = Math.max(r.top, list.top)
      return new DOMRect(r.left, top, r.width, Math.max(0, Math.min(r.bottom, list.bottom) - top))
    }
    const meet = (a: DOMRect, b: DOMRect): boolean => a.left < b.right && b.left < a.right && a.top < b.bottom && b.top < a.bottom
    const all = [...document.querySelectorAll('[data-testid="toast"]')]
    const windows = [...document.querySelectorAll('[role="dialog"]')]
    const parts = windows.flatMap((w) => [w, ...w.querySelectorAll('button, h2')])
    const out = [...all, ...windows].filter((e) => rect(e).top < 0 || rect(e).bottom > innerHeight || rect(e).left < 0 || rect(e).right > innerWidth)
    return [...parts.filter((p) => all.some((t) => meet(rect(t), rect(p)))).map((p) => `zasłonięte: ${p.matches('button, h2') ? p.textContent : 'okno'}`), ...out.map((e) => `poza stroną: ${e.textContent!.slice(0, 60)}`)]
  })

export async function toastsBesideWindow(app: ElectronApplication, page: Page, name: string): Promise<void> {
  await expect(page.getByTestId('toast').first()).toBeVisible()
  await expect(page.getByRole('dialog').first()).toBeVisible()
  for (const { name: size, width, height, zoom } of SIZES) {
    await app.evaluate(({ BrowserWindow }, o) => {
      const w = BrowserWindow.getAllWindows()[0]!
      w.setContentSize(o.width, o.height)
      w.webContents.setZoomFactor(o.zoom)
    }, { width, height, zoom })
    await expect.poll(() => page.evaluate(() => innerWidth)).toBe(Math.round(width / zoom))
    await soft.poll(() => covered(page), { message: size, timeout: 3000 }).toEqual([])
    if (!process.env.RS_SHOTS) continue
    await page.waitForTimeout(300)
    const png = await app.evaluate(async ({ BrowserWindow }) => (await BrowserWindow.getAllWindows()[0]!.webContents.capturePage()).toPNG().toString('base64'))
    writeFileSync(`${process.env.RS_SHOTS}/${name}-${size}.png`, Buffer.from(png, 'base64'))
  }
}
