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

        QuarantineLock(FileStream file, bool mark)
        {
            this.file = file;
            if (!mark) return;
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
        public static QuarantineLock Take(int waitMs, Func<bool> enough) { return Take(waitMs, enough, true); }

        /// <summary>
        /// For a line of the journal about something else than the quarantine: its things are not touched, so the next one who takes the
        /// lock has nothing to go through because of this.
        /// </summary>
        public static QuarantineLock ForJournal(int waitMs) { return Take(waitMs, null, false); }

        static QuarantineLock Take(int waitMs, Func<bool> enough, bool mark)
        {
            // Without a buffer: a mark that could not be written would wait in it, and fail once more when the lock is given back.
            const int step = 100, unbuffered = 1, sharingViolation = unchecked((int)0x80070020);
            for (int waited = 0; ; waited += step)
            {
                try { return new QuarantineLock(new FileStream(Places.Journal + "\\quarantine.lock", FileMode.OpenOrCreate, FileAccess.ReadWrite, FileShare.None, unbuffered), mark); }
                catch (IOException e) { if (System.Runtime.InteropServices.Marshal.GetHRForException(e) != sharingViolation) throw; }
                if (waited >= waitMs || (enough != null && enough())) return null;
                Thread.Sleep(step);
            }
        }

        public void Dispose() { file.Dispose(); }
    }

    public static class QuarantineJournal
    {
        public const string Moved = QuarantineTold.Moved, Restored = QuarantineTold.Restored, Purged = QuarantineTold.Purged;
        const string Clean = "czyszczenie";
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

        /// <summary>
        /// What was done on the disk of this entry is there for good, so a line on another disk (`On`) may tell of it; `mark` = a small
        /// file of the entry, for the wait. false = it may not be, and QuarantineReconcile writes the line later.
        /// </summary>
        public static bool Settled(QuarantineEntry e, string mark) { return Settled(delegate() { QuarantineFile.Settle(e.Folder, mark); }); }

        /// <summary>The same with any other wait for that disk.</summary>
        public static bool Settled(Action wait)
        {
            return Tried(delegate()
            {
                QuarantinePoints.Asked("journal.settle");
                wait();
            });
        }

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

        static string Sentence(string what, string path)
        {
            string name = NameOf(path);
            switch (what)
            {
                case Moved: return "Przeniesiono do kwarantanny: " + name;
                case Restored: return "Przywrócono z kwarantanny: " + name;
                default: return "Usunięto trwale: " + name;
            }
        }

        static string PartlySentence(QuarantineSum gone, string path)
        {
            string what = gone == null ? "Usuwanie przerwane i nie wiadomo, ile zniknęło, reszta została w kwarantannie: " : gone.Nothing ? "Nie usunięto żadnego pliku, rzecz została w kwarantannie: "
                : gone.OnlyNames ? "Zniknęły nazwy plików, które mogą mieć jeszcze inne, więc nie wiadomo, ile miejsca się zwolniło. Reszta została w kwarantannie: " : "Usunięto tylko część, reszta została w kwarantannie: ";
            return what + NameOf(path);
        }

        static string NameOf(string path) { return path.Substring(path.LastIndexOf('\\') + 1); }

        /// <summary>A line with what every line has; `sum` null = nobody knows how much it was.</summary>
        static JObj Line(string what, string summary, string item, string path, QuarantineSum sum, bool ok, long atMs)
        {
            JObj line = (sum ?? new QuarantineSum(0, 0, 0)).Into(new JObj().Set("id", Guid.NewGuid().ToString("N")).Set("at", atMs).Set("what", what).Set("summary", summary).Set("path", path)).Set("ok", ok);
            if (item != null) line.Set("item", item);
            return sum == null ? line.Set("stayed", null) : line;
        }

        /// <summary>
        /// `path` = where the thing was, or for a restoring, where it is now. `movedAtMs`: of a removal, when the thing had come; the line
        /// of that move may be far back or gone by now. 0 = not said.
        /// </summary>
        static JObj Whole(string what, string item, string path, QuarantineSum sum, long atMs, long movedAtMs)
        {
            JObj line = Line(what, Sentence(what, path), item, path, sum, true, atMs);
            return movedAtMs > 0 ? line.Set("movedAt", movedAtMs) : line;
        }

        /// <summary>Returns the number of the line, which is on the disk only after `Lasting`. The caller holds the lock.</summary>
        static long Add(System.Collections.IDictionary line)
        {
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
        public static bool TryAdd(string what, string item, string path, QuarantineSum sum, long atMs, long movedAtMs)
        {
            return TryAdd(Whole(what, item, path, sum, atMs, movedAtMs));
        }

        /// <summary>A removal broken off in the middle: how much is gone and how much stayed, both or none of them known.</summary>
        public static bool TryAddPartly(string item, string path, QuarantineSum gone, QuarantineSum left)
        {
            if (left == null) gone = null;
            JObj line = Line(Purged, PartlySentence(gone, path), item, path, gone, false, Tickets.NowMs());
            if (gone != null && gone.OnlyNames) line.Set("names", gone.Names);
            return TryAdd(gone == null ? line : line.Set("stayed", left.Whole(new JObj())));
        }

        /// <summary>The line of a cleaning, which is about no thing of the quarantine and about no path. `bytes` null = nobody knows how much it won, which is not the same as 0.</summary>
        public static JObj Cleaned(string summary, long? bytes, bool ok)
        {
            JObj line = Line(Clean, summary, null, null, new QuarantineSum(0, bytes ?? 0, 0), ok, Tickets.NowMs());
            return bytes == null ? line.Set("unsized", true) : line;
        }

        /// <summary>
        /// A whole line as `Cleaned` made it; on the disk when this returns true. It waits in a file of its own until then (CleanJournal), so
        /// the quarantine owes nothing for it.
        /// </summary>
        public static bool TryAddCleaned(System.Collections.IDictionary line)
        {
            return Written(delegate()
            {
                QuarantinePoints.Asked("journal.clean");
                Lasting(Add(line));
            });
        }

        static bool TryAdd(JObj line) { return Tried(delegate() { Lasting(Add(line)); }); }

        /// <summary>
        /// A line about a thing that has come, one of many: on the disk only after `Save`. A loss of power before it takes the line
        /// away and not the entry, and QuarantineReconcile writes it from there.
        /// </summary>
        public static bool TryAddMoved(QuarantineMeta m, string path)
        {
            return Tried(delegate() { Add(Whole(Moved, m.Id, path, QuarantineSum.Came(m), m.MovedAtMs, 0)); });
        }

        /// <summary>The same for a thing of a group that is back in its place; `path` = where it is now.</summary>
        public static bool TryAddRestored(string item, string path, QuarantineSum sum)
        {
            return Tried(delegate()
            {
                QuarantinePoints.Asked("journal.restored");
                Add(Whole(Restored, item, path, sum, Tickets.NowMs(), 0));
            });
        }

        /// <summary>The same for a thing that is gone for good, all of it: its entry has to stay until `Save`.</summary>
        public static bool TryAddPurged(string item, string path, QuarantineSum sum, long movedAtMs)
        {
            return Tried(delegate() { Add(Whole(Purged, item, path, sum, Tickets.NowMs(), movedAtMs)); });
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
            bool done = Written(write);
            if (!done) Owed = true;
            return done;
        }

        static bool Written(Action write)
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
            return false;
        }

        static bool Full()
        {
            lock (Gate) if (kept != null) return kept.Length >= MostBytes;
            FileInfo now = new FileInfo(File_);
            return now.Exists && now.Length >= MostBytes;
        }

        /// <summary>The older half goes when the file is full, and the first line says so (QuarantineCut).</summary>
        static void Shorten()
        {
            if (!Full()) return;
            Leave();
            byte[] half = QuarantineCut.Half(File.ReadAllBytes(File_), Tickets.NowMs());
            string tmp = File_ + ".new";
            using (FileStream f = new FileStream(tmp, FileMode.Create, FileAccess.Write, FileShare.None))
            {
                f.Write(half, 0, half.Length);
                f.Flush(true);
            }
            if (!Native.MoveFileEx(tmp, File_, Native.MOVEFILE_REPLACE_EXISTING | Native.MOVEFILE_WRITE_THROUGH)) throw new System.ComponentModel.Win32Exception();
        }

        /// <summary>Whole lines, the oldest first; the very first one can be that of QuarantineCut.</summary>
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
    }
}
