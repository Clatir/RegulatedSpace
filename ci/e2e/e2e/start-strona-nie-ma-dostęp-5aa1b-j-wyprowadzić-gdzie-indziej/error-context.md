# Instructions

- Following Playwright test failed.
- Explain why, be concise, respect Playwright best practices.
- Provide a snippet of code with the fix, if possible.

# Test info

- Name: start.spec.ts >> strona nie ma dostępu do Node i nie da się jej wyprowadzić gdzie indziej
- Location: tests/e2e/start.spec.ts:34:1

# Error details

```
Error: expect(received).toEqual(expected) // deep equality

- Expected  - 0
+ Received  + 1

@@ -5,7 +5,8 @@
      "app",
      "settings",
      "helper",
      "updates",
      "scan",
+     "slow",
    ],
  ]
```

# Test source

```ts
  1   | import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs'
  2   | import { join } from 'node:path'
  3   | import { expect, test } from '@playwright/test'
  4   | import { closeWindow, launch, launchSecondCopy, newUserData } from './app'
  5   | 
  6   | test('okno się otwiera, menu prowadzi po stronach, w konsoli nie ma błędów', async () => {
  7   |   const { app, page, errors } = await launch()
  8   |   await expect(page.getByTestId('nav-todo')).toHaveAttribute('aria-current', 'page')
  9   |   await expect(page.getByRole('heading', { level: 1 })).toHaveText('Do zrobienia')
  10  | 
  11  |   // The start page leads to the disk: without a scan its first item asks for one.
  12  |   await page.getByTestId('todo-item').first().click()
  13  |   await expect(page.getByTestId('page-disk')).toBeVisible()
  14  |   await page.getByTestId('nav-settings').click()
  15  |   await expect(page.getByTestId('settings-about')).toBeVisible()
  16  |   await expect(page.getByTestId('app-version')).toHaveText(/^\d+\.\d+\.\d+/)
  17  | 
  18  |   await page.keyboard.press('Control+1')
  19  |   await expect(page.getByTestId('page-todo')).toBeVisible()
  20  |   await page.keyboard.press('Control+2')
  21  |   await expect(page.getByTestId('page-disk')).toBeVisible()
  22  |   await page.keyboard.press('Control+Comma')
  23  |   await expect(page.getByTestId('page-settings')).toBeVisible()
  24  |   await page.getByTestId('nav-todo').focus()
  25  |   await page.keyboard.press('ArrowDown')
  26  |   await expect(page.getByTestId('nav-disk')).toBeFocused()
  27  |   await page.keyboard.press('Enter')
  28  |   await expect(page.getByTestId('page-disk')).toBeVisible()
  29  | 
  30  |   expect(errors).toEqual([])
  31  |   await app.close()
  32  | })
  33  | 
  34  | test('strona nie ma dostępu do Node i nie da się jej wyprowadzić gdzie indziej', async () => {
  35  |   const { app, page, errors } = await launch()
> 36  |   expect(await page.evaluate(() => [typeof (window as { require?: unknown }).require, typeof (window as { process?: unknown }).process, Object.keys(window.rs)])).toEqual([
      |                                                                                                                                                                   ^ Error: expect(received).toEqual(expected) // deep equality
  37  |     'undefined',
  38  |     'undefined',
  39  |     ['app', 'settings', 'helper', 'updates', 'scan']
  40  |   ])
  41  |   const before = page.url()
  42  |   expect(await page.evaluate(() => window.open('https://example.invalid/') === null)).toBe(true)
  43  |   await page.evaluate(() => void (location.href = 'https://example.invalid/'))
  44  |   await page.waitForTimeout(500)
  45  |   expect(page.url()).toBe(before)
  46  |   expect(await app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows().length)).toBe(1)
  47  |   // A call with arguments of the wrong shape is refused by the main process.
  48  |   await expect(page.evaluate(() => window.rs.settings.set({ keep: 5 } as never))).rejects.toThrow('Nieprawidłowe polecenie.')
  49  |   expect(errors).toEqual([])
  50  |   await app.close()
  51  | })
  52  | 
  53  | test('ustawienia i lista „nie ruszać” zostają po ponownym starcie; usunięcie z listy można cofnąć', async () => {
  54  |   const userData = newUserData()
  55  |   mkdirSync(userData, { recursive: true })
  56  |   const keep = ['C:\\Users\\Test\\Wideo', 'D:\\Archiwum\\Zdjęcia rodzinne', 'D:\\Maszyny']
  57  |   writeFileSync(join(userData, 'settings.json'), JSON.stringify({ updates: { enabled: true }, keep }))
  58  | 
  59  |   const first = await launch({ userData })
  60  |   await first.page.keyboard.press('Control+Comma')
  61  |   const rows = first.page.getByTestId('keep-row')
  62  |   await expect(rows).toHaveCount(3)
  63  | 
  64  |   await rows.nth(1).getByRole('button').click()
  65  |   await expect(rows).toHaveCount(2)
  66  |   await expect(first.page.getByTestId('toast')).toContainText(keep[1]!)
  67  |   await first.page.getByTestId('toast-action').click()
  68  |   await expect(rows).toHaveText(keep.map((p) => new RegExp(p.replace(/\\/g, '\\\\'))))
  69  |   // The same with Ctrl+Z.
  70  |   await rows.nth(0).getByRole('button').click()
  71  |   await expect(rows).toHaveCount(2)
  72  |   await first.page.keyboard.press('Control+z')
  73  |   await expect(rows).toHaveCount(3)
  74  |   await rows.nth(2).getByRole('button').click()
  75  |   await expect(rows).toHaveCount(2)
  76  | 
  77  |   const toggle = first.page.getByTestId('updates-enabled')
  78  |   await expect(toggle).toHaveAttribute('aria-checked', 'true')
  79  |   await toggle.click()
  80  |   await expect(toggle).toHaveAttribute('aria-checked', 'false')
  81  |   await expect(first.page.getByTestId('updates-state')).toContainText('nie łączy się z siecią')
  82  |   expect(first.errors).toEqual([])
  83  |   await closeWindow(first.app)
  84  | 
  85  |   const second = await launch({ userData })
  86  |   await second.page.keyboard.press('Control+Comma')
  87  |   await expect(second.page.getByTestId('updates-enabled')).toHaveAttribute('aria-checked', 'false')
  88  |   await expect(second.page.getByTestId('keep-row')).toHaveCount(2)
  89  |   expect(JSON.parse(readFileSync(join(userData, 'settings.json'), 'utf8'))).toMatchObject({ updates: { enabled: false }, keep: keep.slice(0, 2) })
  90  |   expect(second.errors).toEqual([])
  91  |   await second.app.close()
  92  | })
  93  | 
  94  | test('uszkodzony plik ustawień nie zatrzymuje startu', async () => {
  95  |   const userData = newUserData()
  96  |   mkdirSync(userData, { recursive: true })
  97  |   writeFileSync(join(userData, 'settings.json'), '{ to nie jest JSON')
  98  |   const { app, page, errors } = await launch({ userData })
  99  |   await page.keyboard.press('Control+Comma')
  100 |   await expect(page.getByTestId('updates-enabled')).toHaveAttribute('aria-checked', 'true')
  101 |   expect(readFileSync(join(userData, 'settings.uszkodzone.json'), 'utf8')).toBe('{ to nie jest JSON')
  102 |   expect(errors).toEqual([])
  103 |   await app.close()
  104 | })
  105 | 
  106 | test('„Otwórz folder z logami” otwiera folder logów programu', async () => {
  107 |   const { app, page, userData } = await launch()
  108 |   // Nothing really opens: the test records what would.
  109 |   await app.evaluate(({ shell }) => {
  110 |     shell.openPath = async (path: string) => {
  111 |       ;(globalThis as { opened?: string }).opened = path
  112 |       return ''
  113 |     }
  114 |   })
  115 |   await page.keyboard.press('Control+Comma')
  116 |   await page.getByTestId('open-logs').click()
  117 |   await expect.poll(() => app.evaluate(() => (globalThis as { opened?: string }).opened)).toBe(join(userData, 'logs'))
  118 |   expect(existsSync(join(userData, 'logs', 'main.log'))).toBe(true)
  119 |   // What goes wrong in the window is written there too.
  120 |   await page.evaluate(() => console.error('próbny błąd okna'))
  121 |   await expect.poll(() => readFileSync(join(userData, 'logs', 'main.log'), 'utf8')).toContain('próbny błąd okna')
  122 |   await app.close()
  123 | })
  124 | 
  125 | test('druga kopia pokazuje pierwsze okno i sama się kończy', async () => {
  126 |   const { app, page, userData } = await launch()
  127 |   await app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows()[0]!.minimize())
  128 |   await app.evaluate(({ app: electronApp }) => {
  129 |     electronApp.once('second-instance', () => ((globalThis as { second?: boolean }).second = true))
  130 |   })
  131 |   expect(await launchSecondCopy(userData)).toBe(0)
  132 |   await expect.poll(() => app.evaluate(() => (globalThis as { second?: boolean }).second)).toBe(true)
  133 |   expect(await app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows().map((w) => [w.isVisible(), w.isMinimized()]))).toEqual([[true, false]])
  134 |   await expect(page.getByTestId('side-menu')).toBeVisible()
  135 |   await app.close()
  136 | })
```