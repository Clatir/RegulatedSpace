// usage.system: when programs were last started, from the traces only an administrator may read (D27): Prefetch, written at
// the start of every program, and BAM, the programs of the last days. Read only; Prefetch is never cleaned (spec. 9).
using System;
using System.Collections.Generic;
using System.IO;
using System.Runtime.InteropServices;
using System.Text;
using Microsoft.Win32;

namespace RegulatedSpace
{
    public static class UsageReader
    {
        const string Bam = "SYSTEM\\CurrentControlSet\\Services\\bam\\State\\UserSettings\\";
        /// <summary>Windows keeps so many files of Prefetch and then throws away the ones not used for the longest time.</summary>
        const int Limit = 1024;
        const int MaxFile = 32 * 1024 * 1024;
        static readonly TimeSpan Quiet = TimeSpan.FromDays(3), BamKeeps = TimeSpan.FromDays(7);

        public static void Fill(JObj r, string owner)
        {
            List<object> traces = new List<object>(), coverage = new List<object>(), gaps = new List<object>();
            object prefetch = null, bam = null;
            try { prefetch = Prefetch(traces, gaps, owner); }
            catch (IOException) { gaps.Add("Śladów startu programów (Prefetch) nie da się teraz odczytać."); }
            catch (UnauthorizedAccessException) { gaps.Add("Windows nie pozwala odczytać śladów startu programów (Prefetch)."); }
            using (RegistryKey k = Registry.LocalMachine.OpenSubKey(Bam + owner))
            {
                if (k != null)
                {
                    bam = Ms(DateTime.UtcNow - BamKeeps);
                    foreach (string name in RegistryNames.Values(k))
                    {
                        byte[] b = k.GetValue(name) as byte[];
                        if (b == null || b.Length < 8) continue;
                        long at = Time(BitConverter.ToInt64(b, 0));
                        // A device name stands for a letter; without a backslash it is an app of the Store.
                        string program = name.StartsWith("\\Device\\", StringComparison.OrdinalIgnoreCase) ? WithLetter(name) : name;
                        if (at > 0 && program != null) traces.Add(Trace("bam", program, at));
                    }
                }
            }
            coverage.Add(new JObj().Set("source", "prefetch").Set("since", prefetch));
            coverage.Add(new JObj().Set("source", "bam").Set("since", bam));
            r.Set("traces", traces).Set("coverage", coverage).Set("gaps", gaps);
        }

        static JObj Trace(string source, string program, long at) { return new JObj().Set("source", source).Set("program", program).Set("at", at); }
        static long Ms(DateTime t) { return (t.Ticks - 621355968000000000) / 10000; }
        static long Time(long file) { return file <= 0 || file > DateTime.MaxValue.ToFileTimeUtc() ? -1 : Ms(DateTime.FromFileTimeUtc(file)); }

        static string WithLetter(string path)
        {
            for (char c = 'A'; c <= 'Z'; c++)
            {
                string device = Volumes.Device(c.ToString());
                if (device != null && path.StartsWith(device + "\\", StringComparison.OrdinalIgnoreCase)) return c + ":" + path.Substring(device.Length);
            }
            return null;
        }

        /// <summary>Returns from when on every start left a trace, null = nobody knows.</summary>
        static object Prefetch(List<object> traces, List<object> gaps, string owner)
        {
            string dir = Places.Windows + "\\Prefetch";
            if (!Directory.Exists(dir)) return null;
            Dictionary<string, string> letters = Serials();
            string own = Places.Profile(owner), profiles = own == null ? null : Path.GetDirectoryName(own) + "\\";
            if (own != null) own += "\\";
            long oldestRun = long.MaxValue, newestRun = 0, oldestFile = long.MaxValue;
            int files = 0, bad = 0;
            foreach (string file in Directory.GetFiles(dir, "*.pf"))
            {
                files++;
                PrefetchFile p = null;
                try
                {
                    FileInfo f = new FileInfo(file);
                    oldestFile = Math.Min(oldestFile, Ms(f.CreationTimeUtc));
                    if (f.Length <= MaxFile) p = PrefetchFile.Parse(Unpack(File.ReadAllBytes(file)));
                }
                catch (IOException) { }
                if (p == null || p.LastRun <= 0) { bad++; continue; }
                oldestRun = Math.Min(oldestRun, p.LastRun);
                newestRun = Math.Max(newestRun, p.LastRun);
                string program = p.PathWith(letters);
                // Prefetch knows the programs of every account; what the others start is not this one's business.
                if (own != null && program.StartsWith(profiles, StringComparison.OrdinalIgnoreCase) && !program.StartsWith(own, StringComparison.OrdinalIgnoreCase)) continue;
                traces.Add(Trace("prefetch", program, p.LastRun));
            }
            if (files == 0) return null;
            // An unread file could be any program, so nothing may be said about what is missing.
            if (bad > 0)
            {
                gaps.Add("Części śladów startu programów (Prefetch) nie da się odczytać: " + bad + ".");
                return null;
            }
            // Windows wrote nothing lately: it does not keep the traces at all, for example with SysMain switched off.
            if (newestRun < Ms(DateTime.UtcNow - Quiet)) return null;
            // A full folder: what was not used since the oldest entry has been thrown away.
            return files < Limit * 9 / 10 ? oldestFile : Math.Max(oldestFile, oldestRun);
        }

        /// <summary>Serial number of a volume, as Prefetch writes it → its letter.</summary>
        static Dictionary<string, string> Serials()
        {
            Dictionary<string, string> r = new Dictionary<string, string>(StringComparer.OrdinalIgnoreCase);
            for (char c = 'A'; c <= 'Z'; c++)
            {
                if (!Volumes.RealDisk(Volumes.Device(c.ToString()))) continue;
                uint serial, longest, flags;
                if (GetVolumeInformation(c + ":\\", null, 0, out serial, out longest, out flags, null, 0)) r[serial.ToString("x8")] = c + ":";
            }
            return r;
        }

        [DllImport("kernel32.dll", CharSet = CharSet.Unicode, SetLastError = true)]
        static extern bool GetVolumeInformation(string root, StringBuilder name, int nameSize, out uint serial, out uint longest, out uint flags, StringBuilder fs, int fsSize);
        [DllImport("ntdll.dll")]
        static extern uint RtlGetCompressionWorkSpaceSize(ushort format, out uint size, out uint fragment);
        [DllImport("ntdll.dll")]
        static extern uint RtlDecompressBufferEx(ushort format, byte[] output, int outputSize, IntPtr input, int inputSize, out int written, IntPtr workspace);

        const ushort XpressHuffman = 4;

        /// <summary>Since Windows 10 the files are packed: „MAM”, the kind of packing, the length, the data.</summary>
        static byte[] Unpack(byte[] b)
        {
            if (b.Length < 8 || b[0] != 'M' || b[1] != 'A' || b[2] != 'M') return b;
            int length = BitConverter.ToInt32(b, 4), written;
            if ((b[3] & 0x7F) != XpressHuffman || length <= 0 || length > MaxFile) return new byte[0];
            // With 0x80 four bytes of a checksum come before the data.
            int from = (b[3] & 0x80) != 0 ? 12 : 8;
            uint size, fragment;
            if (from >= b.Length || RtlGetCompressionWorkSpaceSize(XpressHuffman, out size, out fragment) != 0) return new byte[0];
            byte[] r = new byte[length];
            IntPtr work = Marshal.AllocHGlobal((int)size);
            GCHandle input = GCHandle.Alloc(b, GCHandleType.Pinned);
            try
            {
                uint status = RtlDecompressBufferEx(XpressHuffman, r, length, new IntPtr(input.AddrOfPinnedObject().ToInt64() + from), b.Length - from, out written, work);
                return status == 0 && written == length ? r : new byte[0];
            }
            finally
            {
                input.Free();
                Marshal.FreeHGlobal(work);
            }
        }
    }
}
