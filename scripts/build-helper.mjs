#!/usr/bin/env node
// adapted from RD scripts/build-helper.mjs @ 36452d6
/**
 * Builds the four C# programs of the helper (docs/kontrakty.md 3) into build/helper: rs-service.exe, rs-admin.exe,
 * rs-agent.exe and rs-setup.exe (with the other three and PresentMon inside, hence the order). On Windows with csc.exe of .NET Framework
 * (C# 5, nothing to install); with RS_HELPER_ROSLYN=1 on Linux with Roslyn into build/helper-roslyn, only to check that
 * the sources compile against .NET Framework 4.7.2.
 *
 *   --test              the test build (RS_TEST) into build/helper-test
 *   --version <x.y.z>   another number and --out <folder> another place; only with --test (an update of the helper in tests)
 */
import { copyFileSync, existsSync, mkdirSync, readFileSync, readdirSync, writeFileSync } from 'node:fs'
import { join, resolve } from 'node:path'
import { spawnSync } from 'node:child_process'
import { fileURLToPath } from 'node:url'
import { PROGRAMS } from './helper-programs.mjs'
import { PLACE, PRESENTMON, fetched } from './presentmon.mjs'

const root = fileURLToPath(new URL('..', import.meta.url))
const src = join(root, 'helper', 'src')

function fail(message) {
  console.error(message)
  process.exit(1)
}

const args = process.argv.slice(2)
const value = (name) => {
  const at = args.indexOf(name)
  return at < 0 ? null : (args[at + 1] ?? fail(`${name}: brak wartości`))
}
const test = args.includes('--test')
if (!test && (args.includes('--version') || args.includes('--out'))) fail('--version i --out działają tylko z --test')
const roslyn = process.env.RS_HELPER_ROSLYN === '1'
if (!roslyn && process.platform !== 'win32') {
  console.log('Pomocnik C#: budowany tylko na Windowsie (albo RS_HELPER_ROSLYN=1) – pominięty.')
  process.exit(0)
}

const version = value('--version') ?? JSON.parse(readFileSync(join(root, 'helper', 'version.json'), 'utf8')).version
if (!/^\d{1,4}\.\d{1,4}\.\d{1,4}$/.test(version)) fail(`Numer wersji pomocnika „${version}” nie ma postaci 1.2.3`)
const out = resolve(root, value('--out') ?? join('build', `helper${roslyn ? '-roslyn' : ''}${test ? '-test' : ''}`))
const work = join(root, 'build', 'obj', `helper${roslyn ? '-roslyn' : ''}${test ? '-test' : ''}`)
mkdirSync(out, { recursive: true })
mkdirSync(work, { recursive: true })

function sources(dir) {
  const p = join(src, dir)
  return existsSync(p) ? readdirSync(p, { recursive: true }).map(String).filter((f) => f.endsWith('.cs')).sort().map((f) => join(p, f)) : []
}
const defines = test ? ['RS_TEST'] : []

/** What Windows shows about the file (also in the consent window), and what the programs know about themselves. */
function assemblyInfo(p) {
  const file = join(work, `${p.name}.info.cs`)
  writeFileSync(
    file,
    `using System.Reflection;
using System.Runtime.InteropServices;
using System.Runtime.Versioning;

[assembly: AssemblyTitle("${p.title}${test ? ' (test)' : ''}")]
[assembly: AssemblyDescription("${p.title}")]
[assembly: AssemblyProduct("RegulatedSpace")]
[assembly: AssemblyCompany("RegulatedSpace")]
[assembly: AssemblyVersion("${version}.0")]
[assembly: AssemblyFileVersion("${version}.0")]
[assembly: AssemblyInformationalVersion("${version}")]
[assembly: TargetFramework(".NETFramework,Version=v4.7.2")]
[assembly: ComVisible(false)]
// The libraries of Windows only from System32, never from the program's folder.
[assembly: DefaultDllImportSearchPaths(DllImportSearchPath.System32)]

namespace RegulatedSpace
{
    public static class Build
    {
        public static readonly string Version = "${version}";
        public const string PresentMon = "${PRESENTMON.file}", PresentMonSum = "${PRESENTMON.sha256}";
    }
}
`
  )
  return file
}

function run(command, list, name) {
  const r = spawnSync(command, list, { encoding: 'utf8' })
  if (r.status === 0) return
  process.stdout.write(r.stdout ?? '')
  process.stderr.write(r.stderr ?? '')
  fail(`${name}: kompilacja nie udała się (${r.error?.message ?? `kod ${r.status}`})`)
}

function withRoslyn(p, files) {
  const obj = join(work, p.name)
  mkdirSync(obj, { recursive: true })
  const xml = (t) => t.replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('"', '&quot;')
  writeFileSync(
    join(obj, 'rs.props'),
    `<Project>
  <PropertyGroup>
    <AssemblyName>${p.name}</AssemblyName>
    <DefineConstants>${defines.join(';')}</DefineConstants>
    <ApplicationManifest>${xml(join(root, 'helper', `${p.manifest}.manifest`))}</ApplicationManifest>
  </PropertyGroup>
  <ItemGroup>
${files.map((f) => `    <Compile Include="${xml(f)}" />`).join('\n')}
${(p.carries ?? []).map((c) => `    <EmbeddedResource Include="${xml(join(out, `${c}.exe`))}" LogicalName="${c}.exe" />`).join('\n')}
  </ItemGroup>
</Project>
`
  )
  run('dotnet', ['build', join(root, 'helper', 'program.csproj'), '-c', 'Release', '-nologo', '-v', 'quiet', '-o', out, `-p:RsObj=${obj}`], p.name)
}

function csc() {
  const windir = process.env.SystemRoot ?? 'C:\\Windows'
  return ['Framework64', 'Framework'].map((f) => join(windir, 'Microsoft.NET', f, 'v4.0.30319', 'csc.exe')).find(existsSync) ?? fail('Brak csc.exe z .NET Framework 4 – pomocnika nie da się zbudować.')
}

function withCsc(p, files) {
  const icon = join(root, 'resources', 'icon.ico')
  run(
    csc(),
    [
      '/nologo', '/noconfig', '/target:winexe', '/platform:anycpu', '/optimize+', '/warn:4', '/warnaserror+', '/utf8output', '/codepage:65001',
      `/out:${join(out, `${p.name}.exe`)}`,
      `/win32manifest:${join(root, 'helper', `${p.manifest}.manifest`)}`,
      ...(existsSync(icon) ? [`/win32icon:${icon}`] : []),
      ...(defines.length ? [`/define:${defines.join(';')}`] : []),
      ...(p.carries ?? []).map((c) => `/resource:${join(out, `${c}.exe`)},${c}.exe`),
      ...(p.carries ? [`/resource:${join(out, PRESENTMON.file)},${PRESENTMON.file}`] : []),
      '/r:System.dll', '/r:System.Core.dll', '/r:System.Xml.dll',
      ...files
    ],
    p.name
  )
}

// Only for the programs that ship: Roslyn on Linux checks the sources, and nothing there installs the result.
if (!roslyn) {
  const presentmon = await fetched(PLACE).catch((e) => fail(e.message))
  if (out !== resolve(PLACE)) copyFileSync(presentmon, join(out, PRESENTMON.file))
}

for (const p of PROGRAMS) {
  const files = [assemblyInfo(p), ...p.dirs.flatMap(sources)]
  ;(roslyn ? withRoslyn : withCsc)(p, files)
  console.log(`${p.name}.exe ${version}${test ? ' (test)' : ''}: zbudowany, ${files.length} plików`)
}
