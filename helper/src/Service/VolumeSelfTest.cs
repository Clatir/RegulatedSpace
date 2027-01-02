// VolumeSource against the same disk read plainly, by tests/windows/quarantine.spec.ts in a test build: whatever was announced,
// in whatever order it is then asked for, each read gives what the disk has, and nothing that was fetched for somebody else.
#if RS_TEST
using System;
using System.Collections.Generic;
using System.ComponentModel;
using System.IO;
using System.Text;
using Microsoft.Win32.SafeHandles;

namespace RegulatedSpace
{
    public static class VolumeSelfTest
    {
        const int Rounds = 600, Most = 5 << 20;

        /// <summary>`letter` = a small disk nobody writes to now, with a file `znak.bin` at its top whose content is `stary` again and again.</summary>
        public static int Run(string letter)
        {
            byte[] all = Plain(letter);
            Random random = new Random(7);
            using (VolumeSource source = new VolumeSource(Volumes.NeedInternalNtfs(letter)))
            {
                for (int round = 0; round < Rounds; round++)
                {
                    List<KeyValuePair<long, int>> next = new List<KeyValuePair<long, int>>();
                    for (int i = random.Next(1, 7); i > 0; i--)
                    {
                        int count = (random.Next(3) == 0 ? random.Next(1, 9) : random.Next(1, Most / source.SectorBytes)) * source.SectorBytes;
                        long most = (Math.Min(source.Length, all.Length) - count) / source.SectorBytes;
                        // Often at the very end, where the last piece is shorter than the others.
                        next.Add(new KeyValuePair<long, int>((random.Next(6) == 0 ? most : (long)(random.NextDouble() * most)) * source.SectorBytes, count));
                    }
                    int kind = random.Next(4);
                    if (kind > 0) source.Ahead(next);
                    // As announced, in another order, or only some of them.
                    if (kind == 2) next.Reverse();
                    if (kind == 3) next.RemoveAt(random.Next(next.Count));
                    foreach (KeyValuePair<long, int> r in next)
                    {
                        byte[] got = new byte[r.Value + 2];
                        source.Read(r.Key, got, 1, r.Value);
                        for (int i = 0; i < r.Value; i++) if (got[i + 1] != all[r.Key + i]) throw new InvalidDataException("runda " + round + ", bajt " + (r.Key + i));
                        if (got[0] != 0 || got[r.Value + 1] != 0) throw new InvalidDataException("runda " + round + ": zapis obok");
                    }
                }
                Changed(source, letter, all);
            }
            return 0;
        }

        /// <summary>Fetched, then not asked for, then changed on the disk: the next read of it has to give the change.</summary>
        static void Changed(VolumeSource source, string letter, byte[] all)
        {
            byte[] old = Encoding.ASCII.GetBytes("stary"), now = Encoding.ASCII.GetBytes("nowy!");
            long at = -1;
            for (long i = 0; at < 0 && i < all.Length; i += 4096)
            {
                int same = 0;
                while (same < 4000 && all[i + same] == old[same % old.Length]) same++;
                if (same == 4000) at = i;
            }
            if (at < 0) throw new InvalidDataException("nie ma pliku na dysku");
            source.Ahead(new List<KeyValuePair<long, int>> { new KeyValuePair<long, int>(at, 4096) });
            source.Read(0, new byte[4096], 0, 4096);
            byte[] fresh = new byte[4096];
            for (int i = 0; i < fresh.Length; i++) fresh[i] = now[i % now.Length];
            using (FileStream f = new FileStream(letter + ":\\znak.bin", FileMode.Open, FileAccess.Write))
            {
                f.Write(fresh, 0, fresh.Length);
                f.Flush(true);
            }
            byte[] got = new byte[4096];
            source.Read(at, got, 0, got.Length);
            for (int i = 0; i < got.Length; i++) if (got[i] != fresh[i]) throw new InvalidDataException("stara treść po zmianie, bajt " + i);
        }

        static byte[] Plain(string letter)
        {
            using (SafeFileHandle h = Native.CreateFile("\\\\.\\" + letter + ":", Native.GENERIC_READ, 3, IntPtr.Zero, Native.OPEN_EXISTING, 0, IntPtr.Zero))
            {
                if (h.IsInvalid) throw new Win32Exception();
                using (MemoryStream to = new MemoryStream())
                using (FileStream from = new FileStream(h, FileAccess.Read, 1, false))
                {
                    from.CopyTo(to, 1 << 20);
                    return to.ToArray();
                }
            }
        }
    }
}
#endif
