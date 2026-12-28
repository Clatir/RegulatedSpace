/** A trial, taken away afterwards: what NTFS answers when it is asked for a record and for its map, and how long it takes. */
import { test } from '@playwright/test'
import { mkdirSync, writeFileSync } from 'node:fs'
import { ROOT, run } from './tools'

const CODE = String.raw`
using System; using System.Collections.Generic; using System.Diagnostics; using System.IO; using System.Runtime.InteropServices; using System.Threading; using Microsoft.Win32.SafeHandles;
public static class Probe {
  [DllImport("kernel32.dll", SetLastError = true, CharSet = CharSet.Unicode)] static extern SafeFileHandle CreateFile(string n, uint a, uint s, IntPtr sec, uint d, uint f, IntPtr t);
  [DllImport("kernel32.dll", SetLastError = true)] static extern bool DeviceIoControl(SafeFileHandle h, uint c, byte[] i, int il, byte[] o, int ol, out int got, IntPtr ov);
  [DllImport("kernel32.dll", SetLastError = true)] static extern bool GetFileInformationByHandle(SafeFileHandle h, byte[] info);
  static SafeFileHandle disk; static int size; static long records;
  static void Say(string t) { Console.WriteLine("PROBA " + t); }
  static byte[] Volume() { byte[] b = new byte[128]; int got; if (!DeviceIoControl(disk, 0x90064, null, 0, b, 128, out got, IntPtr.Zero)) throw new System.ComponentModel.Win32Exception(); return b; }
  static long Ask(long n, byte[] o, byte[] i) { int got; BitConverter.GetBytes(n).CopyTo(i, 0); if (!DeviceIoControl(disk, 0x90068, i, 8, o, o.Length, out got, IntPtr.Zero)) throw new System.ComponentModel.Win32Exception(); return BitConverter.ToInt64(o, 0); }
  class Sum { public long used, parts, high, above, free, off, on, neither, other, notFile, questions; }
  static void Part(long from, long to, Sum s) {
    byte[] o = new byte[12 + size], i = new byte[8];
    for (long n = to - 1; n >= from; ) {
      long raw = Ask(n, o, i); s.questions++;
      if (raw >> 48 != 0) s.high++;
      long r = raw & 0xFFFFFFFFFFFF;
      if (r > n) { s.above++; break; }
      if (r < from) break;
      n = r - 1;
      if (BitConverter.ToInt32(o, 8) != size) s.other++;
      if (BitConverter.ToUInt32(o, 12) != 0x454C4946) { s.notFile++; continue; }
      if ((o[12 + 0x16] & 1) == 0) s.free++;
      s.used++;
      if ((BitConverter.ToInt64(o, 12 + 0x20)) != 0) s.parts++;
      int fix = BitConverter.ToUInt16(o, 12 + 4), count = BitConverter.ToUInt16(o, 12 + 6) - 1, mark = BitConverter.ToUInt16(o, 12 + fix);
      bool allMark = true, allReal = true;
      for (int k = 1; k <= count; k++) { int e = BitConverter.ToUInt16(o, 12 + k * 512 - 2); if (e != mark) allMark = false; if (e != BitConverter.ToUInt16(o, 12 + fix + 2 * k)) allReal = false; }
      if (allMark) s.on++; else if (allReal) s.off++; else s.neither++;
    }
  }
  static void All(string what, int threads) {
    Stopwatch w = Stopwatch.StartNew(); List<Sum> sums = new List<Sum>(); List<Thread> run = new List<Thread>();
    for (int t = 0; t < threads; t++) { Sum s = new Sum(); sums.Add(s); long a = records * t / threads, b = records * (t + 1) / threads; Thread th = new Thread(delegate() { try { Part(a, b, s); } catch (Exception e) { Say("BLAD " + e.Message); } }); run.Add(th); th.Start(); }
    foreach (Thread th in run) th.Join();
    Sum x = new Sum(); foreach (Sum s in sums) { x.used += s.used; x.parts += s.parts; x.high += s.high; x.above += s.above; x.free += s.free; x.off += s.off; x.on += s.on; x.neither += s.neither; x.other += s.other; x.notFile += s.notFile; x.questions += s.questions; }
    Say(what + ": " + w.ElapsedMilliseconds + " ms, watki " + threads + ", pytan " + x.questions + ", uzywanych " + x.used + ", w tym czesci " + x.parts + ", poprawki zdjete " + x.off + ", niezdjete " + x.on + ", ani tak ani tak " + x.neither + ", gorne bity " + x.high + ", numer wyzszy niz pytany " + x.above + ", bez flagi uzycia " + x.free + ", inna dlugosc " + x.other + ", bez FILE " + x.notFile);
  }
  static long Map(string what, int bytes) {
    Stopwatch w = Stopwatch.StartNew(); long clusters = BitConverter.ToInt64(Volume(), 16), lcn = 0, used = 0; int calls = 0, last = 0; byte[] o = new byte[16 + bytes], i = new byte[8]; bool even = true;
    while (lcn < clusters) {
      BitConverter.GetBytes(lcn).CopyTo(i, 0); int got; bool ok = DeviceIoControl(disk, 0x9006F, i, 8, o, o.Length, out got, IntPtr.Zero); last = ok ? 0 : Marshal.GetLastWin32Error();
      if (!ok && last != 234) throw new System.ComponentModel.Win32Exception(last);
      calls++; if (BitConverter.ToInt64(o, 0) != lcn) even = false;
      long bits = Math.Min((got - 16) * 8L, clusters - lcn);
      for (long k = 0; k < bits; k++) if ((o[16 + (k >> 3)] & (1 << (int)(k & 7))) != 0) used++;
      lcn += bits;
    }
    byte[] v = Volume(); long busy = BitConverter.ToInt64(v, 16) - BitConverter.ToInt64(v, 24);
    Say(what + ": " + w.ElapsedMilliseconds + " ms, wywolan " + calls + ", zajete w mapie " + used + ", wedlug NTFS " + busy + " klastrow, rezerwa " + BitConverter.ToInt64(v, 32) + ", poczatek jak pytany " + even);
    return used;
  }
  static string Bytes(byte[] b, int n) { return BitConverter.ToString(b, 12, n); }
  public static void Run(string folder) {
    disk = CreateFile(@"\\.\C:", 0x80000000, 3, IntPtr.Zero, 3, 0x20000000, IntPtr.Zero);
    if (disk.IsInvalid) throw new System.ComponentModel.Win32Exception();
    byte[] v = Volume(); size = BitConverter.ToInt32(v, 48); records = BitConverter.ToInt64(v, 56) / size;
    Say("rekordow " + records + " po " + size + " B, klaster " + BitConverter.ToInt32(v, 44));
    All("pierwszy raz", 1); All("drugi raz", 1); All("trzeci raz", 4);
    Map("mapa 1 MB", 1 << 20);
    string file = folder + @"\proba.bin", moved = folder + @"\inny\proba.bin"; Directory.CreateDirectory(folder + @"\inny");
    byte[] chunk = new byte[64 << 20]; new Random(3).NextBytes(chunk);
    long before = Map("przed plikiem", 1 << 20);
    long number; byte[] info = new byte[52];
    using (FileStream f = File.Create(file)) { for (int k = 0; k < 8; k++) f.Write(chunk, 0, chunk.Length); f.Flush(true); GetFileInformationByHandle(f.SafeFileHandle, info); }
    number = (BitConverter.ToUInt32(info, 44) & 0xFFFFL) << 32 | BitConverter.ToUInt32(info, 48);
    byte[] o = new byte[12 + size], q = new byte[8];
    Say("nowy plik nr " + number + ", odpowiedz " + (Ask(number, o, q) & 0xFFFFFFFFFFFF) + ", sekwencja " + BitConverter.ToUInt16(o, 12 + 0x10));
    long with = Map("z plikiem", 1 << 20);
    File.Move(file, moved); Ask(number, o, q);
    int at = 12 + BitConverter.ToUInt16(o, 12 + 0x14); while (BitConverter.ToUInt32(o, at) != 0x30) at += BitConverter.ToInt32(o, at + 4);
    using (SafeFileHandle d = CreateFile(folder + @"\inny", 0, 7, IntPtr.Zero, 3, 0x02000000, IntPtr.Zero)) GetFileInformationByHandle(d, info);
    Say("po przeniesieniu rodzic " + (BitConverter.ToInt64(o, at + 24) & 0xFFFFFFFFFFFF) + ", folder nr " + ((BitConverter.ToUInt32(info, 44) & 0xFFFFL) << 32 | BitConverter.ToUInt32(info, 48)));
    File.Delete(moved);
    Say("po usunieciu odpowiedz " + (Ask(number, o, q) & 0xFFFFFFFFFFFF) + " na pytanie o " + number);
    long gone = Map("po usunieciu", 1 << 20);
    Say("klastry pliku " + ((512L << 20) / BitConverter.ToInt32(v, 44)) + ", przybylo " + (with - before) + ", ubylo " + (with - gone));
    try { Say("pytanie poza tablica: " + (Ask(records + 100000, o, q) & 0xFFFFFFFFFFFF)); } catch (Exception e) { Say("pytanie poza tablica: " + e.Message); }
  }
}`

test('próba żywego odczytu', () => {
  mkdirSync(`${ROOT}\\proba`, { recursive: true })
  writeFileSync(`${ROOT}\\proba\\p.ps1`, `\ufeff$ErrorActionPreference='Stop'\nAdd-Type -TypeDefinition @'\n${CODE}\n'@\n[Probe]::Run('${ROOT}\\proba')\n`)
  const r = run('powershell.exe', ['-NoProfile', '-NonInteractive', '-ExecutionPolicy', 'Bypass', '-File', `${ROOT}\\proba\\p.ps1`], { PSModulePath: undefined }, 500_000)
  console.log(r.out)
  if (r.code !== 0) throw new Error(`próba: ${r.code}`)
})
