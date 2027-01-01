// What the quarantine did, one line of JSON per thing, in `journal\operations.jsonl`: written after the fact and only added
// to. A line cut off by a loss of power is skipped by the reader, and the entry of the quarantine still says what happened.
using System;
using System.Collections.Generic;
using System.ComponentModel;
using System.IO;
using System.Text;
using System.Threading;
using Microsoft.Win32.SafeHandles;

namespace RegulatedSpace
{
    /// <summary>One operation at a time, also between the service and rs-admin: Windows gives the lock back when a program dies.</summary>
    public sealed class QuarantineLock : IDisposable
    {
        /// <summary>This very run of the program.</summary>
        static readonly byte[] Me = Encoding.ASCII.GetBytes(Guid.NewGuid().ToString("N"));

        readonly FileStream file;
        /// <summary>Somebody else held it last, or nobody knows who: what that one left behind may still have to be finished.</summary>
        public readonly bool AfterOther;

        QuarantineLock(FileStream file)
        {
            this.file = file;
            AfterOther = true;
            try
            {
                byte[] last = new byte[Me.Length];
                AfterOther = file.Length != Me.Length || file.Read(last, 0, last.Length) != last.Length || !Same(last, Me);
                if (!AfterOther) return;
                file.SetLength(0);
                file.Write(Me, 0, Me.Length);
                file.Flush();
            }
            // Without the mark the next one goes through everything once more, and that is all.
            catch (IOException e) { Log.Warn("znak blokady kwarantanny: " + e.Message); }
        }

        static bool Same(byte[] a, byte[] b)
        {
            for (int i = 0; i < a.Length; i++) if (a[i] != b[i]) return false;
            return true;
        }

        /// <summary>null = somebody else holds it for longer than this.</summary>
        public static QuarantineLock Take(int waitMs) { return Take(waitMs, null); }

        /// <summary>The same; `enough` = the person does not want to wait any more.</summary>
        public static QuarantineLock Take(int waitMs, Func<bool> enough)
        {
            // Without a buffer: a mark that could not be written would wait in it, and fail once more when the lock is given back.
            const int step = 100, unbuffered = 1, sharingViolation = unchecked((int)0x80070020);
            for (int waited = 0; ; waited += step)
            {
                try { return new QuarantineLock(new FileStream(Places.Journal + "\\quarantine.lock", FileMode.OpenOrCreate, FileAccess.ReadWrite, FileShare.None, unbuffered)); }
                catch (IOException e) { if (System.Runtime.InteropServices.Marshal.GetHRForException(e) != sharingViolation) throw; }
                if (waited >= waitMs || (enough != null && enough())) return null;
                Thread.Sleep(step);
            }
        }

        public void Dispose() { file.Dispose(); }
    }

    public static class QuarantineJournal
    {
        public const string Moved = "przeniesienie", Restored = "przywrocenie", Purged = "usuniecie";
        const long MostBytes = 16 * 1024 * 1024;

        static string File_ { get { return Places.Journal + "\\operations.jsonl"; } }

        /// <summary>For writing to the file, and for waiting until it is on the disk; of the two, `Turn` first.</summary>
        static readonly object Gate = new object();
        static readonly SleepingLock Turn = new SleepingLock();
        /// <summary>Lines written by this program, under `Gate`, and how many of them are on the disk, under `Turn`.</summary>
        static long added, saved;

        /// <summary>
        /// The journal lies on this disk (`device` as in VolumeFacts); false also when nobody can say. Asked when a thing is back in
        /// its place already, so it is no reason to say that it is not: after „false” its disk is waited for, which is never too much.
        /// </summary>
        public static bool On(string device)
        {
            try
            {
                QuarantinePoints.Asked("journal.disk");
                using (SafeFileHandle folder = Folders.Look(Places.Journal)) return folder != null && device != null && string.Equals(DiskFlush.VolumeOf(folder), device, StringComparison.OrdinalIgnoreCase);
            }
            catch (Win32Exception e) { Log.Warn("dysk dziennika: " + e.Message); }
            catch (IOException e) { Log.Warn("dysk dziennika: " + e.Message); }
            return false;
        }

        /// <summary>A line could not be written: QuarantineReconcile writes it from the entry, so it has to run again.</summary>
        public static volatile bool Owed;

        /// <summary>The file, open for as long as somebody has `Many` lines to write; both under `Gate`.</summary>
        static FileStream kept;
        static int writers;

        sealed class Writing : IDisposable
        {
            bool over;

            public void Dispose()
            {
                lock (Gate)
                {
                    if (over) return;
                    over = true;
                    if (--writers == 0) Leave();
                }
            }
        }

        /// <summary>
        /// Many lines are about to come, one after another: to open the file for each takes longer than to write it. The caller holds
        /// the lock of the quarantine until it disposes this, so nobody else writes here meanwhile.
        /// </summary>
        public static IDisposable Many()
        {
            lock (Gate) writers++;
            return new Writing();
        }

        static void Leave()
        {
            FileStream f = kept;
            kept = null;
            if (f != null) f.Dispose();
        }

        static string Sentence(string what, bool ok, string name)
        {
            switch (what)
            {
                case Moved: return "Przeniesiono do kwarantanny: " + name;
                case Restored: return "Przywrócono z kwarantanny: " + name;
                default: return ok ? "Usunięto trwale: " + name : "Usunięto tylko część, reszta została w kwarantannie: " + name;
            }
        }

        /// <summary>
        /// `path` = where the thing was, or for a restoring, where it is now. `movedAtMs`: of a removal, when the thing had come; the line
        /// of that move may be far back or gone by now. 0 = not said. Returns the number of the line, which is on the disk
        /// only after `Lasting`. The caller holds the lock.
        /// </summary>
        static long Add(string what, string item, string path, long files, long bytes, bool ok, long atMs, long movedAtMs)
        {
            JObj line = new JObj().Set("id", Guid.NewGuid().ToString("N")).Set("at", atMs).Set("what", what).Set("summary", Sentence(what, ok, path.Substring(path.LastIndexOf('\\') + 1)))
                .Set("path", path).Set("files", files).Set("bytes", bytes).Set("ok", ok).Set("item", item);
            if (movedAtMs > 0) line.Set("movedAt", movedAtMs);
            byte[] b = Lines.Bytes(Json.Write(line));
            if (Full()) using (Turn.Take()) lock (Gate) Shorten();
            lock (Gate)
            {
                bool whole = false;
                FileStream f = kept;
                try
                {
                    if (f == null)
                    {
                        f = Opened(FileMode.OpenOrCreate);
                        if (writers > 0) kept = f;
                    }
                    if (f.Length > 0)
                    {
                        // The last line was cut off: ours must not become its end.
                        f.Seek(-1, SeekOrigin.End);
                        if (f.ReadByte() != '\n') f.WriteByte((byte)'\n');
                    }
                    f.Write(b, 0, b.Length);
                    f.Flush();
                    whole = true;
                }
                finally
                {
                    // After an error nobody knows what is in its buffer, so the next line opens it anew.
                    if (kept != null && !whole) kept = null;
                    if (kept == null && f != null) f.Dispose();
                }
                return ++added;
            }
        }

        static FileStream Opened(FileMode mode) { return new FileStream(File_, mode, FileAccess.ReadWrite, FileShare.ReadWrite); }

        /// <summary>
        /// The line with this number and all before it are on the disk after this. Of several threads that wait one does it for all
        /// whose lines were there when it began.
        /// </summary>
        static void Lasting(long line)
        {
            using (Turn.Take())
            {
                if (saved >= line) return;
                long all;
                lock (Gate) all = added;
                using (FileStream f = Opened(FileMode.Open)) DiskFlush.Lasting(f.SafeFileHandle);
                saved = all;
            }
        }

        /// <summary>
        /// false = the journal could not be written (a full disk). The operation is done all the same; the entry of the
        /// quarantine stays as it is, and the next run writes the line from it (QuarantineReconcile).
        /// </summary>
        public static bool TryAdd(string what, string item, string path, long files, long bytes, bool ok, long atMs) { return TryAdd(what, item, path, files, bytes, ok, atMs, 0); }

        public static bool TryAdd(string what, string item, string path, long files, long bytes, bool ok, long atMs, long movedAtMs)
        {
            return Tried(delegate() { Lasting(Add(what, item, path, files, bytes, ok, atMs, movedAtMs)); });
        }

        /// <summary>
        /// A line about a thing that has come, one of many: on the disk only after `Save`. A loss of power before it takes the line
        /// away and not the entry, and QuarantineReconcile writes it from there.
        /// </summary>
        public static bool TryAddMoved(QuarantineMeta m, string path)
        {
            return Tried(delegate() { Add(Moved, m.Id, path, m.Files, m.Bytes, true, m.MovedAtMs, 0); });
        }

        /// <summary>The same for a thing that is gone for good, all of it: its entry has to stay until `Save`.</summary>
        public static bool TryAddPurged(string item, string path, long files, long bytes, long movedAtMs)
        {
            return Tried(delegate() { Add(Purged, item, path, files, bytes, true, Tickets.NowMs(), movedAtMs); });
        }

        /// <summary>All the lines so far are on the disk after this; false = they may not be.</summary>
        public static bool Save()
        {
            return Tried(delegate()
            {
                long all;
                lock (Gate) all = added;
                Lasting(all);
            });
        }

        static bool Tried(Action write)
        {
            string why;
            try
            {
                write();
                return true;
            }
            catch (IOException e) { why = e.Message; }
            catch (UnauthorizedAccessException e) { why = e.Message; }
            catch (System.ComponentModel.Win32Exception e) { why = e.Message; }
            Log.Error("dziennik: " + why);
            Owed = true;
            return false;
        }

        static bool Full()
        {
            lock (Gate) if (kept != null) return kept.Length >= MostBytes;
            FileInfo now = new FileInfo(File_);
            return now.Exists && now.Length >= MostBytes;
        }

        /// <summary>The older half goes when the file is full.</summary>
        static void Shorten()
        {
            if (!Full()) return;
            Leave();
            byte[] all = File.ReadAllBytes(File_);
            int from = Array.IndexOf(all, (byte)'\n', all.Length / 2) + 1;
            string tmp = File_ + ".new";
            using (FileStream f = new FileStream(tmp, FileMode.Create, FileAccess.Write, FileShare.None))
            {
                f.Write(all, from, all.Length - from);
                f.Flush(true);
            }
            if (!Native.MoveFileEx(tmp, File_, Native.MOVEFILE_REPLACE_EXISTING | Native.MOVEFILE_WRITE_THROUGH)) throw new System.ComponentModel.Win32Exception();
        }

        /// <summary>Whole lines, the oldest first.</summary>
        public static List<string> Read()
        {
            List<string> all = new List<string>();
            if (!File.Exists(File_)) return all;
            using (FileStream f = new FileStream(File_, FileMode.Open, FileAccess.Read, FileShare.ReadWrite | FileShare.Delete))
            using (StreamReader r = new StreamReader(f, new UTF8Encoding(false)))
                for (string line; (line = r.ReadLine()) != null; )
                    if (line.StartsWith("{", StringComparison.Ordinal) && line.EndsWith("}", StringComparison.Ordinal)) all.Add(line);
            return all;
        }

        /// <summary>
        /// For rs-setup, when the folder of the journal stays although the quarantine is empty: these lines are names of files,
        /// and nothing needs them any more. false = something stayed.
        /// </summary>
        public static bool Forget()
        {
            if (Folders.DistrustAt(Places.Data) != null || Folders.DistrustAt(Places.Journal) != null) return true;
            bool all = true;
            foreach (string f in new[] { File_, File_ + ".new", Places.Journal + "\\quarantine.lock" })
            {
                try { File.Delete(f); }
                catch (IOException e) { Log.Warn("dziennik: " + e.Message); all = false; }
                catch (UnauthorizedAccessException e) { Log.Warn("dziennik: " + e.Message); all = false; }
            }
            return all;
        }

        /// <summary>What the lines say was moved, restored or removed whole, as `Mark` names it.</summary>
        public static HashSet<string> Done(List<string> lines)
        {
            HashSet<string> done = new HashSet<string>();
            foreach (string line in lines)
            {
                Dictionary<string, object> o;
                try { o = Json.ParseObject(line); }
                catch (FormatException) { continue; }
                if (Json.Bool(o, "ok", false)) done.Add(Mark(Json.Str(o, "what"), Json.Str(o, "item")));
            }
            return done;
        }

        /// <summary>The numbers of things that should lie in the quarantine now, on whatever disk: letters change, and they came and did not leave.</summary>
        public static HashSet<string> Kept()
        {
            List<string> lines = Read();
            HashSet<string> done = Done(lines), kept = new HashSet<string>();
            foreach (string line in lines)
            {
                Dictionary<string, object> o;
                try { o = Json.ParseObject(line); }
                catch (FormatException) { continue; }
                string id = Json.Str(o, "item");
                if (id != null && Json.Str(o, "what") == Moved && !done.Contains(Mark(Restored, id)) && !done.Contains(Mark(Purged, id))) kept.Add(id);
            }
            return kept;
        }

        public static string Mark(string what, string item) { return what + " " + item; }
    }
}
