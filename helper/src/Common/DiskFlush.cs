// Waiting until what was written is on the disk for good, for many threads at once. Asked for by each on its own, Windows does
// it one after another, however many ask: every time it writes the log of NTFS out and has the disk empty its memory. One such
// round is enough for all who were waiting when it began, and each of them still has its own promise kept before its next step.
using System;
using System.Collections.Generic;
using System.ComponentModel;
using System.IO;
using System.Runtime.InteropServices;
using System.Text;
using System.Threading;
using Microsoft.Win32.SafeHandles;

namespace RegulatedSpace
{
    public static class DiskFlush
    {
        /// <summary>The data of the file go to the disk now; its place and length are in the log of NTFS, which the round writes out at its end.</summary>
        const uint FLUSH_FLAGS_FILE_DATA_ONLY = 1;

        [DllImport("ntdll.dll")]
        static extern int NtFlushBuffersFileEx(SafeFileHandle file, uint flags, IntPtr parameters, uint size, byte[] io);
        [DllImport("kernel32.dll", SetLastError = true)]
        static extern bool FlushFileBuffers(SafeFileHandle file);

        sealed class Waiter
        {
            public SafeFileHandle[] Files;
            public bool Over;
            public int Error;
        }

        sealed class Disk
        {
            public List<Waiter> Waiting = new List<Waiter>();
            /// <summary>One of those who waited is at it, and does it for all.</summary>
            public bool Busy;
        }

#if RS_TEST
        public static int Rounds;
#endif

        static readonly Dictionary<string, Disk> Disks = new Dictionary<string, Disk>(StringComparer.OrdinalIgnoreCase);

        /// <summary>
        /// Once it returns, all that was written to these files, and all that was done on their disk before this call (a rename, a
        /// removal, a new file), is there also after a loss of power. All of them on one disk and open for writing.
        /// </summary>
        public static void Lasting(params SafeFileHandle[] files)
        {
            Waiter me = new Waiter();
            me.Files = files;
            Disk disk;
            string name = VolumeOf(files[0]);
            if (name == null)
            {
                // Nobody knows with whom it could share the wait.
                me.Error = Whole(files);
                Need(me);
                return;
            }
            lock (Disks) if (!Disks.TryGetValue(name, out disk)) Disks[name] = disk = new Disk();
            List<Waiter> round;
            lock (disk)
            {
                disk.Waiting.Add(me);
                while (disk.Busy && !me.Over) Monitor.Wait(disk);
                if (me.Over)
                {
                    Need(me);
                    return;
                }
                disk.Busy = true;
                round = disk.Waiting;
                disk.Waiting = new List<Waiter>();
            }
            try { Round(round); }
            finally
            {
                lock (disk)
                {
                    disk.Busy = false;
                    foreach (Waiter w in round) w.Over = true;
                    Monitor.PulseAll(disk);
                }
            }
            Need(me);
        }

        static void Need(Waiter w)
        {
            if (w.Error != 0) throw new IOException(new Win32Exception(w.Error).Message, unchecked((int)0x80070000 | w.Error));
        }

        static void Round(List<Waiter> round)
        {
#if RS_TEST
            Interlocked.Increment(ref Rounds);
#endif
            const int notDone = 31;
            // Until the end is reached nobody may go on as if it had been done.
            foreach (Waiter w in round) w.Error = notDone;
            int[] own = new int[round.Count];
            SafeFileHandle last = round[round.Count - 1].Files[round[round.Count - 1].Files.Length - 1];
            for (int i = 0; i < own.Length; i++)
                foreach (SafeFileHandle file in round[i].Files)
                    if (own[i] == 0 && file != last) own[i] = Sent(file);
            // The log up to here and the memory of the disk, with all of the above in both.
            int common = FlushFileBuffers(last) ? 0 : Marshal.GetLastWin32Error();
            // What went wrong may be the matter of that one file alone. The others ask for themselves, as if nobody had been with them.
            for (int i = 0; i < own.Length; i++) round[i].Error = own[i] != 0 ? own[i] : common != 0 && i < own.Length - 1 ? Whole(round[i].Files) : common;
        }

        /// <summary>Each file by itself and all of it: its data, the log of NTFS and the memory of the disk.</summary>
        static int Whole(SafeFileHandle[] files)
        {
            foreach (SafeFileHandle file in files) if (!FlushFileBuffers(file)) return Marshal.GetLastWin32Error();
            return 0;
        }

#if RS_TEST
        /// <summary>One round for these, in this order; the error each of them gets.</summary>
        public static int[] Together(params SafeFileHandle[] files)
        {
            List<Waiter> round = new List<Waiter>();
            foreach (SafeFileHandle f in files)
            {
                Waiter w = new Waiter();
                w.Files = new[] { f };
                round.Add(w);
            }
            Round(round);
            return round.ConvertAll<int>(delegate(Waiter w) { return w.Error; }).ToArray();
        }
#endif

        static int Sent(SafeFileHandle file)
        {
            byte[] io = new byte[2 * IntPtr.Size];
            if (NtFlushBuffersFileEx(file, FLUSH_FLAGS_FILE_DATA_ONLY, IntPtr.Zero, 0, io) >= 0) return 0;
            // Another system of files, or whatever else does not know this question: then the whole of it for this file alone.
            return FlushFileBuffers(file) ? 0 : Marshal.GetLastWin32Error();
        }

        /// <summary>The volume itself and not its letter or number: two that are copies of each other have the same number. null = not known.</summary>
        public static string VolumeOf(SafeFileHandle file)
        {
            const uint ofDevice = 2;
            StringBuilder path = new StringBuilder(33000);
            uint n = Native.GetFinalPathNameByHandle(file, path, (uint)path.Capacity, ofDevice);
            return n == 0 || n >= path.Capacity ? null : VolumeOf(path.ToString());
        }

        /// <summary>
        /// Of the path of a file as Windows itself names it. A volume of a dynamic disk has two names after the common one, its
        /// group and its own: cut off too early, two volumes would be one here, and only one of them would be waited for.
        /// </summary>
        public static string VolumeOf(string path)
        {
            const string device = "\\Device\\", dynamic = "\\Device\\HarddiskDmVolumes\\";
            bool group = path.StartsWith(dynamic, StringComparison.OrdinalIgnoreCase);
            int end = path.IndexOf('\\', group ? dynamic.Length : Math.Min(device.Length, path.Length));
            if (group && end > 0) end = path.IndexOf('\\', end + 1);
            string name = end < 0 ? null : path.Substring(0, end);
            return Volumes.RealDisk(name) ? name : null;
        }
    }
}
