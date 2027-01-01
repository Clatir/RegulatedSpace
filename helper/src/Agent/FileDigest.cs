// files.digest: the SHA-256 of files, or of their two ends, for the search of duplicates. Runs on the user's own rights. It
// changes nothing, not even the date of the last opening, and never fetches a file from the cloud.
using System;
using System.Collections.Generic;
using System.ComponentModel;
using System.IO;
using System.Runtime.InteropServices;
using System.Security.Cryptography;
using System.Text;
using System.Threading;
using System.Threading.Tasks;
using Microsoft.Win32.SafeHandles;

namespace RegulatedSpace
{
    public static class FileDigest
    {
        /// <summary>As END in src/main/doubles/index.ts.</summary>
        const int End = 64 * 1024;
        const int Block = 4 << 20;
        const int MaxPaths = 200;
        /// <summary>So many files are read at once, where that helps.</summary>
        const int Readers = 4;
        const long EveryMs = 200;
        const uint NoRecall = 0x00100000, Sequential = 0x08000000;
        /// <summary>OFFLINE, RECALL_ON_OPEN, RECALL_ON_DATA_ACCESS.</summary>
        const uint NotHere = 0x1000 | 0x40000 | 0x400000;
        const int ErrorFileNotFound = 2, ErrorPathNotFound = 3, ErrorAccessDenied = 5, ErrorSharing = 32, ErrorLock = 33;
        const int FileBasicInfo = 0;
        const uint AsOpened = 8;

        static readonly object Gate = new object();
        static readonly List<string> Stopped = new List<string>();

        [DllImport("kernel32.dll", SetLastError = true)]
        static extern bool SetFileTime(SafeFileHandle file, IntPtr created, ref long accessed, IntPtr written);

        sealed class Interrupted : Exception { }

        public static void Stop(string runId)
        {
            lock (Gate)
                if (Stopped.Count < 1000) Stopped.Add(runId ?? "");
        }

        static bool IsStopped(string runId)
        {
            lock (Gate) return Stopped.Contains(runId);
        }

        public static void Fill(JObj r, string runId, IList<object> paths, bool whole, int processors)
        {
            if (string.IsNullOrEmpty(runId) || runId.Length > 64) throw new Refusal(Codes.Argument, "Brakuje numeru szukania.");
            if (paths == null || paths.Count == 0 || paths.Count > MaxPaths) throw new Refusal(Codes.Argument, "Zła liczba plików.");
            JObj[] items = new JObj[paths.Count];
            object count = new object();
            long read = 0, saidAt = Tickets.NowMs();
            Action<int> on = delegate(int bytes)
            {
                lock (count)
                {
                    if (IsStopped(runId)) throw new Interrupted();
                    read += bytes;
                    long now = Tickets.NowMs();
                    if (now >= saidAt && now - saidAt < EveryMs) return;
                    saidAt = now;
                    AgentProgram.Send(new JObj().Set("type", "digest.progress").Set("runId", runId).Set("bytes", read));
                }
            };
            // The ends are short reads in many places, so with them every disk gains.
            int threads = whole && !Together(paths) ? 1 : Readers;
            ThreadLocal<byte[][]> buffers = new ThreadLocal<byte[][]>(delegate() { int room = whole ? Block : 2 * End; return new[] { new byte[room], new byte[room] }; });
            // Each of them counts as fast as a processor can. Where they would take all there are, whoever works on the computer goes
            // first; with more processors there is room for both, and a lower place only costs time.
            bool modest = processors < threads;
            ThreadPriority usual = Thread.CurrentThread.Priority;
            try
            {
                AtOnce.Each(items.Length, threads, delegate(int i)
                {
                    if (modest) Thread.CurrentThread.Priority = ThreadPriority.BelowNormal;
                    string path = paths[i] as string;
                    JObj item = items[i] = new JObj().Set("path", path ?? "");
                    try
                    {
                        on(0);
                        One(item, path, whole, buffers.Value, on);
                    }
                    catch (Refusal e) { item.Set("code", e.Code).Set("error", e.Message); }
                    catch (Win32Exception e) { Say(item, e.NativeErrorCode, e.Message); }
                    catch (IOException e) { Say(item, Marshal.GetHRForException(e) & 0xFFFF, e.Message); }
                    catch (UnauthorizedAccessException e) { Say(item, ErrorAccessDenied, e.Message); }
                });
            }
            catch (Interrupted) { throw new Refusal(Codes.Missing, "Szukanie przerwane."); }
            // This thread was one of them.
            finally { Thread.CurrentThread.Priority = usual; }
            r.Set("items", new List<object>(items));
        }

        /// <summary>Whole files read at once come sooner only from disks without a head that moves.</summary>
        static bool Together(IList<object> paths)
        {
            HashSet<string> letters = new HashSet<string>(StringComparer.OrdinalIgnoreCase);
            foreach (object o in paths)
            {
                string letter = (o as string ?? "").PadRight(1).Substring(0, 1);
                if (Volumes.Letter(letter) && letters.Add(letter) && !SpinningDisk.Never(letter)) return false;
            }
            return true;
        }

        static void Say(JObj item, int error, string message)
        {
            if (error == ErrorFileNotFound || error == ErrorPathNotFound) item.Set("code", Codes.Missing).Set("error", "Tego pliku już nie ma.");
            else if (error == ErrorAccessDenied) item.Set("code", Codes.Refused).Set("error", "Twoje konto nie może czytać albo zmieniać tego pliku.");
            else if (error == ErrorSharing || error == ErrorLock) item.Set("code", Codes.Busy).Set("error", "Plik jest używany przez inny program.");
            else item.Set("code", Codes.Failed).Set("error", message);
        }

        static void One(JObj item, string path, bool whole, byte[][] buffers, Action<int> on)
        {
            if (path == null || path.Length < 4 || path.Length > 32000 || !Volumes.Letter(path.Substring(0, 1)) || path.Substring(1, 2) != ":\\" || path.IndexOf('/') >= 0)
                throw new Refusal(Codes.Argument, "To nie jest pełna ścieżka pliku na dysku.");
            // The right to change attributes is only for „leave the date of the last opening alone”.
            using (SafeFileHandle h = Native.CreateFile("\\\\?\\" + path, Native.GENERIC_READ | Native.FILE_WRITE_ATTRIBUTES, Native.SHARE_ALL, IntPtr.Zero, Native.OPEN_EXISTING, NoRecall | Sequential, IntPtr.Zero))
            {
                if (h.IsInvalid) throw new Win32Exception(Marshal.GetLastWin32Error());
                long never = -1;
                if (!SetFileTime(h, IntPtr.Zero, ref never, IntPtr.Zero)) throw new Win32Exception(Marshal.GetLastWin32Error());
                BY_HANDLE_FILE_INFORMATION info;
                if (!Native.GetFileInformationByHandle(h, out info)) throw new Win32Exception(Marshal.GetLastWin32Error());
                if ((info.FileAttributes & Native.ATTR_DIRECTORY) != 0) throw new Refusal(Codes.Argument, "To folder, nie plik.");
                if ((info.FileAttributes & NotHere) != 0) throw new Refusal(Codes.Refused, "Treść tego pliku jest tylko w chmurze.");
                if (!Leads(h, path)) throw new Refusal(Codes.Refused, "Ta ścieżka prowadzi teraz w inne miejsce.");
                using (FileStream s = new FileStream(h, FileAccess.Read, 1))
                using (SHA256 sha = new SHA256Cng())
                {
                    long size = s.Length;
                    if (whole || size <= 2 * End) Feed(s, sha, buffers, size, on);
                    else
                    {
                        Feed(s, sha, buffers, End, on);
                        s.Position = size - End;
                        Feed(s, sha, buffers, End, on);
                    }
                    sha.TransformFinalBlock(buffers[0], 0, 0);
                    // Longer or shorter meanwhile: what was read is no longer the file.
                    if (s.Length != size) throw new Refusal(Codes.Changed, "Plik zmienia się właśnie teraz.");
                    StringBuilder hex = new StringBuilder(64);
                    foreach (byte b in sha.Hash) hex.Append(b.ToString("x2", System.Globalization.CultureInfo.InvariantCulture));
                    item.Set("size", size).Set("digest", hex.ToString());
                    string mark = Mark(h, size);
                    if (mark != null) item.Set("mark", mark);
                }
            }
        }

        /// <summary>The next piece of a long file is read while this one is counted. Files of a few pieces are read several at once instead, and both together only get in each other's way.</summary>
        static void Feed(FileStream s, SHA256 sha, byte[][] buffers, long count, Action<int> on)
        {
            bool ahead = count > 4 * Block;
            int got = Read(s, buffers[0], count);
            for (int turn = 0; ; turn ^= 1)
            {
                count -= got;
                long left = count;
                byte[] to = buffers[turn ^ 1];
                Task<int> next = ahead && left > 0 ? Task.Run(delegate() { return Read(s, to, left); }) : null;
                try
                {
                    sha.TransformBlock(buffers[turn], 0, got, null, 0);
                    on(got);
                }
                catch
                {
                    // The file is closed after this, and that read still goes on.
                    if (next != null) ((IAsyncResult)next).AsyncWaitHandle.WaitOne();
                    throw;
                }
                if (left == 0) return;
                got = next != null ? next.GetAwaiter().GetResult() : Read(s, to, left);
            }
        }

        static int Read(FileStream s, byte[] buffer, long count)
        {
            int got = s.Read(buffer, 0, (int)Math.Min(buffer.Length, count));
            if (got == 0 && count > 0) throw new Refusal(Codes.Changed, "Plik zmienia się właśnie teraz.");
            return got;
        }

        /// <summary>
        /// Which file this is, whatever way leads to it: a share and the folder behind it show the same four numbers. The last change of
        /// a file is noted by its disk and no copy takes it over. null = the disk does not note it, so nobody can tell.
        /// </summary>
        static string Mark(SafeFileHandle h, long size)
        {
            byte[] b = new byte[40];
            if (!Native.GetFileInformationByHandleEx(h, FileBasicInfo, b, b.Length)) return null;
            long created = BitConverter.ToInt64(b, 0), written = BitConverter.ToInt64(b, 16), changed = BitConverter.ToInt64(b, 24);
            return changed <= 0 ? null : string.Format(System.Globalization.CultureInfo.InvariantCulture, "{0} {1} {2} {3}", changed, created, written, size);
        }

        /// <summary>The path of the open file is the one asked for, so no link stands in the way. Of a network letter Windows gives the
        /// address of the server instead, and what follows the letter has to stand at its end.</summary>
        static bool Leads(SafeFileHandle h, string path)
        {
            const string unc = "UNC\\";
            string full = FinalPath(h);
            return string.Equals(full, path, StringComparison.OrdinalIgnoreCase)
                || (full.StartsWith(unc, StringComparison.OrdinalIgnoreCase) && Native.GetDriveType(path.Substring(0, 3)) == Native.DRIVE_REMOTE && full.EndsWith(path.Substring(2), StringComparison.OrdinalIgnoreCase));
        }

        static string FinalPath(SafeFileHandle h)
        {
            StringBuilder sb = new StringBuilder(33000);
            uint n = Native.GetFinalPathNameByHandle(h, sb, (uint)sb.Capacity, 0);
            // A server may not let the names of the folders on the way be read.
            if (n == 0) n = Native.GetFinalPathNameByHandle(h, sb, (uint)sb.Capacity, AsOpened);
            if (n == 0 || n >= sb.Capacity) throw new Refusal(Codes.Failed, "Nie udało się potwierdzić ścieżki otwartego pliku.");
            string full = sb.ToString();
            return full.StartsWith("\\\\?\\", StringComparison.Ordinal) ? full.Substring(4) : full;
        }
    }
}
