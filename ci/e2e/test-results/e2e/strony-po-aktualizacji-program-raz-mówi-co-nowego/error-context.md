# Instructions

- Following Playwright test failed.
- Explain why, be concise, respect Playwright best practices.
- Provide a snippet of code with the fix, if possible.

# Test info

- Name: strony.spec.ts >> po aktualizacji program raz mówi, co nowego
- Location: tests/e2e/strony.spec.ts:96:1

# Error details

```
Error: expect(locator).toContainText(expected) failed

Locator: getByTestId('news')
Expected substring: "Wersja"
Received string:    "Co nowegoDo wersji 0.3.0 nie ma opisu zmian.Zamknij"
Timeout: 10000ms

Call log:
  - Expect "toContainText" getByTestId('news') with timeout 10000ms
  - waiting for getByTestId('news')
    24 × locator resolved to <div tabindex="-1" role="dialog" aria-modal="true" data-testid="news" aria-labelledby="_r_0_" class="flex w-full animate-fade-in flex-col rounded-lg border border-line-strong bg-panel outline-none max-w-[520px]">…</div>
       - unexpected value "Co nowegoDo wersji 0.3.0 nie ma opisu zmian.Zamknij"

```

```yaml
- dialog "Co nowego":
  - heading "Co nowego" [level=2]
  - paragraph: Do wersji 0.3.0 nie ma opisu zmian.
  - button "Zamknij"
```

# Test source

```ts
  13  | const outside = (page: Page): Promise<string[]> =>
  14  |   page.evaluate(() => {
  15  |     const out: string[] = []
  16  |     if (document.documentElement.scrollWidth > innerWidth) out.push(`strona szersza o ${document.documentElement.scrollWidth - innerWidth} px`)
  17  |     for (const el of document.querySelectorAll('main button, main input, main select')) {
  18  |       const r = el.getBoundingClientRect()
  19  |       if (r.width && (r.right > innerWidth + 1 || r.left < 0)) out.push(`${el.getAttribute('data-testid') ?? el.textContent}: ${Math.round(r.left)}–${Math.round(r.right)}`)
  20  |     }
  21  |     return out
  22  |   })
  23  | 
  24  | test('każda strona i zakładka mieści się w najmniejszym oknie', async () => {
  25  |   const { app, page } = await launch()
  26  |   await app.evaluate(({ BrowserWindow }, size) => BrowserWindow.getAllWindows()[0]!.setContentSize(size.width, size.height), MIN)
  27  |   const pages = await page.getByTestId('side-menu').getByRole('button').evaluateAll((all) => all.map((b) => b.getAttribute('data-testid')!).filter((id) => id?.startsWith('nav-')))
  28  |   expect(pages.length).toBeGreaterThanOrEqual(4)
  29  |   for (const id of pages) {
  30  |     await page.getByTestId(id).click()
  31  |     await page.waitForTimeout(300)
  32  |     expect(await outside(page), id).toEqual([])
  33  |   }
  34  |   await page.getByTestId('nav-slow').click()
  35  |   const tabs = page.getByTestId('slow-tabs').getByRole('radio')
  36  |   for (const [i, id] of TABS.entries()) {
  37  |     await tabs.nth(i).click()
  38  |     await expect(page.getByTestId(`tab-${id}`)).toBeVisible()
  39  |     await page.waitForTimeout(300)
  40  |     expect(await outside(page), id).toEqual([])
  41  |   }
  42  |   await app.close()
  43  | })
  44  | 
  45  | test('lista szuka, sortuje i liczy, a ustawienie strony wraca po ponownym uruchomieniu', async () => {
  46  |   const first = await launch({ env: { RS_FAKE_MANY: '1' } })
  47  |   let { page } = first
  48  |   await page.getByTestId('nav-slow').click()
  49  |   await page.getByRole('radio', { name: 'Usługi', exact: true }).click()
  50  |   await page.getByRole('radio', { name: 'Wszystkie', exact: true }).click()
  51  |   const rows = page.getByTestId('services-table').getByTestId('table-row')
  52  |   const count = page.getByTestId('list-count')
  53  |   await expect(count).toHaveText(/^\d+ usług[ai]?$/)
  54  |   await page.getByTestId('list-search').fill('openssh')
  55  |   await expect(rows).toHaveCount(1)
  56  |   await expect(count).toHaveText(/^1 z \d+$/)
  57  |   await page.getByTestId('list-search').fill('czegoś takiego nie ma')
  58  |   await page.getByTestId('list-nothing').getByRole('button', { name: 'Pokaż wszystkie' }).click()
  59  |   await expect(count).toHaveText(/^\d+ usług[ai]?$/)
  60  |   const header = page.getByTestId('services-table').getByRole('button', { name: 'Usługa', exact: true })
  61  |   const top = await rows.first().innerText()
  62  |   await header.click()
  63  |   await expect(rows.first()).not.toHaveText(top)
  64  |   // Another page and back: the same tab, order and place.
  65  |   await page.getByTestId('nav-disk').click()
  66  |   await page.getByTestId('nav-slow').click()
  67  |   await expect(page.getByTestId('tab-services')).toBeVisible()
  68  |   await expect(rows.first()).not.toHaveText(top)
  69  |   await closeWindow(first.app)
  70  | 
  71  |   const second = await launch({ userData: first.userData, env: { RS_FAKE_MANY: '1' } })
  72  |   page = second.page
  73  |   await page.getByTestId('nav-slow').click()
  74  |   await expect(page.getByTestId('tab-services')).toBeVisible()
  75  |   await expect(page.getByRole('radio', { name: 'Wszystkie', exact: true })).toBeChecked()
  76  |   await expect(page.getByTestId('services-table').getByTestId('table-row').first()).not.toHaveText(top)
  77  |   await second.app.close()
  78  | })
  79  | 
  80  | test('widok „Dysku” wraca po ponownym uruchomieniu', async () => {
  81  |   const sample = sampleScan({ now: Date.now() })
  82  |   const env = { RS_FAKE_SCAN: join(mkdtempSync(join(tmpdir(), 'rs-strony-')), 'c.rss'), RS_FAKE_VOLUMES: JSON.stringify([sample.volume, ...otherVolumes()]) }
  83  |   writeFileSync(env.RS_FAKE_SCAN, sample.bytes)
  84  |   const first = await launch({ env })
  85  |   await first.page.getByTestId('nav-disk').click()
  86  |   await first.page.getByTestId('disk-C').getByTestId('scan-start').click()
  87  |   await first.page.getByRole('radio', { name: 'Rodzaje', exact: true }).click()
  88  |   await expect(first.page.getByRole('radio', { name: 'Rodzaje', exact: true })).toBeChecked()
  89  |   await closeWindow(first.app)
  90  |   const second = await launch({ userData: first.userData, env })
  91  |   await second.page.getByTestId('nav-disk').click()
  92  |   await expect(second.page.getByRole('radio', { name: 'Rodzaje', exact: true })).toBeChecked()
  93  |   await second.app.close()
  94  | })
  95  | 
  96  | test('po aktualizacji program raz mówi, co nowego', async () => {
  97  |   const { app, page } = await launch()
  98  |   await expect(page.getByTestId('toast')).toHaveCount(0)
  99  |   await page.evaluate(() => localStorage.setItem('rs.version', '0.0.1'))
  100 |   await page.reload()
  101 |   await page.getByTestId('side-menu').waitFor()
  102 |   await expect(page.getByTestId('toast')).toContainText('Program zaktualizował się do wersji')
  103 |   await page.getByTestId('toast').getByRole('button', { name: 'Co nowego' }).click()
  104 |   await expect(page.getByTestId('news')).toContainText('Wersja 0.1.0')
  105 |   await expect(page.getByTestId('news')).toContainText('Wersja 0.2.0')
  106 |   await page.keyboard.press('Escape')
  107 |   await expect(page.getByTestId('news')).toHaveCount(0)
  108 |   await page.reload()
  109 |   await page.getByTestId('side-menu').waitFor()
  110 |   await page.getByTestId('nav-settings').click()
  111 |   await expect(page.getByTestId('toast')).toHaveCount(0)
  112 |   await page.getByTestId('show-news').click()
> 113 |   await expect(page.getByTestId('news')).toContainText('Wersja')
      |                                          ^ Error: expect(locator).toContainText(expected) failed
  114 |   await app.close()
  115 | })
  116 | 
  117 | test('usunięcie pomocnika najpierw mówi, ile zmian zostanie w mocy', async () => {
  118 |   const { app, page } = await launch({ env: { RS_FAKE_CHANGES_GAP: 'Nie da się odczytać 1 wpisu dziennika zmian.' } })
  119 |   await page.getByTestId('nav-slow').click()
  120 |   await page.getByTestId('list-search').fill('Czytnik kanałów')
  121 |   await page.getByTestId('startup-table').getByTestId('table-row').first().click()
  122 |   await page.getByTestId('startup-off').click()
  123 |   await expect(page.getByTestId('toast')).toContainText('Wyłączono „Czytnik kanałów”')
  124 |   await page.getByRole('radio', { name: 'Zmiany', exact: true }).click()
  125 |   await expect(page.getByTestId('slow-gaps')).toHaveText('Nie da się odczytać 1 wpisu dziennika zmian.')
  126 |   await page.getByTestId('nav-settings').click()
  127 |   await page.getByTestId('helper-remove').click()
  128 |   await expect(page.getByTestId('helper-remove-changes')).toContainText(/Zostają w mocy 2\szmiany/)
  129 |   await expect(page.getByTestId('helper-remove-changes')).toContainText('Nie wiadomo, czy wszystkie')
  130 |   await page.getByTestId('helper-remove-confirm').click()
  131 |   await expect(page.getByTestId('toast').last()).toContainText(/Pomocnik został usunięty\. Zostają w mocy 2\szmiany/)
  132 |   // What it switched off is not called somebody else's work now.
  133 |   await page.getByTestId('nav-slow').click()
  134 |   await page.getByRole('radio', { name: 'Autostart', exact: true }).click()
  135 |   await page.getByTestId('list-search').fill('Czytnik kanałów')
  136 |   const reader = page.getByTestId('startup-table').getByTestId('table-row').first()
  137 |   await expect(reader).toContainText('wyłączony, nie wiadomo przez kogo')
  138 |   await reader.click()
  139 |   await expect(page.getByTestId('slow-why')).toContainText('przywróć pomocnika')
  140 |   await app.close()
  141 | })
  142 | 
```