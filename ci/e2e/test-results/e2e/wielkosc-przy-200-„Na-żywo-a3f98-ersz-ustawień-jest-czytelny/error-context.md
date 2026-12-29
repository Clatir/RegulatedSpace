# Instructions

- Following Playwright test failed.
- Explain why, be concise, respect Playwright best practices.
- Provide a snippet of code with the fix, if possible.

# Test info

- Name: wielkosc.spec.ts >> przy 200% „Na żywo” z danymi się mieści, wykres nagrania pokazuje miejsce pod myszą, a wiersz ustawień jest czytelny
- Location: tests/e2e/wielkosc.spec.ts:273:1

# Error details

```
Error: napisy wykresu na sobie

expect(received).toBe(expected) // Object.is equality

Expected: 0
Received: 1
```

# Page snapshot

```yaml
- generic [ref=e3]:
  - navigation "Menu programu" [ref=e4]:
    - button "Do zrobienia" [ref=e5]
    - button "Dysk" [ref=e10]
    - button "Co zamula" [ref=e17]
    - button "Programy" [ref=e22]
    - button "Czyszczenie" [ref=e27]
    - button "Stare pliki" [ref=e32]
    - button "Kwarantanna" [ref=e37]
    - button "Ustawienia" [active] [ref=e42]
  - main [ref=e49]:
    - generic [ref=e50]:
      - heading "Ustawienia" [level=1] [ref=e52]
      - generic [ref=e54]:
        - generic [ref=e55]:
          - heading "Aktualizacje" [level=2] [ref=e56]
          - generic [ref=e57]:
            - generic [ref=e58]:
              - generic [ref=e59]:
                - generic [ref=e60]: Aktualizacje przez internet
                - generic [ref=e61]: To jedyne połączenie z siecią, z którego korzysta program. Po wyłączeniu niczego nie sprawdza i niczego nie pobiera.
              - generic [ref=e62]:
                - generic [ref=e63]: włączone
                - switch "Aktualizacje przez internet" [checked] [ref=e64]
            - status [ref=e67]: Aktualizacje są wyłączone. Program nie łączy się z siecią.
        - generic [ref=e68]:
          - heading "Pomocnik" [level=2] [ref=e69]
          - generic [ref=e70]:
            - paragraph [ref=e71]: Pomocnik to mała usługa Windowsa o nazwie RegulatedSpaceHelper, która ma uprawnienia potrzebne do przeczytania spisu plików dysku, do kwarantanny i do zmian w „Co zamula”. Bez niego skan nie zobaczy wszystkiego, a usuwać ani zmieniać się nie da. Windows zapyta o zgodę przy instalacji, a potem przy usunięciu pomocnika, gdy nowa wersja programu zmieni jego samego, przy trwałym usuwaniu plików i przy zmianie usługi Windowsa albo chronionego programu. Uruchamia się, gdy program go potrzebuje, i kończy się minutę po jego zamknięciu.
            - paragraph [ref=e72]: Skan pokazuje nazwy i rozmiary plików wszystkich kont tego komputera. Ich treści w wyniku nie ma.
            - status [ref=e73]: Pomocnik jest zainstalowany, wersja 2.
            - button "Usuń pomocnika…" [ref=e75]
        - generic [ref=e76]:
          - heading "Wygląd" [level=2] [ref=e77]
          - generic [ref=e79]:
            - generic [ref=e80]:
              - generic [ref=e81]: Wielkość interfejsu
              - generic [ref=e82]: "Zmienia wszystko naraz: tekst, przyciski i listy. Z klawiatury działa na każdym ekranie: Ctrl i plus powiększa, Ctrl i minus zmniejsza, a Ctrl i 0 przywraca 100%."
            - generic [ref=e83]:
              - button "Zmniejsz" [ref=e84]: −
              - generic [ref=e85]: 200%
              - button "Powiększ" [disabled] [ref=e86]: +
              - button "Przywróć" [ref=e87]
        - generic [ref=e88]:
          - heading "Nagrywanie zacięć" [level=2] [ref=e89]
          - generic [ref=e90]:
            - paragraph [ref=e91]: Zachowuje ostatnie 2 minuty nagrania z „Co zamula”, także w trakcie gry. Potrzebne są dwa z klawiszy Ctrl, Alt, Shift i trzeci klawisz, albo Ctrl lub Alt z klawiszem F. Ctrl z Altem i literą piszą polskie znaki, pojedynczy modyfikator z literą zabierają gry, a Alt+F4 zamyka program.
            - generic [ref=e92]:
              - generic [ref=e93]: Ctrl + Shift + F9
              - button "Zmień skrót" [ref=e94]
            - generic [ref=e95]:
              - generic [ref=e96]:
                - generic [ref=e97]: Klatki gier
                - generic [ref=e98]: Nagranie pokaże, ile klatek na sekundę miała gra i kiedy się zacięła. Mierzy je program PresentMon firmy Intel, uruchamiany przez pomocnika tylko na czas nagrywania. Niczego nie dodaje do gry ani nie rysuje na niej, a wyniki zostają na tym komputerze. Zmiana działa od następnego włączenia nagrywania.
              - switch "Klatki gier" [checked] [ref=e100]
        - generic [ref=e102]:
          - heading "Nie ruszać" [level=2] [ref=e103]
          - generic [ref=e104]:
            - paragraph [ref=e105]: Tych miejsc program nigdy nie zaproponuje do usunięcia ani przeniesienia, razem ze wszystkim, co w nich leży. Dodaje się je z wyników skanu.
            - paragraph [ref=e106]: Lista jest pusta.
        - generic [ref=e107]:
          - heading "Program" [level=2] [ref=e108]
          - generic [ref=e109]:
            - generic [ref=e110]:
              - generic [ref=e111]:
                - generic [ref=e112]: Wersja
                - generic [ref=e113]: To uruchomienie bez instalacji (RegulatedSpace Test). Ma osobne ustawienia i nie aktualizuje się samo.
              - generic [ref=e114]:
                - generic [ref=e115]: 1.1.0
                - button "Co nowego" [ref=e116]
            - generic [ref=e117]:
              - generic [ref=e118]:
                - generic [ref=e119]: Logi
                - generic [ref=e120]: Zapis błędów programu. Zostaje na tym komputerze, tak samo jak nazwy plików, ścieżki i wyniki skanów.
              - button "Otwórz folder z logami" [ref=e122]
            - generic [ref=e124]:
              - generic [ref=e125]:
                - generic [ref=e126]: PresentMon
                - generic [ref=e127]: Program firmy Intel, który mierzy klatki gier w nagraniu. Rozprowadzany z RegulatedSpace na licencji MIT.
              - button "Pokaż licencję" [ref=e129]
  - status [ref=e130]:
    - generic [ref=e131]: "Wielkość interfejsu: 200%."
    - button "Zamknij komunikat" [ref=e132]: ×
```

# Test source

```ts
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
  282 |   await page.getByTestId('live-table').getByTestId('table-row').first().click({ timeout: 30_000 })
  283 |   await shot(app, 'dane-na-zywo')
  284 |   expect(await outOfReach(page)).toEqual([])
  285 | 
  286 |   await tab('Nagrywanie')
  287 |   await page.getByTestId('record-toggle').click()
  288 |   await expect(page.getByTestId('record-state')).toContainText('Nagrywa od')
  289 |   await page.getByTestId('record-mark').click()
  290 |   const chart = page.getByTestId('recording-chart')
  291 |   await expect(chart.locator('[data-line]')).not.toHaveCount(0)
  292 |   expect(await outOfReach(page)).toEqual([])
  293 |   // The name of a line and its scale, on one level, do not run into each other.
  294 |   const over = await chart.evaluate((c) => {
  295 |     const all = Array.from(c.querySelectorAll('g')).map((g) => Array.from(g.querySelectorAll('text')).map((t) => t.getBoundingClientRect()))
  296 |     return all.filter(([name, scale]) => name!.right > scale!.left).length
  297 |   })
> 298 |   expect.soft(over, 'napisy wykresu na sobie').toBe(0)
      |                                                ^ Error: napisy wykresu na sobie
  299 |   // A window that records asks before it closes.
  300 |   await page.getByTestId('record-toggle').click()
  301 |   await chart.evaluate((c) => c.scrollIntoView({ block: 'start' }))
  302 |   const r = await chart.evaluate((c) => {
  303 |     const b = c.getBoundingClientRect()
  304 |     return { left: b.left, width: b.width, right: b.right, y: Math.max(b.top, 60) + 20 }
  305 |   })
  306 |   expect(r.right).toBeLessThanOrEqual(472)
  307 |   await app.evaluate(({ BrowserWindow }, p) => BrowserWindow.getAllWindows()[0]!.webContents.sendInputEvent({ type: 'mouseMove', ...p }), { x: Math.round((r.left + r.width * 0.3) * 2), y: Math.round(r.y * 2) })
  308 |   await expect(page.getByTestId('recording-tip')).toBeVisible()
  309 |   const line = Number(await chart.locator('svg > line').last().getAttribute('x1'))
  310 |   expect(Math.abs(line - r.width * 0.3)).toBeLessThan(12)
  311 |   await shot(app, 'dane-nagranie')
  312 | 
  313 |   await page.getByTestId('nav-settings').click()
  314 |   const row = page.getByTestId('settings-zoom')
  315 |   await row.evaluate((e) => e.scrollIntoView({ block: 'center' }))
  316 |   await shot(app, 'dane-ustawienia')
  317 |   // The name in one line: not squeezed to a word a line by the buttons beside it.
  318 |   expect((await row.getByText('Wielkość interfejsu', { exact: true }).evaluate((e) => e.getClientRects()[0]!.height))).toBeLessThan(24)
  319 |   await app.close()
  320 | })
  321 | 
  322 | test('kolejka przy otwartej bibliotece i jej wynik mieszczą się przy 200% w najmniejszym oknie', async () => {
  323 |   const { app, page } = await launch({ env: { ...computer(), RS_FAKE_UNINSTALL: 'stays' } })
  324 |   await resize(app, SMALLEST)
  325 |   await page.getByTestId('nav-programs').click()
  326 |   for (const name of ['Gwiezdny Szlak', 'Pakiet Biurowy']) await page.getByTestId('table-row').filter({ hasText: name }).getByTestId('program-tick').click()
  327 |   for (let i = 0; i < 5; i++) await press(app, '=')
  328 |   await expect.poll(() => factor(app)).toBe(2)
  329 |   await page.getByTestId('programs-queue').click()
  330 |   await page.getByTestId('queue-confirm').click()
  331 |   // On view without scrolling, wherever the list was left.
  332 |   await expect(page.getByTestId('queue-next')).toBeInViewport({ ratio: 1 })
  333 |   await shot(app, 'kolejka-200-biblioteka')
  334 |   // The look below scrolls to each button, and a list that was left lower hides its rows under its header.
  335 |   await page.getByTestId('programs-table').evaluate((t) => (t.scrollTop = 0))
  336 |   expect.soft(await outOfReach(page)).toEqual([])
  337 |   await page.getByTestId('queue-next').click()
  338 |   await expect(page.getByTestId('finished-dialog')).toBeVisible()
  339 |   await page.waitForTimeout(200)
  340 |   await shot(app, 'kolejka-200-wynik')
  341 |   expect.soft(await outOfReach(page)).toEqual([])
  342 |   await page.keyboard.press('Escape')
  343 |   await expect(page.getByTestId('queue-last')).toBeVisible()
  344 |   await shot(app, 'kolejka-200-ostatni')
  345 |   await page.getByTestId('programs-table').evaluate((t) => (t.scrollTop = 0))
  346 |   expect.soft(await outOfReach(page)).toEqual([])
  347 |   await app.close()
  348 | })
  349 | 
```