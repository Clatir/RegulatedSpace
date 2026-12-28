// The changes made in the system (docs/kontrakty.md 5): each in a file of its own in `journal\changes`, with the whole value
// before and after, on the disk before the system is touched. The service writes them, and rs-admin for those Windows has to
// consent to. Only administrators can open the folder, so what is in it is ours.
using System;
using System.Collections.Generic;
using System.ComponentModel;
using System.IO;
using System.Text;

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
        /// <summary>Not kept: why this place could not be read just now.</summary>
        public string Trouble;

        public bool OfUser { get { return Kind == Value && Place != RawKey.Machine; } }
    }

    public sealed class ChangeRecord
    {
        public string Id, Account, What, Target, Name, Summary, State;
        /// <summary>The sentence for when only the first part got through: a program delayed without its task is switched off.</summary>
        public string FirstPartSummary;
        public long At, TouchedAt;
        /// <summary>0 = not delayed.</summary>
        public int Delay;
        /// <summary>Done and undone only by rs-admin, with Windows' consent.</summary>
        public bool Consent;
        /// <summary>The ticket that waits for the consent; null = none.</summary>
        public string Ticket;
        public List<ChangePart> Parts = new List<ChangePart>();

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
            return new JObj().Set("id", Id).Set("at", At).Set("what", What).Set("target", Target).Set("name", Name).Set("summary", Summary)
                .Set("delayMinutes", Delay == 0 ? null : (object)Delay).Set("state", state);
        }
    }

    public static class ChangeJournal
    {
        /// <summary>Finished changes kept for reading; those in force are never dropped.</summary>
        const int KeptFinished = 300;

        static string Folder { get { return Places.Journal + "\\changes"; } }
        static string PathOf(string id) { return Folder + "\\" + id + ".json"; }

        public static void Save(ChangeRecord r)
        {
            r.TouchedAt = Tickets.NowMs();
            List<object> parts = new List<object>();
            foreach (ChangePart p in r.Parts)
                parts.Add(new JObj().Set("kind", p.Kind).Set("place", p.Place).Set("key", p.Key).Set("name", p.Name).Set("before", p.Before).Set("after", p.After));
            JObj o = new JObj().Set("id", r.Id).Set("at", r.At).Set("touchedAt", r.TouchedAt).Set("account", r.Account).Set("what", r.What).Set("target", r.Target)
                .Set("name", r.Name).Set("summary", r.Summary).Set("firstPartSummary", r.FirstPartSummary).Set("delay", r.Delay).Set("state", r.State)
                .Set("consent", r.Consent).Set("ticket", r.Ticket).Set("parts", parts);
            byte[] b = Lines.Bytes(Json.Write(o));
            Directory.CreateDirectory(Folder);
            string tmp = Folder + "\\" + r.Id + ".new";
            using (FileStream f = new FileStream(tmp, FileMode.Create, FileAccess.Write, FileShare.None, 4096, FileOptions.WriteThrough))
            {
                f.Write(b, 0, b.Length);
                f.Flush(true);
            }
            if (!Native.MoveFileEx(tmp, PathOf(r.Id), Native.MOVEFILE_REPLACE_EXISTING | Native.MOVEFILE_WRITE_THROUGH)) throw new Win32Exception();
        }

        static ChangeRecord Parse(string text)
        {
            Dictionary<string, object> o = Json.ParseObject(text);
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
            r.Consent = Json.Bool(o, "consent", false);
            r.Ticket = Json.Str(o, "ticket");
            object parts;
            List<object> list = o.TryGetValue("parts", out parts) ? parts as List<object> : null;
            if (r.Id == null || r.Target == null || r.State == null || list == null || list.Count == 0) throw new FormatException("wpis zmiany");
            foreach (object x in list)
            {
                Dictionary<string, object> p = x as Dictionary<string, object>;
                ChangePart part = new ChangePart();
                part.Kind = Json.Str(p, "kind");
                part.Place = Json.Str(p, "place");
                part.Key = Json.Str(p, "key");
                part.Name = Json.Str(p, "name");
                part.Before = Json.Str(p, "before");
                part.After = Json.Str(p, "after");
                if (part.Kind == null || part.Key == null) throw new FormatException("część zmiany");
                r.Parts.Add(part);
            }
            return r;
        }

        /// <summary>null = there is no such change.</summary>
        public static ChangeRecord Load(string id)
        {
            if (!Tickets.ValidId(id) || !File.Exists(PathOf(id))) return null;
            return Parse(File.ReadAllText(PathOf(id), new UTF8Encoding(false, true)));
        }

        /// <summary>All that can be read, the newest first; one broken file does not hide the others.</summary>
        public static List<ChangeRecord> All()
        {
            List<ChangeRecord> all = new List<ChangeRecord>();
            if (!Directory.Exists(Folder)) return all;
            foreach (string f in Directory.GetFiles(Folder, "*.json"))
            {
                try
                {
                    ChangeRecord r = Load(Path.GetFileNameWithoutExtension(f));
                    if (r != null) all.Add(r);
                }
                catch (FormatException e) { Log.Error("dziennik zmian, " + Path.GetFileName(f) + ": " + e.Message); }
                catch (DecoderFallbackException e) { Log.Error("dziennik zmian, " + Path.GetFileName(f) + ": " + e.Message); }
                catch (IOException e) { Log.Error("dziennik zmian, " + Path.GetFileName(f) + ": " + e.Message); }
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
            try { File.Delete(PathOf(id)); }
            catch (IOException e) { Log.Warn("dziennik zmian: " + e.Message); }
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
