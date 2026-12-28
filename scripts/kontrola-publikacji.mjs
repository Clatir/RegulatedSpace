#!/usr/bin/env node
// adapted from StrategyTester scripts/kontrola_publikacji.py @ fe140d2
/**
 * Keeps keys, personal data and scan results out of the public repository. Node's standard library only: the hook has to
 * work before the dependencies are installed.
 *   (no arguments)  files staged for commit (the index, not the working copy: that is what gets published)
 *   --autor         also the identity stored in the commit
 *   --opis <file>   a commit message
 *   --wszystko      every tracked file (CI and start.sh)
 */
import { execFileSync } from 'node:child_process'
import { readFileSync } from 'node:fs'
import { extname, posix } from 'node:path'
import { pathToFileURL } from 'node:url'

// An allow-list: data formats have too many names to list the forbidden ones.
const TYPES = new Set(['', '.ts', '.tsx', '.mts', '.cts', '.js', '.mjs', '.cjs', '.json', '.md', '.css', '.html', '.yml', '.yaml', '.sh', '.ps1', '.cmd', '.cs', '.csproj', '.manifest', '.config', '.nsh', '.txt', '.svg', '.props', '.py'])
const DOTFILES = new Set(['.gitignore', '.gitattributes', '.node-version', '.npmrc', '.editorconfig'])
// Pictures: the icon and screenshots of screens drawn from made-up data, each folder named here.
const PICTURES = new Set(['.png', '.ico', '.webp'])
const PICTURE_DIRS = ['resources/', 'docs/zrzuty/']
const LIMIT = 700_000
const NO_LIMIT = new Set(['package-lock.json'])

const VALUE = '(?!\\*|<|\\{|\\$|\\.\\.\\.)[A-Za-z0-9._-]'
const PATTERNS = [
  ['nagłówek Bearer z wartością', new RegExp(`Bearer\\s+${VALUE}{16,}`)],
  ['token GitHub', /\bgh[pousr]_[A-Za-z0-9]{20,}|github_pat_[A-Za-z0-9_]{20,}/],
  ['klucz prywatny', /-----BEGIN [A-Z ]*PRIVATE KEY-----/],
  ['przypisany klucz albo hasło', new RegExp(`(?:api[_-]?(?:key|token)|secret|passwd)["'\\]]*\\s*[=:]\\s*["']${VALUE}{16,}`, 'i')]
]
const MAIL = /\b[A-Za-z0-9._%+-]+@((?:[A-Za-z0-9-]+\.)+[A-Za-z]{2,})\b/g
const MAIL_OK = new Set(['example.com', 'users.noreply.github.com', 'noreply.github.com', 'anthropic.com', 'github.com'])
// A user's folder with a name that is not made up: a path from a real computer.
const USER_PATH = /\b[A-Za-z]:(?:\\{1,4}|\/)Users(?:\\{1,4}|\/)([^\\/"'`<>|*?:\s%${}()[\],;…]+)/gi
const USERS_OK = new Set(['test', 'public', 'default', 'default user', 'all', 'all users', 'runneradmin', 'user', 'uzytkownik', 'x', 'zwykly', 'ktos', 'obcy', 'packer', 'desktop.ini', '...', '.'])

const git = (...args) => execFileSync('git', args, { maxBuffer: 1 << 28 })
const list = (...args) => git(...args).toString('utf8').split('\0').filter(Boolean)

function text(buf) {
  if (buf[0] === 0xff && buf[1] === 0xfe) return buf.toString('utf16le')
  return buf.toString('utf8').replaceAll('\0', '')
}

/** What is wrong with a text; the matched value is never printed, because a log may be public. */
export function checkText(name, body) {
  const out = []
  const line = (i) => body.slice(0, i).split('\n').length
  for (const [what, re] of PATTERNS) {
    const m = re.exec(body)
    if (m) out.push(`${name}:${line(m.index)}: ${what}`)
  }
  for (const m of body.matchAll(MAIL)) if (!MAIL_OK.has(m[1].toLowerCase())) { out.push(`${name}:${line(m.index)}: adres e-mail`); break }
  for (const m of body.matchAll(USER_PATH)) if (!USERS_OK.has(m[1].toLowerCase())) { out.push(`${name}:${line(m.index)}: ścieżka z nazwą użytkownika (w testach używaj C:\\Users\\Test)`); break }
  return out
}

export function checkFile(path, buf) {
  const ext = extname(path).toLowerCase()
  const base = posix.basename(path)
  const picture = PICTURES.has(ext) && PICTURE_DIRS.some((d) => path.startsWith(d))
  const out = []
  if (/^\.env/i.test(base)) out.push(`${path}: plik .env`)
  else if (!picture && !DOTFILES.has(base) && (!TYPES.has(ext) || (base.startsWith('.') && ext === ''))) out.push(`${path}: typ pliku spoza listy dozwolonych (wynik skanu, obraz dysku, archiwum albo zrzut spoza docs/zrzuty)`)
  if (buf.length > LIMIT && !NO_LIMIT.has(base)) out.push(`${path}: plik większy niż ${LIMIT / 1000} KB`)
  // The lock file holds the authors of public packages, nothing of ours.
  if (!picture && !NO_LIMIT.has(base)) out.push(...checkText(path, text(buf)))
  return out
}

function checkIdentity(who, what) {
  const m = /<[^>]*@([^>]+)>/.exec(who)
  return m && MAIL_OK.has(m[1].toLowerCase()) ? [] : [`${what}: autor commita ma prywatny adres; ustaw adres noreply z GitHuba`]
}

function main(argv) {
  const problems = []
  const at = argv.indexOf('--opis')
  if (at >= 0) problems.push(...checkText('opis commita', readFileSync(argv[at + 1], 'utf8')))
  else {
    const files = argv.includes('--wszystko') ? list('ls-files', '-z') : list('diff', '--cached', '--name-only', '--diff-filter=d', '-z')
    for (const f of files) problems.push(...checkFile(f, git('show', `:${f}`)))
  }
  if (argv.includes('--autor')) problems.push(...checkIdentity(git('var', 'GIT_AUTHOR_IDENT').toString(), 'autor'), ...checkIdentity(git('var', 'GIT_COMMITTER_IDENT').toString(), 'zapisujący'))
  if (problems.length) {
    console.error('ZABLOKOWANE: to nie może trafić do publicznego repozytorium:')
    for (const p of new Set(problems)) console.error(`  - ${p}`)
    return 1
  }
  console.log('Kontrola publikacji: czysto.')
  return 0
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? '').href) process.exit(main(process.argv.slice(2)))
