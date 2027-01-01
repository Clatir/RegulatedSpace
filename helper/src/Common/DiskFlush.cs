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
                Round(new List<Waiter> { me });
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
            if (round.Count == 1 && round[0].Files.Length == 1)
            {
                // The full wait takes the data of its own file along. Sent before it, they cost one more write to the disk.
                round[0].Error = Full(round[0].Files[0]);
                return;
            }
            // What goes wrong here is the matter of that one file.
            int[] own = new int[round.Count];
            List<SafeFileHandle> sent = new List<SafeFileHandle>();
            for (int i = 0; i < own.Length; i++)
                foreach (SafeFileHandle file in round[i].Files)
                {
                    if (own[i] == 0) own[i] = Sent(file);
                    if (own[i] == 0) sent.Add(file);
                }
            // And what goes wrong here is that of the disk, so of all of them.
            int common = Emptied(sent);
            for (int i = 0; i < own.Length; i++) round[i].Error = own[i] != 0 ? own[i] : common;
        }

        /// <summary>
        /// The log of NTFS up to here and the memory of the disk, with all of these in both. After an error of the disk it is not
        /// asked again: the second time it may well say yes, although what it got the first time is lost.
        /// </summary>
        static int Emptied(List<SafeFileHandle> files)
        {
            const int denied = 5, invalid = 6;
            int error = 0;
            for (int i = files.Count - 1; i >= 0; i--)
            {
                error = Full(files[i]);
                // Refused to this handle before the disk was asked; that of any other file here does as well.
                if (error != denied && error != invalid) break;
            }
            return error;
        }

        static int Full(SafeFileHandle file)
        {
#if RS_TEST
            Fulls++;
            int refused = refuse;
            refuse = 0;
            if (refused != 0) return refused;
#endif
            return FlushFileBuffers(file) ? 0 : Marshal.GetLastWin32Error();
        }

#if RS_TEST
        public static int Fulls, Sents;
        static int refuse;

        /// <summary>One round for these, in this order; the error each of them gets. `first` = what the first full wait answers instead of the disk; 0 = the disk does.</summary>
        public static int[] Together(int first, params SafeFileHandle[] files)
        {
            refuse = first;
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
#if RS_TEST
            Sents++;
#endif
            const int notImplemented = unchecked((int)0xC0000002), invalidParameter = unchecked((int)0xC000000D), invalidRequest = unchecked((int)0xC0000010), notSupported = unchecked((int)0xC00000BB);
            byte[] io = new byte[2 * IntPtr.Size];
            int status = NtFlushBuffersFileEx(file, FLUSH_FLAGS_FILE_DATA_ONLY, IntPtr.Zero, 0, io);
            if (status >= 0) return 0;
            // A system of files that does not know this question has not begun anything: then the whole of it for this file alone.
            if (status == notImplemented || status == invalidParameter || status == invalidRequest || status == notSupported) return FlushFileBuffers(file) ? 0 : Marshal.GetLastWin32Error();
            return NtFile.Error(status, "zapis").NativeErrorCode;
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
