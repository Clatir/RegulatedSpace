// The changes made in the system (docs/kontrakty.md 5): each in a file of its own in `journal\changes`, with the whole value
// before and after, on the disk before the system is touched. The service writes them, and rs-admin for those Windows has to
// consent to. Each is signed (Signature): what is put back is only what this helper has taken away.
using System;
using System.Collections.Generic;
using System.ComponentModel;
using System.IO;
using System.Text;
using System.Threading;
using Microsoft.Win32.SafeHandles;

namespace RegulatedSpace
{
    public static class ChangeState
    {
        /// <summary>Prepared, nothing touched: waits for Windows' consent.</summary>
        public const string Waiting = "waiting";
        /// <summary>The system is being changed; found at the start of the service, it was interrupted.</summary>
        public const string Pending = "pending";
        public const string Undoing = "undoing";
        public const string Active = "active";
        public const string Undone = "undone";
        public const string Elsewhere = "changed-elsewhere";

        public static bool Known(string s) { return s == Waiting || s == Pending || s == Undoing || s == Active || s == Undone || s == Elsewhere; }
    }

    /// <summary>One place in the system. Before and After: null = there was or is nothing.</summary>
    public sealed class ChangePart
    {
        /// <summary>A value of the registry · a task switched off · a task this program made · the start of a service.</summary>
        public const string Value = "value", Switch = "switch", Task = "task", Service = "service";

        public string Kind;
        /// <summary>RawKey's place, for a value.</summary>
        public string Place;
        /// <summary>The key of the registry, the path of the task or the name of the service.</summary>
        public string Key;
        public string Name;
        public string Before, After;
        /// <summary>Of a service: it was running before the change, so „Cofnij” starts it.</summary>
        public bool Running;
        /// <summary>Not kept: what Parts.Compare has found there.</summary>
        public string Found;

        public bool OfUser { get { return Kind == Value && Place != RawKey.Machine; } }
    }

    public sealed class ChangeRecord
    {
        public string Id, Account, What, Target, Name, Summary, State;
        /// <summary>What the system showed the last time somebody asked about a change in force, when it was something else; null = still in force.</summary>
        public string Seen;
        /// <summary>Of a delayed start: the command of the entry as it was written, and the file its task opens.</summary>
        public string Written, Program;
        /// <summary>The sentence for when only the first part got through: a program delayed without its task is switched off.</summary>
        public string FirstPartSummary;
        public long At, TouchedAt;
        /// <summary>0 = not delayed.</summary>
        public int Delay;
        /// <summary>Done and undone only by rs-admin, with Windows' consent.</summary>
        public bool Consent;
        /// <summary>The ticket that waits for the consent; null = none.</summary>
        public string Ticket;
        /// <summary>Of a service: it is also stopped at once.</summary>
        public bool StopNow;
        /// <summary>
        /// What did not work beside the change itself: a service that goes on running, or one „Cofnij” could not start. True as
        /// long as the service runs in the process NotePid; 0 = as long as it does not run.
        /// </summary>
        public string Note;
        public long NotePid;
        public List<ChangePart> Parts = new List<ChangePart>();
        /// <summary>Not kept: what to know about it before „Cofnij”, a sentence. null = nothing.</summary>
        public string Trouble;
        /// <summary>Not kept: only the task is left of a delay, because the program was switched on again elsewhere.</summary>
        public bool OnlyTask;

        public bool OfUser
        {
            get
            {
                foreach (ChangePart p in Parts) if (p.OfUser) return true;
                return false;
            }
        }

        /// <summary>`Change` of src/shared/slow.ts.</summary>
        public JObj ToJson(string state)
        {
            JObj o = new JObj().Set("id", Id).Set("at", At).Set("what", What).Set("target", Target).Set("name", Name).Set("summary", Summary)
                .Set("delayMinutes", Delay == 0 ? null : (object)Delay).Set("state", state);
            return Trouble == null ? o : o.Set("trouble", Trouble);
        }
    }

    public static class ChangeJournal
    {
        /// <summary>Finished changes kept for reading; those in force are never dropped.</summary>
        const int KeptFinished = 300;
        const string Paper = "changes", Unreadable = "{}";
        const int MaxBytes = 4 * 1024 * 1024, MostUnsigned = 100, Tries = 20;

        public static string Folder { get { return Places.Journal + "\\changes"; } }
        static string PathOf(string id) { return Folder + "\\" + id + ".json"; }

        public static void Save(ChangeRecord r)
        {
            r.TouchedAt = Tickets.NowMs();
            List<object> parts = new List<object>();
            foreach (ChangePart p in r.Parts)
                parts.Add(new JObj().Set("kind", p.Kind).Set("place", p.Place).Set("key", p.Key).Set("name", p.Name).Set("before", p.Before).Set("after", p.After).Set("running", p.Running));
            JObj o = new JObj().Set("id", r.Id).Set("at", r.At).Set("touchedAt", r.TouchedAt).Set("account", r.Account).Set("what", r.What).Set("target", r.Target)
                .Set("name", r.Name).Set("summary", r.Summary).Set("firstPartSummary", r.FirstPartSummary).Set("delay", r.Delay).Set("state", r.State).Set("seen", r.Seen)
                .Set("written", r.Written).Set("program", r.Program).Set("consent", r.Consent).Set("ticket", r.Ticket)
                .Set("stopNow", r.StopNow).Set("note", r.Note).Set("notePid", r.NotePid).Set("parts", parts);
            Write(r.Id, Signature.Seal(Paper, o));
        }

        static void Write(string id, string text)
        {
            byte[] b = Lines.Bytes(text);
            Directory.CreateDirectory(Folder);
            string tmp = Folder + "\\" + id + ".new";
            Patiently(delegate()
            {
                using (FileStream f = new FileStream(tmp, FileMode.Create, FileAccess.Write, FileShare.None, 4096, FileOptions.WriteThrough))
                {
                    f.Write(b, 0, b.Length);
                    f.Flush(true);
                }
                if (!Native.MoveFileEx(tmp, PathOf(id), Native.MOVEFILE_REPLACE_EXISTING | Native.MOVEFILE_WRITE_THROUGH)) throw new Win32Exception();
            });
        }

        /// <summary>An antivirus looks at a new file for a moment, and the service and rs-admin read what the other one writes.</summary>
        static void Patiently(Action work)
        {
            for (int i = 0; ; i++)
            {
                try { work(); return; }
                catch (Exception e)
                {
                    if (i == Tries || !(e is IOException || e is UnauthorizedAccessException || e is Win32Exception)) throw;
                }
                Thread.Sleep(100);
            }
        }

        static string Text(string path)
        {
            string text = null;
            Patiently(delegate()
            {
                using (FileStream f = new FileStream(path, FileMode.Open, FileAccess.Read, FileShare.ReadWrite | FileShare.Delete))
                using (StreamReader r = new StreamReader(f, new UTF8Encoding(false, true))) text = r.ReadToEnd();
            });
            return text;
        }

        static ChangeRecord Parse(string text)
        {
            Dictionary<string, object> o = Signature.Open(Paper, text);
            ChangeRecord r = new ChangeRecord();
            r.Id = Json.Str(o, "id");
            r.At = Json.Long(o, "at", 0);
            r.TouchedAt = Json.Long(o, "touchedAt", 0);
            r.Account = Json.Str(o, "account");
            r.What = Json.Str(o, "what");
            r.Target = Json.Str(o, "target");
            r.Name = Json.Str(o, "name");
            r.Summary = Json.Str(o, "summary");
            r.FirstPartSummary = Json.Str(o, "firstPartSummary");
            r.Delay = (int)Json.Long(o, "delay", 0);
            r.State = Json.Str(o, "state");
            r.Seen = Json.Str(o, "seen");
            r.Written = Json.Str(o, "written");
            r.Program = Json.Str(o, "program");
            r.Consent = Json.Bool(o, "consent", false);
            r.Ticket = Json.Str(o, "ticket");
            r.StopNow = Json.Bool(o, "stopNow", false);
            r.Note = Json.Str(o, "note");
            r.NotePid = Json.Long(o, "notePid", 0);
            object parts;
            List<object> list = o.TryGetValue("parts", out parts) ? parts as List<object> : null;
            if (r.Id == null || r.Target == null || !ChangeState.Known(r.State) || list == null || list.Count == 0) throw new FormatException("wpis zmiany");
            foreach (object x in list)
            {
                Dictionary<string, object> p = x as Dictionary<string, object>;
                if (p == null) throw new FormatException("część zmiany");
                ChangePart part = new ChangePart();
                part.Kind = Json.Str(p, "kind");
                part.Place = Json.Str(p, "place");
                part.Key = Json.Str(p, "key");
                part.Name = Json.Str(p, "name");
                part.Before = Json.Str(p, "before");
                part.After = Json.Str(p, "after");
                part.Running = Json.Bool(p, "running", false);
                if (part.Kind == null || part.Key == null) throw new FormatException("część zmiany");
                r.Parts.Add(part);
            }
            return r;
        }

        /// <summary>null = there is no such change.</summary>
        public static ChangeRecord Load(string id)
        {
            if (!Tickets.ValidId(id) || !File.Exists(PathOf(id))) return null;
            ChangeRecord r = Parse(Text(PathOf(id)));
            if (r.Id != id) throw new FormatException("wpis innej zmiany");
            return r;
        }

        public static List<ChangeRecord> All()
        {
            int unreadable;
            return All(out unreadable);
        }

        /// <summary>All that can be read, the newest first, and the number of those that cannot: one broken file does not hide the others.</summary>
        public static List<ChangeRecord> All(out int unreadable)
        {
            unreadable = 0;
            List<ChangeRecord> all = new List<ChangeRecord>();
            if (!Directory.Exists(Folder)) return all;
            foreach (string f in Directory.GetFiles(Folder, "*.json"))
            {
                try
                {
                    ChangeRecord r = Load(Path.GetFileNameWithoutExtension(f));
                    if (r != null) all.Add(r);
                    else if (File.Exists(f)) throw new FormatException("obca nazwa pliku");
                }
                catch (Exception e)
                {
                    unreadable++;
                    Log.Error("dziennik zmian, " + Path.GetFileName(f) + ": " + e.Message);
                }
            }
            all.Sort(delegate(ChangeRecord a, ChangeRecord b) { return b.At.CompareTo(a.At); });
            return all;
        }

        public static ChangeRecord ByTicket(string ticket)
        {
            foreach (ChangeRecord r in All()) if (r.Ticket == ticket) return r;
            return null;
        }

        public static void Drop(string id)
        {
            try { Patiently(delegate() { File.Delete(PathOf(id)); }); }
            catch (IOException e) { Log.Warn("dziennik zmian: " + e.Message); }
            catch (UnauthorizedAccessException e) { Log.Warn("dziennik zmian: " + e.Message); }
        }

        /// <summary>
        /// rs-setup: the entries of a journal it had to set aside (SetupNotes). The signed ones are copied; one with a bad
        /// signature leaves an unreadable entry behind, so that changes.list says it. false = something could not be read or
        /// written just now, so the next setup has to try again. Whoever could write there may still be at it: nothing is opened
        /// by its path, no link is followed and nobody is waited for longer than two seconds in all.
        /// </summary>
        public static bool TakeOver(string journal)
        {
            try
            {
                for (int i = 0; ; i++)
                {
                    int left = TakeWhatCan(journal);
                    if (left == 0) return true;
                    if (i == Tries) { Log.Error("dziennik zmian, " + journal + ": nieodczytane wpisy: " + left); return false; }
                    Thread.Sleep(100);
                }
            }
            catch (Exception e)
            {
                Log.Error("dziennik zmian, " + journal + ": " + e.Message);
                return false;
            }
        }

        /// <summary>The answer: how many could not be read.</summary>
        static int TakeWhatCan(string journal)
        {
            const uint options = NtFile.FILE_OPEN_FOR_BACKUP_INTENT | NtFile.FILE_COMPLETE_IF_OPLOCKED;
            int left = 0, unsigned = 0;
            using (SafeFileHandle top = Native.CreateFile(Places.ProgramData, Native.FILE_READ_ATTRIBUTES | Native.FILE_TRAVERSE, Native.SHARE_ALL, IntPtr.Zero, Native.OPEN_EXISTING, Native.FILE_FLAG_BACKUP_SEMANTICS, IntPtr.Zero))
            {
                if (top.IsInvalid) throw new Win32Exception();
                SafeFileHandle folder;
                int status = NtFile.Open(top, journal + "\\changes", Native.FILE_READ_DATA | Native.FILE_READ_ATTRIBUTES | Native.FILE_TRAVERSE, NtFile.FILE_OPEN, NtFile.FILE_DIRECTORY_FILE | options, Native.SHARE_ALL, null, out folder);
                // A link in its place: whatever it leads to was never the journal.
                if (status == NtFile.STATUS_OBJECT_NAME_NOT_FOUND || status == NtFile.STATUS_OBJECT_PATH_NOT_FOUND || status == NtFile.STATUS_REPARSE_POINT_ENCOUNTERED || status == NtFile.STATUS_NOT_A_DIRECTORY) return 0;
                if (status < 0) return 1;
                using (folder)
                    foreach (string name in NtFile.Names(folder))
                    {
                        string id = Path.GetFileNameWithoutExtension(name), text = null;
                        // One that is there already may have changed since it was taken.
                        if (name != id + ".json" || !Tickets.ValidId(id) || File.Exists(PathOf(id))) continue;
                        SafeFileHandle h;
                        status = NtFile.Open(folder, name, Native.FILE_READ_DATA | Native.FILE_READ_ATTRIBUTES, NtFile.FILE_OPEN, NtFile.FILE_NON_DIRECTORY_FILE | options, Native.SHARE_ALL, null, out h);
                        if (status == NtFile.STATUS_REPARSE_POINT_ENCOUNTERED) continue;
                        if (status < 0) { left++; continue; }
                        try
                        {
                            using (FileStream f = new FileStream(h, FileAccess.Read, 4096, false))
                            using (StreamReader r = new StreamReader(f, new UTF8Encoding(false, true)))
                            {
                                if (f.Length > MaxBytes) throw new FormatException("za duży plik");
                                text = r.ReadToEnd().TrimEnd('\n');
                            }
                            Signature.Open(Paper, text);
                        }
                        catch (IOException) { left++; continue; }
                        // Not text, or not signed by this helper.
                        catch (Exception e)
                        {
                            Log.Error("dziennik zmian, " + name + ": " + e.Message);
                            if (++unsigned > MostUnsigned) continue;
                            text = Unreadable;
                        }
                        Write(id, text);
                    }
            }
            return left;
        }

        /// <summary>
        /// Before the helper goes: how many changes are in force, as changes.list last had them; −1 = there are entries nobody can
        /// read, and each may be one. The system is not asked again: a user's registry is open only to that user. An interrupted
        /// change may have got through, so it counts.
        /// </summary>
        public static int InForce()
        {
            int unreadable, n = 0;
            foreach (ChangeRecord r in All(out unreadable))
                if ((r.State == ChangeState.Active && r.Seen == null) || r.State == ChangeState.Pending || r.State == ChangeState.Undoing) n++;
            return unreadable > 0 ? -1 : n;
        }

        /// <summary>At the start of the service: consents nobody gave in time and the oldest finished changes.</summary>
        public static void Tidy()
        {
            int finished = 0;
            foreach (ChangeRecord r in All())
            {
                long age = Tickets.NowMs() - r.TouchedAt;
                if (r.State == ChangeState.Waiting && (age < 0 || age > Tickets.ValidMs)) Drop(r.Id);
                else if ((r.State == ChangeState.Undone || r.State == ChangeState.Elsewhere) && ++finished > KeptFinished) Drop(r.Id);
            }
        }
    }
}
