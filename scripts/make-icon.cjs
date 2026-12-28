// adapted from RD scripts/make-icon.cjs @ 36452d6
/**
 * Renders the app's icon: a disk seen from above – a ring whose accent part is the used space, with the hub in the middle –
 * on a rounded dark tile. Drawn by Chromium's canvas in Electron at every size of the .ico, with thicker strokes at the
 * small sizes so the ring still reads at 16 px. Run: npx electron scripts/make-icon.cjs
 * (on Linux without a screen: xvfb-run -a npx electron --no-sandbox scripts/make-icon.cjs)
 * Writes resources/icon.png (512 px) and resources/icon.ico (16–256 px).
 */
const { app, BrowserWindow } = require('electron')
const { mkdirSync, writeFileSync } = require('node:fs')
const { join } = require('node:path')

const SIZES = [16, 20, 24, 32, 40, 48, 64, 128, 256]

function draw(size) {
  const c = document.createElement('canvas')
  c.width = c.height = size
  const x = c.getContext('2d')
  // Small sizes: a tile to the very edge, a bolder ring, no thin details.
  const small = size <= 32
  x.scale(size / 512, size / 512)
  const inset = small ? 0 : 16
  x.fillStyle = '#1A1F1C'
  x.beginPath()
  x.roundRect(inset, inset, 512 - 2 * inset, 512 - 2 * inset, small ? 80 : 96)
  x.fill()
  if (size >= 48) {
    x.strokeStyle = '#3A433C'
    x.lineWidth = 8
    x.stroke()
  }
  const radius = small ? 172 : 154
  const width = small ? 108 : size <= 64 ? 88 : 76
  const top = -Math.PI / 2
  const used = Math.PI * 2 * 0.7
  x.lineWidth = width
  // The free part first, then the used part over it.
  x.strokeStyle = small ? '#4B574E' : '#3A433C'
  x.beginPath()
  x.arc(256, 256, radius, 0, Math.PI * 2)
  x.stroke()
  x.strokeStyle = '#6CC497'
  x.beginPath()
  x.arc(256, 256, radius, top, top + used)
  x.stroke()
  if (size >= 24) {
    x.fillStyle = '#6CC497'
    x.beginPath()
    x.arc(256, 256, small ? 40 : 34, 0, Math.PI * 2)
    x.fill()
  }
  return c.toDataURL('image/png').split(',')[1]
}

function ico(images) {
  const header = Buffer.alloc(6)
  header.writeUInt16LE(1, 2)
  header.writeUInt16LE(images.length, 4)
  const entries = Buffer.alloc(16 * images.length)
  let offset = 6 + entries.length
  images.forEach((img, i) => {
    entries[i * 16] = img.size >= 256 ? 0 : img.size
    entries[i * 16 + 1] = img.size >= 256 ? 0 : img.size
    entries.writeUInt16LE(1, i * 16 + 4)
    entries.writeUInt16LE(32, i * 16 + 6)
    entries.writeUInt32LE(img.png.length, i * 16 + 8)
    entries.writeUInt32LE(offset, i * 16 + 12)
    offset += img.png.length
  })
  return Buffer.concat([header, entries, ...images.map((i) => i.png)])
}

// A large canvas goes to the GPU, which may be unavailable (a CI runner, a remote session): software only.
app.disableHardwareAcceleration()
app.whenReady().then(async () => {
  const win = new BrowserWindow({ show: false, webPreferences: { offscreen: true } })
  await win.loadURL('data:text/html,<html><body></body></html>')
  const run = (size) => win.webContents.executeJavaScript(`(${draw.toString()})(${size})`)
  const root = join(__dirname, '..', 'resources')
  mkdirSync(root, { recursive: true })
  writeFileSync(join(root, 'icon.png'), Buffer.from(await run(512), 'base64'))
  const images = []
  for (const size of SIZES) images.push({ size, png: Buffer.from(await run(size), 'base64') })
  writeFileSync(join(root, 'icon.ico'), ico(images))
  console.log('resources/icon.png, resources/icon.ico')
  app.quit()
})
