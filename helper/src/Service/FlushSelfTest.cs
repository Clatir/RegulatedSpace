// What DiskFlush promises, held against the disk itself, by tests/windows/quarantine.spec.ts in a test build: things get their
// descriptions and are renamed the way the quarantine does it, and at once the whole disk is read past NTFS into an image. That
// is what a loss of power at this moment would leave; the test attaches the image and looks for everything.
#if RS_TEST
using System;
using System.Collections.Generic;
using System.ComponentModel;
using System.IO;
using System.Text;
using System.Threading;
using Microsoft.Win32.SafeHandles;

namespace RegulatedSpace
{
    public static class FlushSelfTest
    {
        const int Things = 150, Threads = 32;

        /// <summary>From what fits in the file table to several clusters.</summary>
        static byte[] Text(int i)
        {
            int size = i % 3 == 0 ? 40 : i % 3 == 1 ? 700 + i * 7 : 5000 + i * 31;
            return Encoding.ASCII.GetBytes(("opis " + i + " ").PadRight(size, (char)('a' + i % 26)));
        }

        /// <summary>
        /// `folder` on a disk of its own, `drive` = that disk as a whole, `image` = a file as long as the disk with its own last
        /// sector. Without the one wait for all the files `loose` are written too: they have to be missing, or the test saw nothing.
        /// </summary>
        public static int Run(string folder, string drive, string image)
        {
            for (int i = 0; i < Things; i++) File.WriteAllBytes(folder + "\\rzecz " + i, Text(i));
            using (FileStream f = new FileStream(folder + "\\rzecz 0", FileMode.Open, FileAccess.Write)) f.Flush(true);
            // What Windows writes by itself has had its time: whatever is missing later is missing because nobody waited for it.
            Thread.Sleep(3000);
            int begun = DiskFlush.Rounds;
            AtOnce.Each(Things, Threads, delegate(int i)
            {
                string entry = folder + "\\wpis " + i;
                Directory.CreateDirectory(entry);
                using (SafeFileHandle e = Folders.Look(entry))
                using (FileStream list = QuarantineFile.Sent(e, QuarantineMeta.Content, Text(i + 1)))
                using (FileStream meta = QuarantineFile.Sent(e, QuarantineMeta.File, Text(i)))
                {
                    DiskFlush.Lasting(list.SafeFileHandle, meta.SafeFileHandle);
                    File.Move(folder + "\\rzecz " + i, entry + "\\" + QuarantineMeta.Item);
                    DiskFlush.Lasting(meta.SafeFileHandle);
                }
            });
            int rounds = DiskFlush.Rounds - begun;
            for (int i = 0; i < Things; i++) File.WriteAllBytes(folder + "\\luzem " + i, Text(i));
            Copy(drive, image);
            return Say(new JObj().Set("things", Things).Set("asked", 2 * Things).Set("rounds", rounds));
        }

        static int Say(JObj what)
        {
            StreamWriter say = new StreamWriter(Console.OpenStandardOutput(), new UTF8Encoding(false));
            say.AutoFlush = true;
            say.WriteLine(Json.Write(what));
            return 0;
        }

        /// <summary>The disk as it is at this moment, past NTFS; `image` as for `Run`.</summary>
        public static int Image(string drive, string image)
        {
            Copy(drive, image);
            return 0;
        }

        /// <summary>
        /// One wait for three files of which the last cannot be waited for; for two when the disk says that it failed, and when only
        /// the handle is refused; for one alone; each with the number of full waits and of files sent before them; and what volume each of these paths is said to be on.
        /// </summary>
        public static int Round(string folder)
        {
            const uint read = 0x80000000, write = 0x40000000, always = 2;
            const int deviceError = 1117, invalidHandle = 6;
            string[] names = { folder + "\\a", folder + "\\b", folder + "\\c" };
            foreach (string name in names) File.WriteAllText(name, "a");
            List<object> volumes = new List<object>();
            JObj say = new JObj();
            using (SafeFileHandle a = Native.CreateFile(names[0], write, Native.SHARE_ALL, IntPtr.Zero, always, 0, IntPtr.Zero))
            using (SafeFileHandle b = Native.CreateFile(names[1], write, Native.SHARE_ALL, IntPtr.Zero, always, 0, IntPtr.Zero))
            using (SafeFileHandle c = Native.CreateFile(names[2], read, Native.SHARE_ALL, IntPtr.Zero, Native.OPEN_EXISTING, 0, IntPtr.Zero))
                say.Set("file", Asked(0, a, b, c)).Set("disk", Asked(deviceError, a, b)).Set("handle", Asked(invalidHandle, a, b))
                    .Set("alone", Asked(0, a)).Set("aloneDisk", Asked(deviceError, a)).Set("aloneFile", Asked(0, c));
            foreach (string path in new[]
            {
                "\\Device\\HarddiskVolume3\\Filmy\\a.txt", "\\Device\\HarddiskDmVolumes\\PcDg0\\Volume1\\a.txt", "\\Device\\HarddiskDmVolumes\\PcDg0\\Volume2\\a.txt",
                "\\Device\\HarddiskDmVolumes\\PcDg0", "\\Device\\Mup\\serwer\\dane\\a.txt", "\\Device\\", "a.txt", ""
            }) volumes.Add(DiskFlush.VolumeOf(path));
            return Say(say.Set("volumes", volumes));
        }

        static JObj Asked(int first, params SafeFileHandle[] files)
        {
            int begun = DiskFlush.Fulls, sent = DiskFlush.Sents;
            List<object> errors = new List<object>();
            foreach (int error in DiskFlush.Together(first, files)) errors.Add((long)error);
            return new JObj().Set("errors", errors).Set("waits", DiskFlush.Fulls - begun).Set("sent", DiskFlush.Sents - sent);
        }

        static void Copy(string drive, string image)
        {
            const int lastSector = 512;
            using (SafeFileHandle h = Native.CreateFile(drive, 0x80000000, Native.SHARE_ALL, IntPtr.Zero, Native.OPEN_EXISTING, 0x20000000, IntPtr.Zero))
            {
                if (h.IsInvalid) throw new Win32Exception();
                using (FileStream to = new FileStream(image, FileMode.Open, FileAccess.Write))
                {
                    // All of it to memory first: every moment after the last wait is time for Windows to write more by itself.
                    byte[] all = new byte[to.Length - lastSector], part = new byte[4 << 20];
                    using (FileStream from = new FileStream(h, FileAccess.Read, 1, false))
                        for (int at = 0, n; at < all.Length; at += n)
                        {
                            n = from.Read(part, 0, Math.Min(part.Length, all.Length - at));
                            if (n == 0) throw new EndOfStreamException(drive);
                            Buffer.BlockCopy(part, 0, all, at, n);
                        }
                    to.Write(all, 0, all.Length);
                }
            }
        }
    }
}
#endif
