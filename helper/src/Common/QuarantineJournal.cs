// What the quarantine did, one line of JSON per thing, in `journal\operations.jsonl`: written after the fact and only added
// to. A line cut off by a loss of power is skipped by the reader, and the entry of the quarantine still says what happened.
using System;
using System.Collections.Generic;
using System.IO;
using System.Text;
using System.Threading;

namespace RegulatedSpace
{
    /// <summary>One operation at a time, also between the service and rs-admin: Windows gives the lock back when a program dies.</summary>
    public sealed class QuarantineLock : IDisposable
    {
        FileStream file;

        QuarantineLock(FileStream file) { this.file = file; }

        /// <summary>null = somebody else holds it for longer than this.</summary>
        public static QuarantineLock Take(int waitMs)
        {
            const int step = 100, sharingViolation = unchecked((int)0x80070020);
            for (int waited = 0; ; waited += step)
            {
                try { return new QuarantineLock(new FileStream(Places.Journal + "\\quarantine.lock", FileMode.OpenOrCreate, FileAccess.ReadWrite, FileShare.None)); }
                catch (IOException e) { if (System.Runtime.InteropServices.Marshal.GetHRForException(e) != sharingViolation) throw; }
                if (waited >= waitMs) return null;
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

        static string Sentence(string what, bool ok, string name)
        {
            switch (what)
            {
                case Moved: return "Przeniesiono do kwarantanny: " + name;
                case Restored: return "Przywrócono z kwarantanny: " + name;
                default: return ok ? "Usunięto trwale: " + name : "Usunięto tylko część, reszta została w kwarantannie: " + name;
            }
        }

        /// <summary>`path` = where the thing was, or for a restoring, where it is now. The caller holds the lock.</summary>
        public static void Add(string what, string item, string path, long files, long bytes, bool ok, long atMs)
        {
            JObj line = new JObj().Set("id", Guid.NewGuid().ToString("N")).Set("at", atMs).Set("what", what).Set("summary", Sentence(what, ok, path.Substring(path.LastIndexOf('\\') + 1)))
                .Set("path", path).Set("files", files).Set("bytes", bytes).Set("ok", ok).Set("item", item);
            byte[] b = Lines.Bytes(Json.Write(line));
            Shorten();
            using (FileStream f = new FileStream(File_, FileMode.OpenOrCreate, FileAccess.ReadWrite, FileShare.Read))
            {
                if (f.Length > 0)
                {
                    // The last line was cut off: ours must not become its end.
                    f.Seek(-1, SeekOrigin.End);
                    if (f.ReadByte() != '\n') f.WriteByte((byte)'\n');
                }
                f.Write(b, 0, b.Length);
                f.Flush(true);
            }
        }

        /// <summary>
        /// false = the journal could not be written (a full disk). The operation is done all the same; the entry of the
        /// quarantine stays as it is, and the next run writes the line from it (QuarantineReconcile).
        /// </summary>
        public static bool TryAdd(string what, string item, string path, long files, long bytes, bool ok, long atMs)
        {
            try
            {
                Add(what, item, path, files, bytes, ok, atMs);
                return true;
            }
            catch (IOException e) { Log.Error("dziennik: " + e.Message); }
            catch (UnauthorizedAccessException e) { Log.Error("dziennik: " + e.Message); }
            catch (System.ComponentModel.Win32Exception e) { Log.Error("dziennik: " + e.Message); }
            return false;
        }

        /// <summary>The older half goes when the file is full.</summary>
        static void Shorten()
        {
            FileInfo now = new FileInfo(File_);
            if (!now.Exists || now.Length < MostBytes) return;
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

        /// <summary>The numbers of things that should lie in the quarantine of this disk now: they came and did not leave.</summary>
        public static HashSet<string> Kept(string letter)
        {
            List<string> lines = Read();
            HashSet<string> done = Done(lines), kept = new HashSet<string>();
            foreach (string line in lines)
            {
                Dictionary<string, object> o;
                try { o = Json.ParseObject(line); }
                catch (FormatException) { continue; }
                string id = Json.Str(o, "item"), path = Json.Str(o, "path");
                if (id == null || path == null || Json.Str(o, "what") != Moved || !path.StartsWith(letter + ":", StringComparison.OrdinalIgnoreCase)) continue;
                if (!done.Contains(Mark(Restored, id)) && !done.Contains(Mark(Purged, id))) kept.Add(id);
            }
            return kept;
        }

        public static string Mark(string what, string item) { return what + " " + item; }
    }
}
