# Instructions

- Following Playwright test failed.
- Explain why, be concise, respect Playwright best practices.
- Provide a snippet of code with the fix, if possible.

# Test info

- Name: wielkosc.spec.ts >> Ustawienia mają tę samą wielkość co klawisze, a po ponownym otwarciu okno od razu jest w niej
- Location: tests/e2e/wielkosc.spec.ts:161:1

# Error details

```
Error: expect(received).toBe(expected) // Object.is equality

Expected: 1.5
Received: 1.75

Call Log:
- Timeout 10000ms exceeded while waiting on the predicate
```

# Test source

```ts
  81  |     await page.waitForTimeout(350)
  82  |     await look(name)
  83  |   }
  84  |   const pages = await page.getByTestId('side-menu').getByRole('button').evaluateAll((all) => all.map((b) => b.getAttribute('data-testid')!).filter((id) => id?.startsWith('nav-')))
  85  |   expect(pages.length).toBeGreaterThanOrEqual(8)
  86  |   for (const id of pages) {
  87  |     await page.getByTestId(id).click()
  88  |     const tabs = page.getByTestId({ 'nav-slow': 'slow-tabs', 'nav-quarantine': 'bin-tabs', 'nav-disk': 'views' }[id] ?? 'nie ma takich')
  89  |     const count = (await tabs.count()) ? await tabs.getByRole('radio').count() : 0
  90  |     if (!count) {
  91  |       if (id === 'nav-programs') await page.getByTestId('table-row').first().click()
  92  |       await quiet(id.slice(4))
  93  |     }
  94  |     for (let i = 0; i < count; i++) {
  95  |       await tabs.getByRole('radio').nth(i).click()
  96  |       const row = page.locator('[data-testid="table-row"]').first()
  97  |       if (await row.isVisible().catch(() => false)) await row.click()
  98  |       await quiet(`${id.slice(4)}-${i + 1}`)
  99  |     }
  100 |   }
  101 | }
  102 | 
  103 | for (const [name, size] of [['najmniejsze', SMALLEST], ['zwykłe', USUAL]] as const)
  104 |   test(`okno ${name}: na każdym ekranie wszystko da się nacisnąć przy każdej wielkości`, async () => {
  105 |     test.setTimeout(300_000)
  106 |     const { app, page } = await launch({ env: computer() })
  107 |     await resize(app, size)
  108 |     await scanned(page)
  109 |     for (const [percent, presses] of [[80, '--'], [125, '0=='], [150, '='], [200, '==']] as const) {
  110 |       for (const key of presses) await press(app, key)
  111 |       await expect.poll(() => factor(app)).toBe(percent / 100)
  112 |       await everywhere(page, async (where) => {
  113 |         await shot(app, `${name === 'zwykłe' ? 'z' : 'n'}-${percent}-${where}`)
  114 |         expect.soft(await outOfReach(page), `${percent}% ${where}`).toEqual([])
  115 |       })
  116 |     }
  117 |     await app.close()
  118 |   })
  119 | 
  120 | const ratio = (page: Page): Promise<number> => page.evaluate(() => Math.round(devicePixelRatio * 1000) / 1000)
  121 | 
  122 | test('klawisze zmieniają wielkość z każdego pola, AltGr pisze, a kółko z Ctrl nic nie robi', async () => {
  123 |   const { app, page } = await launch({ env: { RS_FAKE_PROGRAMS: '1' } })
  124 |   await page.getByTestId('nav-programs').click()
  125 |   const field = page.getByTestId('programs-search')
  126 |   await field.fill('gra')
  127 |   await field.focus()
  128 |   await press(app, '=')
  129 |   await expect.poll(() => ratio(page)).toBe(1.1)
  130 |   await expect(page.getByTestId('toast')).toHaveText(/Wielkość interfejsu: 110%\./)
  131 |   await press(app, 'Plus', ['control', 'shift'])
  132 |   await expect.poll(() => ratio(page)).toBe(1.25)
  133 |   // One message for a few presses, and the field has what was typed in it and nothing more.
  134 |   await expect(page.getByTestId('toast')).toHaveCount(1)
  135 |   await expect(page.getByTestId('toast')).toContainText('125%')
  136 |   await expect(field).toHaveValue('gra')
  137 |   await expect(field).toBeFocused()
  138 | 
  139 |   // AltGr is Ctrl+Alt: the size stays as it is.
  140 |   for (const key of ['=', '-', '0']) await press(app, key, ['control', 'alt'])
  141 |   await field.hover()
  142 |   await app.evaluate(({ BrowserWindow }) => {
  143 |     const c = BrowserWindow.getAllWindows()[0]!.webContents
  144 |     for (const deltaY of [120, 120, -120]) c.sendInputEvent({ type: 'mouseWheel', x: 300, y: 200, deltaX: 0, deltaY, canScroll: true, modifiers: ['control'] })
  145 |   })
  146 |   await page.waitForTimeout(400)
  147 |   expect(await ratio(page)).toBe(1.25)
  148 | 
  149 |   await press(app, '-')
  150 |   await expect.poll(() => ratio(page)).toBe(1.1)
  151 |   await press(app, '0')
  152 |   await expect.poll(() => ratio(page)).toBe(1)
  153 |   // The ends of the scale hold.
  154 |   for (let i = 0; i < 9; i++) await press(app, '-')
  155 |   await expect.poll(() => ratio(page)).toBe(0.8)
  156 |   await page.waitForTimeout(300)
  157 |   expect(await ratio(page)).toBe(0.8)
  158 |   await app.close()
  159 | })
  160 | 
  161 | test('Ustawienia mają tę samą wielkość co klawisze, a po ponownym otwarciu okno od razu jest w niej', async () => {
  162 |   const { app, page, userData } = await launch()
  163 |   await page.getByTestId('nav-settings').click()
  164 |   const value = page.getByTestId('zoom-value')
  165 |   await expect(value).toHaveText('100%')
  166 |   await press(app, '=')
  167 |   await expect(value).toHaveText('110%')
  168 |   // The number is in sight here, so no message says it once more.
  169 |   await expect(page.getByTestId('toast')).toHaveCount(0)
  170 |   await page.getByTestId('zoom-in').click()
  171 |   await expect(value).toHaveText('125%')
  172 |   await page.getByTestId('zoom-in').click()
  173 |   await page.getByTestId('zoom-out').click()
  174 |   await page.getByTestId('zoom-in').click()
  175 |   await expect(value).toHaveText('150%')
  176 |   await expect.poll(() => ratio(page)).toBe(1.5)
  177 |   await page.getByTestId('settings-zoom').scrollIntoViewIfNeeded()
  178 |   await shot(app, 'ustawienia-150')
  179 |   // The page loaded anew keeps it.
  180 |   await page.reload()
> 181 |   await expect.poll(() => ratio(page)).toBe(1.5)
      |                                        ^ Error: expect(received).toBe(expected) // Object.is equality
  182 |   await closeWindow(app)
  183 | 
  184 |   const again = await launch({ userData })
  185 |   // Asked at once and without waiting for a change: the page is loaded in this size.
  186 |   expect(await ratio(again.page)).toBe(1.5)
  187 |   await again.page.getByTestId('nav-settings').click()
  188 |   await again.page.getByTestId('zoom-reset').click()
  189 |   await expect(again.page.getByTestId('zoom-value')).toHaveText('100%')
  190 |   await expect.poll(() => ratio(again.page)).toBe(1)
  191 |   await again.app.close()
  192 | })
  193 | 
  194 | test('mapa jest ostra i przyjmuje kliknięcie w dobrym miejscu przy każdej wielkości', async () => {
  195 |   test.setTimeout(120_000)
  196 |   const { app, page } = await launch({ env: computer() })
  197 |   await resize(app, USUAL)
  198 |   await scanned(page)
  199 |   await page.getByTestId('views').getByRole('radio', { name: 'Mapa' }).click()
  200 |   const canvas = page.getByTestId('map-canvas')
  201 |   await expect(canvas).not.toHaveAttribute('data-tiles', '0')
  202 |   // 80% to 200%, with the map open all the time.
  203 |   await press(app, '-')
  204 |   await press(app, '-')
  205 |   for (const percent of [80, 90, 100, 110, 125, 150, 175, 200]) {
  206 |     if (percent > 80) await press(app, '=')
  207 |     await expect.poll(() => ratio(page), { message: `${percent}%` }).toBe(percent / 100)
  208 |     const sharp = (): Promise<number> => canvas.evaluate((c: HTMLCanvasElement) => Math.max(Math.abs(c.width - c.clientWidth * devicePixelRatio), Math.abs(c.height - c.clientHeight * devicePixelRatio)))
  209 |     await expect.poll(sharp, { message: `ostrość przy ${percent}%` }).toBeLessThanOrEqual(1.5)
  210 |     await page.waitForTimeout(250)
  211 |     await canvas.evaluate((c) => c.scrollIntoView({ block: 'end' }))
  212 |     const target = await page.evaluate(async () => {
  213 |       const c = document.querySelector<HTMLCanvasElement>('[data-testid="map-canvas"]')!
  214 |       const id = Number(document.querySelector<HTMLSelectElement>('[data-testid="scan-history"]')!.value) || document.querySelector<HTMLSelectElement>('[data-testid="scan-history"]')!.value
  215 |       const r = c.getBoundingClientRect()
  216 |       const rs = (globalThis as unknown as { rs: { scan: { map(id: unknown, node: number, w: number, h: number): Promise<{ id: number; dir: boolean; path: string; x: number; y: number; w: number; h: number }[]> } } }).rs
  217 |       const tiles = (await rs.scan.map(id, 0, c.clientWidth, c.clientHeight)).filter((t) => t.id > 0 && !t.dir && t.w > 24 && t.h > 14)
  218 |         // A message can lie over a corner of the map.
  219 |         .filter((t) => document.elementFromPoint(r.left + t.x + t.w / 2, r.top + t.y + t.h / 2) === c)
  220 |       const t = tiles.sort((a, b) => b.x + b.y - (a.x + a.y))[0]!
  221 |       return { path: t.path, x: r.left + t.x + t.w / 2, y: r.top + t.y + t.h / 2 }
  222 |     })
  223 |     // Where the mouse is on the window itself, not where the page thinks it is.
  224 |     await app.evaluate(({ BrowserWindow }, p) => {
  225 |       const c = BrowserWindow.getAllWindows()[0]!.webContents
  226 |       c.sendInputEvent({ type: 'mouseMove', x: p.x, y: p.y })
  227 |       for (const type of ['mouseDown', 'mouseUp'] as const) c.sendInputEvent({ type, x: p.x, y: p.y, button: 'left', clickCount: 1 })
  228 |     }, { x: Math.round((target.x * percent) / 100), y: Math.round((target.y * percent) / 100) })
  229 |     await expect(page.getByTestId('detail-path'), `${percent}%`).toContainText(target.path.split('\\').at(-1)!)
  230 |     if (percent === 125 || percent === 200) await shot(app, `mapa-${percent}`)
  231 |   }
  232 |   await app.close()
  233 | })
  234 | 
  235 | test('okna z pytaniami mieszczą się przy 200% w najmniejszym oknie, z przyciskami na widoku', async () => {
  236 |   test.setTimeout(240_000)
  237 |   const { app, page } = await launch({ env: computer() })
  238 |   await resize(app, SMALLEST)
  239 |   await scanned(page)
  240 |   for (let i = 0; i < 5; i++) await press(app, '=')
  241 |   await expect.poll(() => factor(app)).toBe(2)
  242 |   const seen: string[] = []
  243 |   await everywhere(page, async (where) => {
  244 |     if (where === 'programs') for (const box of (await page.getByTestId('program-tick').all()).slice(0, 5)) if (await box.isEnabled()) await box.click()
  245 |     if (where === 'clean') await page.locator('main input[type=checkbox]:enabled').nth(1).check()
  246 |     // By the custom of this program a button with „…” asks first. The one that saves a list opens a window of Windows.
  247 |     const names = await page.locator('main button:enabled').evaluateAll((all) => all.map((b) => b.textContent!.trim()).filter((t) => (t.endsWith('…') && t.length > 1 && !t.startsWith('Zapisz')) || t === 'Skąd te liczby'))
  248 |     for (const name of new Set(names)) {
  249 |       await page.locator('main').getByRole('button', { name, exact: true }).first().click()
  250 |       const dialog = page.getByRole('dialog')
  251 |       if (!(await dialog.first().waitFor({ timeout: 1500 }).then(() => true, () => false))) continue
  252 |       await page.waitForTimeout(200)
  253 |       const title = await dialog.first().getByRole('heading').first().innerText()
  254 |       if (!seen.includes(title)) {
  255 |         seen.push(title)
  256 |         await shot(app, `okno-${seen.length}`)
  257 |         const low = await dialog.first().evaluate((d) => {
  258 |           const r = d.getBoundingClientRect()
  259 |           return r.top < 0 || r.bottom > innerHeight ? `${Math.round(r.top)}–${Math.round(r.bottom)} z ${innerHeight}` : ''
  260 |         })
  261 |         expect.soft(low, `${where}: ${title}`).toBe('')
  262 |         expect.soft(await outOfReach(page), `${where}: ${title}`).toEqual([])
  263 |       }
  264 |       await page.keyboard.press('Escape')
  265 |       await expect(dialog).toHaveCount(0)
  266 |     }
  267 |   })
  268 |   for (const one of ['Skąd te liczby', 'Usunąć ten skan', 'Usunąć „', 'Odinstalować „', 'Odinstalować po kolei', 'Opróżnić']) expect(seen.join(' | ')).toContain(one)
  269 |   if (process.env.RS_SHOTS) console.log(seen.join(' | '))
  270 |   await app.close()
  271 | })
  272 | 
  273 | test('przy 200% „Na żywo” z danymi się mieści, wykres nagrania pokazuje miejsce pod myszą, a wiersz ustawień jest czytelny', async () => {
  274 |   test.setTimeout(120_000)
  275 |   const { app, page } = await launch({ env: computer() })
  276 |   await resize(app, SMALLEST)
  277 |   for (let i = 0; i < 5; i++) await press(app, '=')
  278 |   await expect.poll(() => factor(app)).toBe(2)
  279 |   await page.getByTestId('nav-slow').click()
  280 |   const tab = (name: string): Promise<void> => page.getByRole('radio', { name, exact: true }).click()
  281 |   await tab('Na żywo')
```