# Instructions

- Following Playwright test failed.
- Explain why, be concise, respect Playwright best practices.
- Provide a snippet of code with the fix, if possible.

# Test info

- Name: skan.spec.ts >> folder z tysiącami pozycji dociąga kolejne strony; pliki z wieloma nazwami, kopiowanie i otwieranie
- Location: tests/e2e/skan.spec.ts:160:1

# Error details

```
Error: expect(received).toBeGreaterThan(expected)

Expected: > 30000
Received:   403

Call Log:
- Timeout 10000ms exceeded while waiting on the predicate
```

# Test source

```ts
  74  |   const film = await sizeIn(folders, 'Wakacje nad morzem.mp4')
  75  |   expect(film).toBe(formatSize(14.2 * 1024 ** 3))
  76  | 
  77  |   // The keyboard: ← closes and goes up, → opens, Enter opens and closes a folder.
  78  |   await row(folders, 'Videos').click()
  79  |   await page.keyboard.press('ArrowLeft')
  80  |   await expect(row(folders, 'Wakacje nad morzem.mp4')).toHaveCount(0)
  81  |   await page.keyboard.press('ArrowRight')
  82  |   await expect(row(folders, 'Wakacje nad morzem.mp4')).toBeVisible()
  83  |   await page.keyboard.press('ArrowRight')
  84  |   await expect(page.getByTestId('detail-path')).toHaveText('C:\\Users\\Test\\Videos\\Nagrania')
  85  |   await page.keyboard.press('ArrowLeft')
  86  |   await expect(page.getByTestId('detail-path')).toHaveText('C:\\Users\\Test\\Videos')
  87  |   await page.keyboard.press('Enter')
  88  |   await expect(row(folders, 'Wakacje nad morzem.mp4')).toHaveCount(0)
  89  | 
  90  |   // The largest files.
  91  |   await view(page, 'Największe pliki')
  92  |   const largest = page.getByTestId('largest-table')
  93  |   expect(await sizeIn(largest, 'Wakacje nad morzem.mp4')).toBe(film)
  94  |   await expect(row(largest, 'Wakacje nad morzem.mp4')).toContainText('C:\\Users\\Test\\Videos')
  95  |   // Windows does not write down openings on this made-up computer: no column for them.
  96  |   await expect(largest.getByRole('columnheader', { name: 'Otwarty' })).toHaveCount(0)
  97  | 
  98  |   // Kinds: the whole folder of films is one of the largest places, and the rows add up to the files of the disk.
  99  |   await view(page, 'Rodzaje')
  100 |   const kinds = page.getByTestId('kinds-table')
  101 |   await row(kinds, 'Filmy i nagrania').click()
  102 |   await page.keyboard.press('ArrowRight')
  103 |   expect(await sizeIn(kinds, 'C:\\Users\\Test\\Videos')).toBe(videos)
  104 |   await expect(page.getByTestId('kinds-total')).toHaveText(`Razem pliki na dysku: ${await page.getByTestId('sum-files').innerText()}`)
  105 | 
  106 |   // A type of file inside the kind leads to all its files, with the same number.
  107 |   const movs = await sizeIn(kinds, 'Pliki .mov')
  108 |   await row(kinds, 'Pliki .mov').dblclick()
  109 |   await expect(page.getByTestId('search-text')).toHaveValue('*.mov')
  110 |   await expect(page.getByTestId('search-sum')).toContainText(`razem na dysku ${movs}`)
  111 |   await view(page, 'Rodzaje')
  112 | 
  113 |   // The map: the chosen place is shown on it, and Enter goes into it.
  114 |   await row(kinds, 'C:\\Users\\Test\\Videos').click({ button: 'right' })
  115 |   await page.getByTestId('menu-map').click()
  116 |   await expect(page.getByTestId('map-canvas')).not.toHaveAttribute('data-tiles', '0')
  117 |   await expect(page.getByTestId('map-trail').getByRole('button', { name: 'Test', exact: true })).toHaveAttribute('aria-current', 'location')
  118 |   await expect(page.getByTestId('detail-path')).toHaveText('C:\\Users\\Test\\Videos')
  119 |   await expect(page.getByTestId('detail-facts')).toContainText(`na dysku ${videos}`)
  120 |   await expect(page.getByTestId('detail-facts')).not.toContainText('rozmiar')
  121 |   await expect(page.getByTestId('map-legend')).toContainText('Filmy, nagrania, muzyka')
  122 |   await page.getByTestId('map').focus()
  123 |   await page.keyboard.press('Enter')
  124 |   await expect(page.getByTestId('map-trail').getByRole('button', { name: 'Videos', exact: true })).toHaveAttribute('aria-current', 'location')
  125 |   await expect(page.getByTestId('map-trail')).toContainText(videos)
  126 |   // The arrows choose a tile, Backspace goes back up.
  127 |   await expect(page.getByTestId('map-canvas')).not.toHaveAttribute('data-tiles', '0')
  128 |   await page.keyboard.press('ArrowRight')
  129 |   await expect(page.getByTestId('detail-path')).toContainText('C:\\Users\\Test\\Videos\\')
  130 |   await page.keyboard.press('Backspace')
  131 |   await expect(page.getByTestId('detail-path')).toHaveText('C:\\Users\\Test\\Videos')
  132 | 
  133 |   // The pointer: a tip with the path, a click chooses, a double click goes deeper.
  134 |   const canvas = page.getByTestId('map-canvas')
  135 |   await expect(canvas).not.toHaveAttribute('data-tiles', '0')
  136 |   await canvas.hover({ position: { x: 30, y: 60 } })
  137 |   await expect(page.getByTestId('map-tip')).toContainText('C:\\Users\\Test\\')
  138 |   await canvas.dblclick({ position: { x: 30, y: 60 } })
  139 |   await expect(page.getByTestId('map-up')).toBeEnabled()
  140 |   await expect(page.getByTestId('map-trail').getByRole('button', { name: 'Nagrania', exact: true })).toHaveAttribute('aria-current', 'location')
  141 | 
  142 |   // The view and the place stay over a change of page.
  143 |   const where = await page.getByTestId('map-trail').innerText()
  144 |   await page.getByTestId('nav-settings').click()
  145 |   await page.getByTestId('nav-disk').click()
  146 |   await expect(page.getByTestId('map-trail')).toHaveText(where.replace(/\n+/g, ''), { useInnerText: false })
  147 | 
  148 |   // Back to the folders: the chosen place is opened there and brought into view.
  149 |   await view(page, 'Największe pliki')
  150 |   await row(largest, 'Wakacje nad morzem.mp4').click({ button: 'right' })
  151 |   await page.getByTestId('menu-folders').click()
  152 |   await expect(row(folders, 'Wakacje nad morzem.mp4')).toHaveAttribute('aria-selected', 'true')
  153 |   await expect(row(folders, 'Wakacje nad morzem.mp4')).toBeInViewport()
  154 |   expect(await sizeIn(folders, 'Wakacje nad morzem.mp4')).toBe(film)
  155 | 
  156 |   expect(errors).toEqual([])
  157 |   await app.close()
  158 | })
  159 | 
  160 | test('folder z tysiącami pozycji dociąga kolejne strony; pliki z wieloma nazwami, kopiowanie i otwieranie', async () => {
  161 |   const d = disk()
  162 |   const { app, page, errors } = await launch({ env: d.env })
  163 |   await scan(page)
  164 |   const folders = page.getByTestId('folders-table')
  165 |   await open(folders, 'Users', 'Test', 'Pictures', 'Aparat 2025')
  166 |   await expect(row(folders, 'Aparat 2025')).toContainText('1 900')
  167 |   await folders.evaluate((el) => (el.scrollTop = 32 * 1000))
  168 |   await expect(folders.getByTestId('row-name').filter({ hasText: /^IMG_\d+\.jpg$/ }).first()).toBeVisible()
  169 |   await expect(folders.getByText('Wczytuję…')).toHaveCount(0)
  170 | 
  171 |   await view(page, 'Rodzaje')
  172 |   await view(page, 'Foldery')
  173 |   // The list comes back where it was.
> 174 |   await expect.poll(() => folders.evaluate((el) => el.scrollTop)).toBeGreaterThan(30_000)
      |                                                                   ^ Error: expect(received).toBeGreaterThan(expected)
  175 | 
  176 |   await folders.evaluate((el) => (el.scrollTop = 0))
  177 |   await open(folders, 'Aparat 2025', 'Users', 'Windows', 'System32')
  178 |   const main = folders.getByTestId('table-row').filter({ hasText: 'ta sama treść pod 1 inną nazwą' }).first()
  179 |   await main.click()
  180 |   const path = await page.getByTestId('detail-path').innerText()
  181 |   expect(path).toMatch(/^C:\\Windows\\System32\\skladnik\d+\.dll$/)
  182 |   await page.getByTestId('detail-more').click()
  183 |   await page.getByTestId('menu-names').click()
  184 |   const names = page.getByTestId('names-row')
  185 |   await expect(names).toHaveCount(2)
  186 |   await expect(names.nth(1)).toContainText('C:\\Windows\\WinSxS\\')
  187 |   await page.keyboard.press('Escape')
  188 | 
  189 |   // The menu of the keyboard, and the path on the clipboard.
  190 |   await folders.focus()
  191 |   await page.keyboard.press('Shift+F10')
  192 |   await page.getByTestId('menu-copy').click()
  193 |   await expect(toasts(page).filter({ hasText: 'Skopiowano ścieżkę.' })).toBeVisible()
  194 |   expect(await app.evaluate(({ clipboard }) => clipboard.readText())).toBe(path)
  195 | 
  196 |   // The place of the made-up disk is not on this computer: said plainly, nothing is opened or run.
  197 |   await page.getByTestId('detail-reveal').click()
  198 |   await expect(toasts(page).filter({ hasText: 'Tego miejsca już nie ma na dysku' })).toBeVisible()
  199 | 
  200 |   expect(errors).toEqual([])
  201 |   await app.close()
  202 | })
  203 | 
  204 | test('skan niepełny mówi dlaczego i pokazuje pominięte miejsca', async () => {
  205 |   const d = disk({ incomplete: true, lastAccess: true })
  206 |   const { app, page, errors } = await launch({ env: d.env })
  207 |   await scan(page)
  208 |   await expect(page.getByTestId('scan-state')).toHaveText('! Skan niepełny')
  209 |   await expect(page.getByTestId('scan-reasons')).toContainText('1 folder bez prawa odczytu.')
  210 |   await page.getByTestId('skipped-open').click()
  211 |   await expect(page.getByTestId('skipped-dialog')).toContainText('C:\\Program Files\\WindowsApps')
  212 |   await expect(page.getByTestId('skipped-dialog')).toContainText('brak prawa odczytu')
  213 |   await page.keyboard.press('Escape')
  214 | 
  215 |   // A folder that could not be read takes „nie wiadomo”, not 0 B.
  216 |   const folders = page.getByTestId('folders-table')
  217 |   await open(folders, 'Program Files')
  218 |   await expect(row(folders, 'WindowsApps')).toContainText('nieodczytany')
  219 |   expect(await sizeIn(folders, 'WindowsApps')).toBe('nie wiadomo')
  220 |   // This computer writes openings down: the list of files has their column.
  221 |   await view(page, 'Największe pliki')
  222 |   await expect(page.getByTestId('largest-table').getByRole('columnheader', { name: 'Otwarty' })).toBeVisible()
  223 |   expect(errors).toEqual([])
  224 |   await app.close()
  225 | })
  226 | 
  227 | test('postęp przeżywa zmianę strony i ponowne wczytanie okna; „Przerwij” niczego nie zapisuje', async () => {
  228 |   const d = disk()
  229 |   const { app, page, errors } = await launch({ env: { ...d.env, RS_FAKE_SCAN_MS: '24000' } })
  230 |   await page.getByTestId('nav-disk').click()
  231 |   await page.getByTestId('disk-C').getByTestId('scan-start').click()
  232 |   await expect(page.getByTestId('scan-phase')).toHaveText('Czytam spis plików', { timeout: 15_000 })
  233 |   await expect(page.getByTestId('disk-C').getByTestId('scan-start')).toBeDisabled()
  234 |   await page.getByTestId('nav-todo').click()
  235 |   await page.getByTestId('nav-disk').click()
  236 |   await expect(page.getByTestId('scan-phase')).toHaveText('Czytam spis plików')
  237 |   await page.reload()
  238 |   await page.getByTestId('nav-disk').click()
  239 |   await expect(page.getByTestId('scan-progress')).toContainText('Skan dysku C:')
  240 | 
  241 |   await page.getByTestId('scan-cancel').click()
  242 |   await expect(page.getByTestId('scan-progress')).toHaveCount(0)
  243 |   await expect(page.getByTestId('disk-C')).toContainText('Jeszcze nie skanowany')
  244 |   await expect(page.getByTestId('summary')).toHaveCount(0)
  245 |   await expect(page.getByTestId('disk-C').getByTestId('scan-start')).toBeEnabled()
  246 |   expect(errors).toEqual([])
  247 |   await app.close()
  248 | })
  249 | 
  250 | test('kilka dysków naraz: wybór, postęp i „Przerwij” każdego z osobna, a każdy ma swój wynik', async () => {
  251 |   const d = disk()
  252 |   const [data] = otherVolumes()
  253 |   const second = join(mkdtempSync(join(tmpdir(), 'rs-e2e-scan-')), 'dane.rss')
  254 |   writeFileSync(second, buildScan({ tree: { Filmy: { 'film.mkv': 604 * 1024 ** 3 } }, header: { volume: { letter: 'D', path: 'D:\\', label: 'Dane', serial: 'TEST-D', system: false, totalBytes: data!.totalBytes }, windows: { usedBefore: 604 * 1024 ** 3, usedAfter: 604 * 1024 ** 3, freeAfter: 327 * 1024 ** 3 } } }))
  255 |   const { app, page, errors } = await launch({ env: { ...d.env, RS_FAKE_SCAN_D: second, RS_FAKE_SCAN_MS: '4000' } })
  256 |   await page.getByTestId('nav-disk').click()
  257 |   await page.getByTestId('scan-several').click()
  258 |   const dialog = page.getByTestId('scan-several-dialog')
  259 |   // The internal ones are ticked; a network disk takes long and waits for a tick of its own.
  260 |   await expect(dialog.getByTestId('scan-several-C')).toBeChecked()
  261 |   await expect(dialog.getByTestId('scan-several-D')).toBeChecked()
  262 |   await expect(dialog.getByTestId('scan-several-N')).not.toBeChecked()
  263 |   await dialog.getByTestId('scan-several-N').check()
  264 |   await page.getByTestId('scan-several-start').click()
  265 |   const of = (letter: string) => page.getByTestId(`scan-progress-${letter}:\\`)
  266 |   await expect(of('C').getByTestId('scan-phase')).toHaveText('Czytam spis plików')
  267 |   await expect(of('D').getByTestId('scan-phase')).toHaveText('Czytam spis plików')
  268 |   await expect(of('N').getByTestId('scan-phase')).toHaveText('Czeka na inny dysk')
  269 |   await expect(page.getByTestId('disk-D').getByTestId('scan-start')).toBeDisabled()
  270 |   if (process.env.RS_SHOTS) await page.screenshot({ path: join(process.env.RS_SHOTS, 'dysk-kilka.png') })
  271 |   await of('N').getByTestId('scan-cancel').click()
  272 |   await expect(of('N')).toHaveCount(0)
  273 |   await expect(of('C')).toBeVisible()
  274 |   await expect(page.getByTestId('scan-progress')).toHaveCount(0, { timeout: 30_000 })
```