// Moves one thing into the quarantine and back (docs/kontrakty.md 6). Always the thing behind the handle that was checked,
// always within one disk, and always with one rename, so a cut-off at any moment leaves it at one of the two places.
using System;
using System.Collections.Generic;
using System.ComponentModel;
using System.IO;
using System.Runtime.InteropServices;
using System.Security.AccessControl;
using System.Threading;
using Microsoft.Win32.SafeHandles;

namespace RegulatedSpace
{
    /// <summary>What the window believes about the thing, from its scan.</summary>
    public sealed class QuarantineWish
    {
        public string Path;
        public long Reference, Bytes, Files;
        /// <summary>From `files.measure`: the thing must not have changed since; null = the numbers are enough.</summary>
        public string Stamp;
    }

    /// <summary>Where a thing goes back to without asking whether the client could put it there.</summary>
    public sealed class QuarantineWayBack
    {
        /// <summary>`Path`: with the name it gets, as Windows was asked about it. `Meta`: QuarantineMeta.HashOf the description it was made of.</summary>
        public string Id, Path, Meta;
    }

    public sealed partial class QuarantineMover : IDisposable
    {
        const int WaitMs = 100, Attempts = 10, MostNames = 1000;

        /// <summary>
        /// How long one command waits for things that other programs have open: a second for each, as an antivirus looks for a moment. After
        /// some that were really in use the next ones get less, or the files of a running browser would hold the command for minutes.
        /// </summary>
        sealed class Patience
        {
            const int Enough = 5, Short = 2;
            int lost;
            public int Tries { get { return Thread.VolatileRead(ref lost) < Enough ? Attempts : Short; } }
            public void Lost() { Interlocked.Increment(ref lost); }
        }

        /// <summary>
        /// So many things may be between their rename and the word on the disk that says how it ended, a seal or a line of the
        /// journal: a loss of power leaves no more than these for the next start to settle (T616), however many threads there are.
        /// </summary>
        static readonly SemaphoreSlim Middle = new SemaphoreSlim(8);
        /// <summary>As QuarantineStore.Turn, for the folders things come from and go back to.</summary>
        static readonly SleepingLock Turn = new SleepingLock();
        /// <summary>This one is there. A mover works for one thread at a time.</summary>
        bool middle;

        /// <summary>Once for a thing, also when it has come and goes back at once.</summary>
        void EnterMiddle()
        {
            if (middle) return;
            Middle.Wait();
            middle = true;
        }

        void LeaveMiddle()
        {
            if (middle) Middle.Release();
            middle = false;
        }

        /// <summary>A folder with more inside is counted alone: all it holds is kept in memory meanwhile.</summary>
        const int MostApart = 1000;
        /// <summary>One at a time: whoever finds a folder of somebody else under the name of the quarantine gives that name to a new one.</summary>
        static readonly object Opening = new object();
        const uint Attributes = Native.FILE_READ_ATTRIBUTES;
        const uint ReadOwnerAndRights = Native.READ_CONTROL;
        const long NumberMask = 0xFFFFFFFFFFFFL, UnixEpoch = 116444736000000000L;

        readonly Config config;
        readonly PathGuard guard;
        readonly QuarantineFacts facts;
        readonly Patience patience;
        /// <summary>`facts` know who uses what as well.</summary>
        bool uses;
        /// <summary>
        /// Each disk is asked once what it is: this object lives for one command, and to ask takes longer than to open a file.
        /// Everything of a thing then happens on the very disk that was asked, also when its letter goes to another one meanwhile.
        /// </summary>
        readonly Dictionary<string, VolumeFacts> disks = new Dictionary<string, VolumeFacts>();
        readonly Dictionary<string, QuarantineVolume> volumes = new Dictionary<string, QuarantineVolume>();
        readonly Dictionary<string, QuarantineStore> stores = new Dictionary<string, QuarantineStore>();
        /// <summary>
        /// For a file with more names that got one of them changed here: its mark after that and the one before. The client may have
        /// asked about the next name with the older one.
        /// </summary>
        readonly Dictionary<string, string> renamed = new Dictionary<string, string>();

        /// <summary>Asked before each file that is counted; what it throws ends that.</summary>
        public Action Going = delegate { };

        public QuarantineMover(Config config) : this(config, QuarantineLook.Closed(config.Owner), new Patience()) { }

        QuarantineMover(Config config, QuarantineFacts facts, Patience patience)
        {
            this.config = config;
            this.facts = facts;
            this.patience = patience;
#if RS_TEST
            guard = new PathGuard(config.Owner, config.TestRoot);
#else
            guard = new PathGuard(config.Owner);
#endif
            guard.Disk = Disk;
        }

        /// <summary>
        /// One more for another thread of the same command, with handles of its own; what this one has learned already is shared.
        /// This one rests meanwhile. Neither may learn more then: `Apart` has done it before.
        /// </summary>
        public QuarantineMover Another()
        {
            QuarantineMover m = new QuarantineMover(config, facts, patience);
            m.uses = uses;
            m.Going = Going;
            foreach (KeyValuePair<string, VolumeFacts> d in disks) m.disks[d.Key] = d.Value;
            return m;
        }

        public void Dispose()
        {
            foreach (QuarantineVolume v in volumes.Values) v.Dispose();
            foreach (QuarantineStore s in stores.Values) s.Dispose();
        }

        static Refusal No(string why) { return new Refusal(Codes.Refused, why); }
        static Refusal Changed(string why) { return new Refusal(Codes.Changed, why); }

        QuarantineVolume VolumeOf(VolumeFacts v)
        {
            QuarantineVolume q;
            if (volumes.TryGetValue(v.Letter, out q)) return q;
            volumes[v.Letter] = q = new QuarantineVolume(v);
            q.Going = delegate() { Going(); };
            q.Origin = delegate(string path)
            {
                QuarantineStore s = path.Contains(QuarantineRules.FolderName) ? StoreOf(v, false) : null;
                return s == null ? path : s.Origin(path);
            };
            return q;
        }

        /// <summary>null = this disk has no quarantine, and none is to be made.</summary>
        QuarantineStore StoreOf(VolumeFacts v, bool create)
        {
            QuarantineStore s;
            if (stores.TryGetValue(v.Letter, out s)) return s;
            lock (Opening) s = QuarantineStore.Open(v, config.TestRoot, create);
            if (s != null) stores[v.Letter] = s;
            return s;
        }

        /// <summary>A disk the quarantine does not work on is asked again each time: it may only just have been locked or away.</summary>
        VolumeFacts Disk(string letter)
        {
            VolumeFacts v;
            if (!disks.TryGetValue(letter, out v)) disks[letter] = v = QuarantineStore.NeedVolume(letter);
            return v;
        }

        // ------------------------------------------------------------ looking

        /// <summary>Opens the thing, or refuses for the place it is in.</summary>
        GuardedPath Find(string path, uint access, uint share)
        {
            if (path != null && path.StartsWith("\\\\", StringComparison.Ordinal)) throw No("To adres w sieci albo ścieżka urządzenia. Kwarantanna tam nie działa: podaj ścieżkę z literą dysku tego komputera.");
            if (path != null && path.Length >= 3 && path[1] == ':') Disk(path.Substring(0, 1).ToUpperInvariant());
            return guard.Open(path, access, share, true);
        }

        /// <summary>
        /// Numbers of the thing as `Put` compares them. `leaving` = it is about to go there, so whatever `Put` would refuse for
        /// its place, for what is in it or for who uses it is refused now; otherwise only the rules of the place count.
        /// `rulesOnly` = nothing is counted and nobody looks inside: the agent does that by the share of this computer the thing is on.
        /// </summary>
        public JObj Measure(string path, bool leaving, bool rulesOnly)
        {
            using (GuardedPath g = Find(path, Attributes, Native.SHARE_ALL))
            {
                string why = leaving ? Stays(g, new string[0]) : QuarantineRules.PlaceReason(g.Path, facts);
                if (why != null) throw No(why);
                if (leaving) Parents(g);
                if (rulesOnly) return new JObj().Set("path", path).Set("dir", g.Directory);
                QuarantineContent c = Count(g, leaving);
                return new JObj().Set("path", path).Set("dir", g.Directory).Set("record", g.Reference & NumberMask).Set("seq", g.Reference >> 48 & 0xFFFF).Set("bytes", c.Bytes).Set("files", c.Files).Set("stamp", c.Stamp).Set("newest", (c.NewestDate - UnixEpoch) / 10000);
            }
        }

        /// <summary>The names in the folder of this thing, which itself may be gone. No link is followed and nothing in it is opened.</summary>
        public List<string> Around(string path)
        {
            Going();
            if (path != null && path.StartsWith("\\\\", StringComparison.Ordinal)) throw No("To adres w sieci albo ścieżka urządzenia, a nie dysk tego komputera.");
            using (SafeFileHandle folder = guard.OpenAround(path))
            {
                string why = QuarantineRules.PlaceReason(path, facts);
                if (why != null) throw No(why);
                return QuarantineContent.List(folder).ConvertAll<string>(delegate(FolderItem i) { return i.Name; });
            }
        }

        /// <summary>Why this thing may not go there; null = it may. Who uses what is read once, and only for this.</summary>
        string Stays(GuardedPath g, IList<string> keep)
        {
            Learn();
            return QuarantineRules.Reason(g.Path, g.Directory, facts, keep);
        }

        /// <summary>`Another` shares what this one has learned, so it has to learn before there is one.</summary>
        public void Learn()
        {
            if (!uses) QuarantineLook.Uses(facts, config.Owner);
            uses = true;
        }

        QuarantineContent Count(GuardedPath g, bool rules)
        {
            QuarantineVolume volume = VolumeOf(g.Volume);
            string name = g.Path.Substring(g.Path.LastIndexOf('\\') + 1);
            Func<FolderItem, RecordFacts, string> check = null;
            if (rules)
            {
                RecordFacts top = volume.Facts(g.Reference);
                string why = top == null ? null : QuarantineRules.InsideReason(name, top.Directory, top.Attributes, top.Tag);
                if (why != null) throw No(why);
                check = delegate(FolderItem i, RecordFacts f) { return QuarantineRules.InsideReason(i.Name, f.Directory, f.Attributes, f.Tag); };
            }
            using (SafeFileHandle root = PathGuard.OpenRoot(g.Volume))
            using (SafeFileHandle folder = g.Directory ? Again(root, g) : null)
                return QuarantineContent.Count(folder ?? g.Handle, g.Reference, g.Path.Substring(2), -1, volume, check, 0);
        }

        /// <summary>The same folder opened to be read: its rights may leave Windows out, so this is a handle of its own.</summary>
        static SafeFileHandle Again(SafeFileHandle root, GuardedPath g)
        {
            SafeFileHandle h;
            int status = NtFile.Open(root, g.Path.Substring(3), QuarantineContent.FolderAccess, NtFile.FILE_OPEN, QuarantineContent.FolderOptions, Native.SHARE_ALL, null, out h);
            if (status < 0) throw PathGuard.Failure(status);
            if (QuarantineContent.ReferenceOf(h) == g.Reference) return h;
            h.Dispose();
            throw Changed("Folder zmienił się w trakcie sprawdzania. Spróbuj jeszcze raz.");
        }

        /// <summary>The folders above the thing: their rights for the description, and whether one of them is a repository or in step with a cloud.</summary>
        List<QuarantineParent> Parents(GuardedPath g)
        {
            List<QuarantineParent> all = new List<QuarantineParent>();
            string[] names = g.Path.Substring(3).Split('\\');
            SafeFileHandle at = PathGuard.OpenRoot(g.Volume);
            try
            {
                for (int i = 0; ; i++)
                {
                    QuarantineParent p = new QuarantineParent();
                    p.Name = i == 0 ? "" : names[i - 1];
                    p.Security = Binary(Folders.SecurityOf(at, Folders.OwnerAndDacl | 2));
                    all.Add(p);
                    foreach (string mark in QuarantineRules.Repository) if (Has(at, mark)) throw No(QuarantineRules.RepositoryWhy);
                    if (Array.TrueForAll(QuarantineRules.BareMarks, delegate(string mark) { return Has(at, mark); })) throw No(QuarantineRules.RepositoryWhy);
                    foreach (string mark in QuarantineRules.SyncMarks) if (Has(at, mark)) throw No(QuarantineRules.SyncedWhy);
                    if (i > 0)
                    {
                        RecordFacts f = VolumeOf(g.Volume).Facts(QuarantineContent.ReferenceOf(at));
                        if (f != null && QuarantineRules.Cloud(f.Attributes, f.Tag)) throw No(QuarantineRules.SyncedWhy);
                    }
                    if (i == names.Length - 1) return all;
                    SafeFileHandle next = Step(at, names[i]);
                    at.Dispose();
                    at = next;
                    if (at == null) throw Changed("Folder nad tą rzeczą zmienił się w trakcie sprawdzania.");
                }
            }
            finally { if (at != null) at.Dispose(); }
        }

        /// <summary>The folder `name` in `at`, itself and not what it leads to; null = there is none.</summary>
        static SafeFileHandle Step(SafeFileHandle at, string name) { return Step(at, name, Native.SHARE_ALL); }

        static SafeFileHandle Step(SafeFileHandle at, string name, uint share)
        {
            const uint access = Native.FILE_READ_ATTRIBUTES | Native.READ_CONTROL | Native.FILE_TRAVERSE;
            SafeFileHandle h;
            int status = NtFile.OpenExact(at, name, access, NtFile.FILE_OPEN, QuarantineContent.OpenOptions, share, out h);
            if (status == NtFile.STATUS_OBJECT_NAME_NOT_FOUND) status = NtFile.Open(at, name, access, NtFile.FILE_OPEN, QuarantineContent.OpenOptions, share, null, out h);
            if (status == NtFile.STATUS_OBJECT_NAME_NOT_FOUND) return null;
            if (status < 0) throw PathGuard.Failure(status);
            uint tag;
            uint attributes = Folders.Attributes(h, out tag);
            if ((attributes & Native.ATTR_DIRECTORY) != 0 && !((attributes & Native.ATTR_REPARSE) != 0 && QuarantineRules.Link(tag))) return h;
            h.Dispose();
            throw No((attributes & Native.ATTR_REPARSE) != 0 ? "Na tej ścieżce jest dowiązanie do innego miejsca („" + name + "”)." : "Na tej ścieżce zamiast folderu jest plik („" + name + "”).");
        }

        static bool Has(SafeFileHandle folder, string name)
        {
            SafeFileHandle h;
            int status = NtFile.Open(folder, name, Attributes, NtFile.FILE_OPEN, QuarantineContent.OpenOptions, Native.SHARE_ALL, null, out h);
            if (status >= 0) h.Dispose();
            // Whatever cannot be opened is there as well.
            return status != NtFile.STATUS_OBJECT_NAME_NOT_FOUND;
        }

        static byte[] Binary(RawSecurityDescriptor sd)
        {
            byte[] b = new byte[sd.BinaryLength];
            sd.GetBinaryForm(b, 0);
            return b;
        }

        // ------------------------------------------------------------ there

        /// <summary>
        /// Everything `Put` with a consent would refuse for, without touching the thing: nobody is asked for a consent to something
        /// that would not happen anyway.
        /// </summary>
        public QuarantineContent Check(QuarantineWish wish, IList<string> keep)
        {
            using (GuardedPath seen = Seen(wish, keep))
            {
                LogOf(seen.Volume, true);
                Parents(seen);
                QuarantineContent content = Count(seen, true);
                Agree(content, wish);
                return content;
            }
        }

        /// <summary>DiskLog.Of; null only for a thing that needs no seal.</summary>
        string LogOf(VolumeFacts v, bool needed)
        {
            string log = VolumeOf(v).Log;
            if (log == null && needed) throw No("Na dysku " + v.Letter + ": Windows nie zapisuje zmian w plikach, więc nie dałoby się sprawdzić, czy ta rzecz wraca z kwarantanny nietknięta. Zostaje na miejscu.");
            return log;
        }

        GuardedPath Seen(QuarantineWish wish, IList<string> keep)
        {
            GuardedPath seen = Find(wish.Path, Attributes | ReadOwnerAndRights, Native.SHARE_ALL);
            bool passed = false;
            try
            {
                string why = Stays(seen, keep);
                if (why != null) throw No(why);
                if (seen.Reference != wish.Reference) throw Changed("Pod tą nazwą jest teraz inny plik niż podczas skanu. Zeskanuj dysk jeszcze raz.");
                passed = true;
                return seen;
            }
            finally { if (!passed) seen.Dispose(); }
        }

        void Agree(QuarantineContent content, QuarantineWish wish)
        {
            if (content.Files != wish.Files || content.Bytes != wish.Bytes) throw Changed("Zawartość jest inna niż podczas skanu. Zeskanuj dysk jeszcze raz.");
            if (wish.Stamp != null && Before(content.Stamp) != wish.Stamp) throw Changed("Od ostatniego sprawdzenia coś się tu zmieniło. Nic nie zostało przeniesione.");
        }

        /// <summary>The mark a file had before this very object gave another of its names away.</summary>
        string Before(string stamp)
        {
            string before;
            return renamed.TryGetValue(stamp, out before) ? before : stamp;
        }

        /// <summary>null = Windows has consented to this one.</summary>
        static void NeedRight(GuardedPath g, QuarantineAccess who)
        {
            if (who == null) return;
            using (SafeFileHandle above = Above(g))
                if (!who.MayTake(g.Handle, above)) throw NoRightToTake();
        }

        static Refusal NoRightToTake() { return new Refusal(QuarantineExit.Rights, "To należy do administratora komputera. Przeniesienie wymaga zgody Windowsa."); }
        static Refusal NoRightToPut() { return new Refusal(QuarantineExit.Rights, "W tym miejscu może pisać tylko administrator komputera. Przywrócenie wymaga zgody Windowsa."); }

        /// <summary>The folder the thing lies in; once the thing is claimed, nobody can change it for another one.</summary>
        static SafeFileHandle Above(GuardedPath g)
        {
            string[] names = g.Path.Substring(3).Split('\\');
            SafeFileHandle at = PathGuard.OpenRoot(g.Volume);
            for (int i = 0; i < names.Length - 1; i++)
            {
                SafeFileHandle next;
                try { next = Step(at, names[i]); }
                finally { at.Dispose(); }
                if (next == null) throw Changed("Folder nad tą rzeczą zmienił się w trakcie sprawdzania.");
                at = next;
            }
            return at;
        }

        /// <summary>
        /// By the file table: a file with one name or a small folder, so the way of no other thing depends on it. A guess: `Put`
        /// checks everything itself, and what is wrong about the wish is told there.
        /// </summary>
        public bool Apart(QuarantineWish wish)
        {
            if (wish.Path.Length < 3 || wish.Path[1] != ':' || wish.Files > MostApart) return false;
            try
            {
                Learn();
                RecordFacts f = VolumeOf(Disk(wish.Path.Substring(0, 1).ToUpperInvariant())).Facts(wish.Reference);
                return f != null && (f.Directory || f.Names.Count == 1);
            }
            catch (Refusal) { return false; }
            catch (Win32Exception) { return false; }
            catch (IOException) { return false; }
            catch (BadRecord) { return false; }
        }

        /// <summary>
        /// The same for the way back: the path it came from, when the folder is there; null = it goes alone, because the folder has
        /// to be made again, because another name of the file may lie here too, or because `Restore` will refuse.
        /// </summary>
        public string ApartBack(QuarantineStore store, string id)
        {
            try
            {
                using (QuarantineEntry e = store.Open(id))
                {
                    if (e == null || !e.Kept || e.Meta.Files > MostApart || (e.Meta.Shared && !e.Meta.Directory)) return null;
                    List<QuarantineParent> gone;
                    Parent(store.Volume, e.Meta, out gone).Dispose();
                    return gone.Count > 0 ? null : store.Volume.Letter + ":" + e.Meta.Path;
                }
            }
            catch (Refusal) { return null; }
            catch (Win32Exception) { return null; }
            catch (IOException) { return null; }
        }

        /// <summary>
        /// Returns the entry's number; `shared` = its space will not all come back. `who` is asked about the open thing and its
        /// folder: whether the client could take it away itself; null = Windows has consented to it.
        /// </summary>
        public string Put(QuarantineWish wish, string reason, IList<string> keep, QuarantineAccess who, out bool shared)
        {
            // Without a claim on it first: what may not be moved must not even be held for a moment.
            using (GuardedPath seen = Seen(wish, keep))
            {
                NeedRight(seen, who);
                QuarantinePoints.At("put.seen");
                using (GuardedPath g = Claim(seen))
                {
                    NeedRight(g, who);
                    Coming c = new Coming();
                    // Its own thing may lie where the client could not put it again either, and then it goes back with a consent too.
                    using (SafeFileHandle above = Above(g)) c.Administrators = who == null || !who.MayPut(above, g.Directory);
                    c.Log = LogOf(g.Volume, c.Administrators);
                    c.Same = c.Administrators || wish.Stamp != null;
                    QuarantineMeta m = new QuarantineMeta();
                    m.NoLog = c.Log == null;
                    // Before the count: to list a folder is to read it, and Windows may note the time of that.
                    QuarantineFile.Basic(g.Handle, m.Times, out m.Attributes);
                    m.ShortName = NtFile.ShortName(g.Handle);
                    m.Parents.AddRange(Parents(g));
                    QuarantineContent content = Count(g, true);
                    Agree(content, wish);
                    shared = m.Shared = content.Shared;
                    m.Reason = reason;
                    Move(g, m, content, c);
                    return m.Id;
                }
            }
        }

        /// <summary>How a thing comes to the quarantine.</summary>
        sealed class Coming
        {
            /// <summary>It comes from a place only an administrator writes to, so it goes back there only when it is known to be as it was.</summary>
            public bool Administrators;
            /// <summary>What changed on the way goes back at once.</summary>
            public bool Same;
            /// <summary>DiskLog.Of its disk; null = there is none, and no seal either.</summary>
            public string Log;
            /// <summary>What could not be written about it, because there is no room: then this disk is full, not the one of the thing.</summary>
            public DiskFull Full;
        }

        /// <summary>
        /// Opens the same thing so that nobody can move it, or a folder above it, until it is closed. A file that another
        /// program has open does not let itself be opened this way.
        /// </summary>
        GuardedPath Claim(GuardedPath seen)
        {
            const uint fileShare = 0, folderShare = 3;
            uint access = Native.DELETE | Attributes | ReadOwnerAndRights;
            for (int i = 1; ; i++)
            {
                GuardedPath g;
                try { g = Find(seen.Path, access, seen.Directory ? folderShare : fileShare); }
                catch (Refusal e)
                {
                    if (e.Code != Codes.Busy) throw;
                    if (i >= patience.Tries)
                    {
                        patience.Lost();
                        throw InUse(NtFile.Users(seen.Handle));
                    }
                    Thread.Sleep(WaitMs);
                    continue;
                }
                if (g.Reference == seen.Reference && g.Path == seen.Path) return g;
                g.Dispose();
                throw Changed("Pod tą nazwą jest teraz inny plik niż przed chwilą. Zeskanuj dysk jeszcze raz.");
            }
        }

        static QuarantineBusy InUse(int[] pids)
        {
            foreach (int pid in pids)
            {
                string program = QuarantineLook.ProgramOf(pid);
                if (program != null) return new QuarantineBusy(program);
            }
            return new QuarantineBusy(null);
        }

        /// <summary>
        /// The rename, and right after it the look at what came. In a folder a program can still open a file, write and close it just
        /// before the rename; after it nobody finds them under the old name any more, so what is the same then stays so. The claim
        /// ends before that look: only then does Windows write the date of the change and the mark of the archive to the file table,
        /// so a seal made earlier would never fit. Whoever changes the thing from then on gives it a number above `last`.
        /// </summary>
        void Move(GuardedPath g, QuarantineMeta m, QuarantineContent content, Coming c)
        {
            m.Path = g.Path.Substring(2);
            m.Directory = g.Directory;
            m.Reference = g.Reference;
            m.Bytes = content.Bytes;
            m.Files = content.Files;
            m.MovedAtMs = Tickets.NowMs();

            QuarantineStore store = StoreOf(g.Volume, true);
            QuarantineVolume volume = VolumeOf(g.Volume);
            using (QuarantineEntry entry = store.Create())
            {
                SafeFileHandle item = null;
                bool moved = false;
                try
                {
                    m.Id = entry.Id;
                    entry.Meta = m;
                    if (c.Log != null) entry.Last = DiskLog.End(entry.Folder);
                    QuarantinePoints.At("put.entry");
                    byte[] text = Lines.Bytes(m.ToJson());
                    entry.MetaHash = QuarantineMeta.HashOf(text);
                    List<Sibling> siblings;
                    string failed;
                    long last;
                    using (FileStream list = QuarantineFile.Sent(entry.Folder, QuarantineMeta.Content, QuarantineMeta.WriteContent(content.References)))
                    using (FileStream meta = QuarantineFile.Sent(entry.Folder, QuarantineMeta.File, text))
                    {
                        QuarantinePoints.At("put.content");
                        // Both, and the folder they are in, before the thing moves.
                        DiskFlush.Lasting(list.SafeFileHandle, meta.SafeFileHandle);
                        failed = c.Log == null ? null : Written(c, OfSeals, delegate() { QuarantineSeal.Begin(m.Id, entry.MetaHash); });
                        if (c.Full != null) throw c.Full;
                        if (failed != null) throw new Refusal(Codes.Failed, failed + ", więc nic nie zostało przeniesione.");
                        siblings = Siblings(store, volume, g.Handle, !g.Directory && content.Shared, g.Reference, m.Id, c.Log);
                        EnterMiddle();
                        QuarantinePoints.At("put.checked");
                        int status = Rename(g.Handle, entry.Folder, QuarantineMeta.Item, patience);
                        if (status == NtFile.STATUS_ACCESS_DENIED && g.Directory) throw InUse(Inside(g.Volume, content));
                        if (status < 0) throw DiskFull.Refused(NtFile.Error(status, "zmiana nazwy"), g.Volume.Letter, "Windows nie pozwolił przenieść tej rzeczy (", ").");
                        moved = true;
                        entry.Item = g.Reference;
                        // Whatever was done to it before it came has no higher number than this one.
                        last = c.Log == null ? 0 : DiskLog.End(g.Handle);
                        g.Handle.Dispose();
                        QuarantinePoints.At("put.moved");
                        item = Held(entry);
                        // The rename is in the log of NTFS before this one; now that is on the disk too.
                        failed = Written(c, store.Volume.Letter, delegate()
                        {
                            QuarantinePoints.Asked("put.settle");
                            DiskFlush.Lasting(meta.SafeFileHandle);
                        });
                    }
                    QuarantinePoints.At("put.count");
                    Settle(store, volume, entry, item, content, c, last, siblings, failed);
                }
                finally
                {
                    LeaveMiddle();
                    if (item != null) item.Dispose();
                    if (!moved) store.Clear(entry);
                }
            }
        }

        /// <summary>
        /// Open again at once, so that nobody else has it open when it should go back; a handle that changes nothing leaves the
        /// dates alone. null = somebody was faster, an antivirus perhaps.
        /// </summary>
        static SafeFileHandle Held(QuarantineEntry e)
        {
            try { return Item(e, Alone(e)); }
            catch (Refusal x)
            {
                Log.Warn("rzecz po przeniesieniu " + e.Id + ": " + x.Message);
                return null;
            }
        }

        /// <summary>The thing has come: it gets its seal and stays, or goes back. `last`: DiskLog.End after the rename.</summary>
        void Settle(QuarantineStore store, QuarantineVolume volume, QuarantineEntry entry, SafeFileHandle item, QuarantineContent content, Coming c, long last, List<Sibling> siblings, string failed)
        {
            const string changed = "W ostatniej chwili coś się tu zmieniło";
            QuarantineMeta m = entry.Meta;
            bool busy = false;
            QuarantineContent now = c.Log == null && !c.Same ? content : Arrived(entry, volume, out busy, ref failed);
            // Somebody else had a way to it in the quarantine: what it is now may be their work.
            bool reached = c.Log != null && (busy || DiskLog.Last(entry.Folder) != entry.Last || (now != null && (now.Last != last || now.Newest > last)));
            bool intact = now != null && !reached && now.Kept == content.Kept;
            bool differs = busy || (c.Same && now != null && !intact);
            if (c.Log != null && now != null && !reached && failed == null) failed = Written(c, OfSeals, delegate() { QuarantineSeal.Write(m.Id, entry.MetaHash, now.Seal, c.Log); });
            if (!intact) siblings.Clear();
            else if (failed == null)
            {
                if (!m.Directory && content.Shared) renamed[now.Stamp] = Before(content.Stamp);
                SealAgain(store, volume, siblings, entry.Item, last);
            }
            QuarantineJournal.TryAddMoved(m, store.Volume.Letter + ":" + m.Path);
            QuarantinePoints.At("put.journal");
            if (failed == null && !differs) return;
            // Not to a place of an administrator: that is where it could do harm.
            if (reached && c.Administrators) throw new QuarantineStranded(m.Id, changed + ". Rzecz leży w kwarantannie. " + QuarantineSeal.Touched);
            throw Withdrawn(store, entry, item, failed ?? changed, failed == null ? Codes.Changed : c.Full != null ? c.Full.Code : Codes.Failed, c, last, now ?? content, siblings);
        }

        /// <summary>The disk with the seals.</summary>
        static string OfSeals { get { return Places.SystemDrive.Substring(0, 1); } }

        /// <summary>
        /// What went wrong with a seal, or with the wait for the disk of the thing, as the beginning of a sentence; null = it is on the
        /// disk. `letter` = that disk; that it is full is told to `c` too, if there is one.
        /// </summary>
        static string Written(Coming c, string letter, Action seal)
        {
            string why;
            try
            {
                seal();
                return null;
            }
            catch (IOException e)
            {
                why = e.Message;
                if (DiskFull.Is(e))
                {
                    Log.Error("pełny dysk: " + why);
                    if (c != null) c.Full = new DiskFull(letter);
                    why = DiskFull.Words(letter);
                }
            }
            catch (UnauthorizedAccessException e) { why = e.Message; }
            // No key to sign with: a sentence of its own.
            catch (Refusal e) { why = e.Message; }
            Log.Error("pieczęć: " + why);
            return "Nie udało się zapisać, jaka ta rzecz trafiła do kwarantanny (" + why + ")";
        }

        /// <summary>The thing as it lies in the quarantine; null = it cannot be counted, because it is changing (`busy`) or for what `failed` says.</summary>
        static QuarantineContent Arrived(QuarantineEntry e, QuarantineVolume volume, out bool busy, ref string failed)
        {
            string why;
            busy = false;
            try { return QuarantineStore.Count(e, volume); }
            catch (Refusal x)
            {
                why = x.Message;
                busy = x.Code == Codes.Changed;
            }
            catch (Win32Exception x) { why = x.Message; }
            catch (BadRecord x) { why = x.Message; }
            Log.Warn("porównanie po przeniesieniu " + e.Id + ": " + why);
            if (!busy && failed == null) failed = "Po przeniesieniu nie udało się sprawdzić, czy to nadal ta sama rzecz (" + why + ")";
            return null;
        }

        /// <summary>
        /// Back where it was a moment ago, so without a question; to a place of an administrator only as it was counted in `was`.
        /// `item`: from Held; `last`: DiskLog.End after the rename.
        /// </summary>
        Refusal Withdrawn(QuarantineStore store, QuarantineEntry e, SafeFileHandle item, string why, string code, Coming c, long last, QuarantineContent was, List<Sibling> siblings)
        {
            string stays;
            try
            {
                List<QuarantineParent> gone;
                SafeFileHandle parent = Parent(store.Volume, e.Meta, out gone);
                try
                {
                    using (SafeFileHandle held = item ?? Item(e, Alone(e)))
                    {
                        long? unchanged = !c.Administrators ? (long?)null : c.Log == null ? DiskLog.Last(held) : last;
                        return new Refusal(code, why + ", więc wszystko wróciło na miejsce: " + GiveBack(store, e, held, ref parent, gone, null, null, unchanged, was, siblings) + (c.Full == null ? "" : ". " + DiskFull.Advice));
                    }
                }
                finally { parent.Dispose(); }
            }
            catch (QuarantineLoose x)
            {
                Log.Warn("cofnięcie " + e.Id + ": " + why);
                return x;
            }
            catch (Refusal x) { stays = x.Message; }
            catch (Win32Exception x) { stays = x.Message; }
            catch (IOException x) { stays = x.Message; }
            return Stayed(e.Id, why, stays, c.Administrators, c.Administrators && (c.Log == null || QuarantineSeal.Unfinished(e.Id)));
        }

        /// <summary>It did not go back, for the reason `stays`. `unsealed`: nobody can say any more what it was like when it came.</summary>
        static Refusal Stayed(string id, string why, string stays, bool administrators, bool unsealed)
        {
            why += ". Rzecz leży w kwarantannie" + (administrators ? "" : " i można ją stamtąd przywrócić") + ". Nie wróciła sama: " + stays;
            bool never = administrators && stays != QuarantineSeal.Touched && unsealed;
            return new QuarantineStranded(id, never ? why + " Nie ma zapisu, jaka tu trafiła, więc program nie wstawi jej w miejsce administratora. Możesz ją skopiować jako administrator." : why);
        }

        // ------------------------------------------------------------ the other names of a file

        /// <summary>
        /// An entry that holds another name of the file that is about to be renamed. That changes the marks of both, and only now
        /// is the file held so that nobody else can change it: seen to be whole just before, it gets a new seal right after.
        /// </summary>
        sealed class Sibling
        {
            public string Id, Rest;
            public Dictionary<string, object> Seal;
        }

        /// <summary>`shared`: it is a file and has another name somewhere.</summary>
        List<Sibling> Siblings(QuarantineStore store, QuarantineVolume volume, SafeFileHandle file, bool shared, long reference, string id, string log)
        {
            List<Sibling> all = new List<Sibling>();
            if (log == null || !shared) return all;
            foreach (string other in store.WithNamesOf(file, id))
                Whole(store, volume, other, reference, delegate(QuarantineEntry e, QuarantineContent now)
                {
                    if (QuarantineSeal.Broken(e, now, log) != null) return;
                    Sibling s = new Sibling();
                    s.Id = other;
                    s.Rest = now.Rest;
                    s.Seal = e.Seal;
                    all.Add(s);
                });
            return all;
        }

        /// <summary>`last` = the last change of the file, seen to be a change of this program (DiskLog): a later one is of somebody else.</summary>
        static void SealAgain(QuarantineStore store, QuarantineVolume volume, List<Sibling> siblings, long reference, long last)
        {
            foreach (Sibling s in siblings)
                Whole(store, volume, s.Id, reference, delegate(QuarantineEntry e, QuarantineContent now)
                {
                    if (now.Rest != s.Rest || now.Last > last || now.Newest > last) return;
                    e.Seal = s.Seal;
                    QuarantineSeal.Renew(e, now.Seal);
                });
        }

        /// <summary>What fails here leaves that other thing with a seal that does not fit any more, and it says so when it is to go back.</summary>
        static void Whole(QuarantineStore store, QuarantineVolume volume, string id, long except, Action<QuarantineEntry, QuarantineContent> work)
        {
            string why;
            try
            {
                using (QuarantineEntry e = store.Open(id)) if (e != null && e.Kept) work(e, QuarantineStore.Count(e.Folder, QuarantineMeta.Item, e.Meta, volume, except));
                return;
            }
            catch (Refusal e) { why = e.Message; }
            catch (Win32Exception e) { why = e.Message; }
            catch (IOException e) { why = e.Message; }
            catch (UnauthorizedAccessException e) { why = e.Message; }
            catch (BadRecord e) { why = e.Message; }
            Log.Warn("druga nazwa w kwarantannie " + id + ": " + why);
        }

        /// <summary>Again for a second when something inside a folder is open: an antivirus or the index of Windows looks for a moment.</summary>
        static int Rename(SafeFileHandle thing, SafeFileHandle folder, string name) { return Rename(thing, folder, name, new Patience()); }

        static int Rename(SafeFileHandle thing, SafeFileHandle folder, string name, Patience patience)
        {
            for (int i = 1; ; i++)
            {
                int status;
                using (Turn.Take()) status = NtFile.Move(thing, folder, name);
                if (status != NtFile.STATUS_ACCESS_DENIED && status != NtFile.STATUS_SHARING_VIOLATION) return status;
                if (i >= patience.Tries)
                {
                    patience.Lost();
                    return status;
                }
                Thread.Sleep(WaitMs);
            }
        }

        /// <summary>Who has something in the folder open, looked for no longer than a few seconds.</summary>
        static int[] Inside(VolumeFacts v, QuarantineContent content)
        {
            const int limitMs = 3000;
            int me = (int)Native.GetCurrentProcessId();
            System.Diagnostics.Stopwatch time = System.Diagnostics.Stopwatch.StartNew();
            using (SafeFileHandle root = PathGuard.OpenRoot(v))
            {
                foreach (long reference in content.References)
                {
                    if (time.ElapsedMilliseconds > limitMs) break;
                    using (SafeFileHandle h = PathGuard.OpenById(root, reference))
                    {
                        if (h == null) continue;
                        List<int> others = new List<int>(NtFile.Users(h));
                        others.RemoveAll(delegate(int pid) { return pid == me; });
                        if (others.Count > 0) return others.ToArray();
                    }
                }
            }
            return new int[0];
        }

        // ------------------------------------------------------------ and back

        /// <summary>Refuses for places nothing goes back to, whoever asks.</summary>
        QuarantineEntry Leaving(QuarantineStore store, string id)
        {
            QuarantineEntry e = store.Open(id);
            bool passed = false;
            try
            {
                if (e == null || !e.Kept) throw QuarantineTold.Over();
                string full = store.Volume.Letter + ":" + e.Meta.Path;
                string why = Protected.Reason(full, config.Owner) ?? QuarantineRules.SystemReason(full, facts);
                if (why != null) throw No(why);
#if RS_TEST
                if (!Protected.Within(full, config.TestRoot) || full.Length <= config.TestRoot.TrimEnd('\\').Length) throw new Refusal(Codes.RefusedTest, "Wersja testowa działa tylko w miejscu testu.");
#endif
                passed = true;
                return e;
            }
            finally { if (!passed && e != null) e.Dispose(); }
        }

        /// <summary>
        /// The full path `Restore` would give the thing now, or a refusal for its place. `taken` = the paths promised to other
        /// things of the same consent; this one is added. The entry stays open for `CheckBack`, so that the seal is compared with
        /// the very description the path is made of.
        /// </summary>
        public QuarantineEntry WayBack(QuarantineStore store, string id, HashSet<string> taken, out string path)
        {
            QuarantineEntry e = Leaving(store, id);
            bool passed = false;
            try
            {
                List<QuarantineParent> gone;
                using (SafeFileHandle parent = Parent(store.Volume, e.Meta, out gone))
                {
                    int i = 0;
                    do path = store.Volume.Letter + ":" + Free(gone.Count == 0 ? parent : null, e.Meta, ref i);
                    while (!taken.Add(path));
                    QuarantinePoints.At("back.way");
                }
                passed = true;
                return e;
            }
            finally { if (!passed) e.Dispose(); }
        }

        /// <summary>What there is of the thing, or whatever else `Restore` with a consent would refuse for.</summary>
        public QuarantineContent CheckBack(QuarantineStore store, QuarantineEntry e)
        {
            QuarantinePoints.At("back.check");
            return NeedSeal(e, store);
        }

        /// <summary>The consent was for this description, and for a path that follows from it.</summary>
        static void NeedAgreed(QuarantineEntry e, QuarantineStore store, QuarantineWayBack back)
        {
            string folder = store.Volume.Letter + ":" + e.Meta.Path.Substring(0, e.Meta.Path.LastIndexOf('\\') + 1);
            if (e.MetaHash == back.Meta && back.Path.StartsWith(folder, StringComparison.Ordinal))
                for (int i = 0; i < MostNames; i++) if (folder + QuarantineRules.NextName(e.Meta.Name, e.Meta.Directory, i) == back.Path) return;
            throw No(QuarantineSeal.Touched);
        }

        /// <summary>The thing and its description are as the service has left them, or it does not go where only an administrator writes.</summary>
        QuarantineContent NeedSeal(QuarantineEntry e, QuarantineStore store)
        {
            QuarantineContent now = QuarantineStore.Count(e, VolumeOf(store.Volume));
            string why = QuarantineSeal.Broken(e, now, VolumeOf(store.Volume).Log);
            if (why != null) throw No(why);
            return now;
        }

        /// <summary>
        /// Returns the full path where the thing really lies now. Either `who` could put it there itself, or `who` is null and
        /// `back` is what Windows has consented to.
        /// </summary>
        public string Restore(QuarantineStore store, QuarantineWayBack back, QuarantineAccess who)
        {
            using (QuarantineEntry e = Leaving(store, back.Id))
            {
                if (who == null) NeedAgreed(e, store, back);
                List<QuarantineParent> gone;
                SafeFileHandle parent = Parent(store.Volume, e.Meta, out gone);
                try
                {
                    if (who != null && !who.MayPut(parent, e.Meta.Directory || gone.Count > 0)) throw NoRightToPut();
                    // The same for a file with more names: another one may lie here under a seal that has to be made anew.
                    bool alone = who == null || (e.Meta.Shared && !e.Meta.Directory);
                    using (SafeFileHandle item = Item(e, alone ? Alone(e) : Native.SHARE_ALL))
                    {
                        QuarantineVolume volume = VolumeOf(store.Volume);
                        // Before the siblings are looked at: a change after this one is seen either there or once it is in its place.
                        QuarantineContent was = who == null ? Untouched(e, item, store, Attempts) : alone ? QuarantineStore.Count(e, volume) : null;
                        List<Sibling> siblings = Siblings(store, volume, item, was != null && was.Shared && !e.Meta.Directory, e.Item, e.Id, volume.Log);
                        return GiveBack(store, e, item, ref parent, gone, who, back.Path, who == null ? was.Last : (long?)null, was, siblings);
                    }
                }
                finally
                {
                    LeaveMiddle();
                    parent.Dispose();
                }
            }
        }

        /// <summary>In a mark: there are no numbers, which is not the same as the numbers of the day it came.</summary>
        static readonly QuarantineSum Uncounted = new QuarantineSum(-1, -1, -1);

        /// <summary>
        /// The way back of an open thing, under the name Windows has consented to or, `path` null, any that is free. With `last`,
        /// the number of its last change, it goes only as it was counted in `was`; without it, whatever it is.
        /// </summary>
        string GiveBack(QuarantineStore store, QuarantineEntry e, SafeFileHandle item, ref SafeFileHandle parent, List<QuarantineParent> gone, QuarantineAccess who, string path, long? last, QuarantineContent was, List<Sibling> siblings)
        {
            QuarantineVolume volume = VolumeOf(store.Volume);
            bool partial = e.State == QuarantineState.PartlyPurged;
            // After a removal that was broken off less comes back than had come, so that one is counted; the others are not, for it takes time.
            QuarantineSum sum = !partial ? QuarantineSum.Came(e.Meta) : was != null ? was.Sum : QuarantineTables.SumOf(e.Id, delegate() { return QuarantineStore.Count(e, volume); });
            MakeAgain(ref parent, e.Meta, gone, store.Volume, who);
            string full = store.Volume.Letter + ":" + Back(store, e, item, parent, path == null ? null : path.Substring(2), last, partial ? sum ?? Uncounted : null);
            QuarantinePoints.At("restore.moved");
            string name = full.Substring(full.LastIndexOf('\\') + 1);
            string unread;
            if (last != null)
            {
                QuarantineContent there = There(parent, name, e.Meta, volume, out unread);
                if (there == null || there.Kept != was.Kept)
                {
                    TakeBack(e, item, full);
                    if (there != null) throw No(QuarantineSeal.Touched);
                    // One that has just come has no seal that was checked: as if the program had ended before it got any.
                    Written(null, OfSeals, delegate() { if (e.Seal == null) QuarantineSeal.Begin(e.Id, e.MetaHash); else QuarantineSeal.Doubt(e); });
                    throw No("Po przywróceniu nie udało się sprawdzić, czy to nadal ta sama rzecz (" + unread + "), więc wróciła do kwarantanny.");
                }
            }
            Finish(item, e.Meta, name);
            if (siblings.Count > 0)
            {
                long end = DiskLog.End(item);
                // As in `Move`: the file table is up to date only then.
                item.Dispose();
                QuarantineContent there = There(parent, name, e.Meta, volume, out unread);
                if (there != null && there.Kept == was.Kept && there.Last == end) SealAgain(store, volume, siblings, e.Item, end);
            }
            // The log of NTFS keeps the order on one disk. On another one than that of the journal the line could outlive the rename it tells of.
            string unsettled = QuarantineJournal.On(store.Volume.Device) ? null : Written(null, store.Volume.Letter, delegate() { QuarantineFile.Settle(e.Folder, QuarantineMeta.Restoring); });
            if (unsettled != null) QuarantineJournal.Owed = true;
            bool written = unsettled == null && QuarantineJournal.TryAdd(QuarantineJournal.Restored, e.Id, full, sum, Tickets.NowMs(), 0);
            LeaveMiddle();
            QuarantinePoints.At("restore.journal");
            if (written) store.Clear(e);
            return full;
        }

        /// <summary>
        /// Looked at once more in its place: in a folder a file could change after the count, and rights can be given to anything at
        /// any moment. Tried for a second, because once it is taken back nobody can tell any more; null = it cannot be counted, and why.
        /// </summary>
        static QuarantineContent There(SafeFileHandle folder, string name, QuarantineMeta m, QuarantineVolume volume, out string why)
        {
            for (int i = 1; ; i++)
            {
                try
                {
                    why = null;
                    QuarantinePoints.At("restore.count");
                    return QuarantineStore.Count(folder, name, m, volume, 0);
                }
                catch (IOException e) { why = e.Message; }
                catch (Refusal e) { why = e.Message; }
                catch (Win32Exception e) { why = e.Message; }
                catch (BadRecord e) { why = e.Message; }
                Log.Warn("liczenie po przywróceniu " + m.Id + ": " + why);
                if (i >= Attempts) return null;
                Thread.Sleep(WaitMs);
            }
        }

        /// <summary>Into the quarantine again: `full` is where it lies for a moment.</summary>
        static void TakeBack(QuarantineEntry e, SafeFileHandle item, string full)
        {
            int status = Rename(item, e.Folder, QuarantineMeta.Item);
            if (status < 0) throw new QuarantineLoose(full, NtFile.Error(status, "zmiana nazwy").Message);
            QuarantineFile.Remove(e.Folder, QuarantineMeta.Restoring);
        }

        static Refusal OtherThanAgreed() { return Changed("Od Twojej zgody coś się tu zmieniło, więc nic nie zostało przywrócone. Spróbuj jeszcze raz."); }

        /// <summary>Nobody else may write to it or move it, nor open a file at all.</summary>
        static uint Alone(QuarantineEntry e) { return e.Meta.Directory ? 3u : 0; }

        static SafeFileHandle Item(QuarantineEntry e, uint share) { return Item(e, share, Attempts); }

        static SafeFileHandle Item(QuarantineEntry e, uint share, int tries)
        {
            SafeFileHandle h = null;
            int status = 0;
            for (int i = 1; ; i++)
            {
                status = NtFile.OpenExact(e.Place, e.Name, Native.DELETE | Attributes | Native.FILE_WRITE_ATTRIBUTES, NtFile.FILE_OPEN, QuarantineContent.OpenOptions, share, out h);
                if (status != NtFile.STATUS_SHARING_VIOLATION || i >= tries) break;
                Thread.Sleep(WaitMs);
            }
            if (status == NtFile.STATUS_SHARING_VIOLATION) throw new QuarantineBusy(null);
            if (status < 0) throw new Refusal(Codes.Failed, "Rzecz w kwarantannie nie dała się otworzyć (" + NtFile.Error(status, "otwarcie").Message + ").");
            return h;
        }

        /// <summary>
        /// Compared once nobody else has it open: `item` keeps others from writing to it and from giving it another name, but what
        /// was opened before could still change it later, in a place only an administrator writes to.
        /// </summary>
        QuarantineContent Untouched(QuarantineEntry e, SafeFileHandle item, QuarantineStore store, int tries)
        {
            for (int i = 1; !NtFile.Alone(item); i++)
            {
                if (i >= tries) throw InUse(NtFile.Users(item));
                Thread.Sleep(WaitMs);
            }
            QuarantineContent now = NeedSeal(e, store);
            QuarantinePoints.At("restore.sealed");
            return now;
        }

        /// <summary>The last folder of the way back that is there, opened level by level; `gone` = those below it that are not.</summary>
        static SafeFileHandle Parent(VolumeFacts v, QuarantineMeta m, out List<QuarantineParent> gone)
        {
            SafeFileHandle at = PathGuard.OpenRoot(v);
            bool passed = false;
            try
            {
                string wanted = "";
                int i = 1;
                for (; i < m.Parents.Count; i++)
                {
                    SafeFileHandle next = Step(at, m.Parents[i].Name);
                    if (next == null) break;
                    at.Dispose();
                    at = next;
                    wanted += "\\" + m.Parents[i].Name;
                }
                if (!string.Equals(PathGuard.PathOnVolume(at, v).TrimEnd('\\'), wanted, StringComparison.OrdinalIgnoreCase)) throw No("Folder, z którego pochodzi ta rzecz, prowadzi teraz gdzie indziej.");
                gone = m.Parents.GetRange(i, m.Parents.Count - i);
                passed = true;
                return at;
            }
            finally { if (!passed) at.Dispose(); }
        }

        /// <summary>
        /// The folders that are gone; `at` becomes the last of them. They get the rights they had, but not from `who` (null =
        /// nobody to ask about) that could not give them: then the folder is one of that account.
        /// </summary>
        static void MakeAgain(ref SafeFileHandle at, QuarantineMeta m, List<QuarantineParent> gone, VolumeFacts v, QuarantineAccess who)
        {
            string full = v.Letter + ":";
            for (int i = 1; i < m.Parents.Count; i++)
            {
                full += "\\" + m.Parents[i].Name;
                if (i < m.Parents.Count - gone.Count) continue;
                byte[] security = m.Parents[i].Security;
                SafeFileHandle next = Make(at, m.Parents[i].Name, who == null || who.MayGive(security) ? security : null, full, who);
                at.Dispose();
                at = next;
                QuarantinePoints.At("restore.folder");
            }
        }

        /// <summary>`security` null = as `who` itself makes it.</summary>
        static SafeFileHandle Make(SafeFileHandle at, string name, byte[] security, string full, QuarantineAccess who)
        {
            const uint look = Attributes | Native.FILE_TRAVERSE | Native.READ_CONTROL;
            SafeFileHandle h;
            int status = security == null ? who.Make(at, name, look, out h) : NtFile.Open(at, name, look | Native.WRITE_DAC | Native.WRITE_OWNER, NtFile.FILE_CREATE, QuarantineContent.FolderOptions, Native.SHARE_ALL, security, out h);
            if (status < 0) throw DiskFull.Refused(NtFile.Error(status, "folder"), full.Substring(0, 1), "Nie udało się odtworzyć folderu „" + full + "” (", "). Utwórz go w Eksploratorze i spróbuj jeszcze raz. Rzecz nadal leży w kwarantannie.");
            if (security == null) return h;
            // At the creation Windows mixes in what the folder above gives; this sets exactly what was there.
            if (!Native.SetKernelObjectSecurity(h, Folders.OwnerAndDacl | 2, QuarantineRights.Whole(security)))
            {
                Log.Warn("uprawnienia odtworzonego folderu: " + new Win32Exception(Marshal.GetLastWin32Error()).Message);
            }
            return h;
        }

        /// <summary>The path without the letter under the first name nobody has there, from the attempt `i` on; `folder` null = it is not there.</summary>
        static string Free(SafeFileHandle folder, QuarantineMeta m, ref int i)
        {
            string above = m.Path.Substring(0, m.Path.LastIndexOf('\\') + 1);
            while (i < MostNames)
            {
                string name = QuarantineRules.NextName(m.Name, m.Directory, i++);
                if (folder == null || !Has(folder, name)) return above + name;
            }
            throw new Refusal(Codes.Failed, "W tym folderze jest za dużo rzeczy o tej samej nazwie.");
        }

        /// <summary>
        /// The rename back; returns the path without the letter. What is there now is never replaced. `agreed` = the only path
        /// it may get; null = any that is free. `last`: as for GiveBack. `rest` = how much comes back when that is not what had come.
        /// </summary>
        string Back(QuarantineStore store, QuarantineEntry e, SafeFileHandle item, SafeFileHandle parent, string agreed, long? last, QuarantineSum rest)
        {
            for (int i = 0; ; )
            {
                string path = agreed ?? Free(parent, e.Meta, ref i);
                // Says, should the program end right after the rename, that this was a restoring and where to.
                QuarantineFile.Remove(e.Folder, QuarantineMeta.Restoring);
                QuarantinePoints.At("restore.mark");
                JObj mark = new JObj().Set("path", path).Set("at", Tickets.NowMs());
                QuarantineFile.Write(e.Folder, QuarantineMeta.Restoring, rest == null ? mark : rest.Into(mark), store.Roomy);
                EnterMiddle();
                QuarantinePoints.At("restore.checked");
                if (last != null && (DiskLog.Last(item) != last || DiskLog.Last(e.Folder) != e.Last)) throw No(QuarantineSeal.Touched);
                int status = Rename(item, parent, path.Substring(path.LastIndexOf('\\') + 1));
                if (status == NtFile.STATUS_OBJECT_NAME_COLLISION)
                {
                    if (agreed != null) throw OtherThanAgreed();
                    continue;
                }
                if (status == NtFile.STATUS_ACCESS_DENIED && e.Meta.Directory) throw new QuarantineBusy(null);
                if (status < 0) throw DiskFull.Refused(NtFile.Error(status, "zmiana nazwy"), store.Volume.Letter, "Windows nie pozwolił przywrócić tej rzeczy (", ").");
                return path;
            }
        }

        /// <summary>What a rename changes: the short name, the dates and the mark of the archive.</summary>
        static void Finish(SafeFileHandle item, QuarantineMeta m, string name)
        {
            if (m.ShortName != null && name == m.Name && !string.Equals(NtFile.ShortName(item), m.ShortName, StringComparison.Ordinal))
            {
                int status = NtFile.SetShortName(item, m.ShortName);
                if (status < 0) Log.Warn("krótka nazwa po przywróceniu: " + NtFile.Error(status, "nazwa").Message);
            }
            try { QuarantineFile.SetBasic(item, m.Times, m.Attributes); }
            catch (Win32Exception e) { Log.Warn("daty po przywróceniu: " + e.Message); }
        }
    }

    /// <summary>It changed at the last moment and did not go back either: the answer has the number of its entry.</summary>
    public sealed class QuarantineStranded : Refusal
    {
        public readonly string Id;

        public QuarantineStranded(string id, string message) : base(Codes.Changed, message)
        {
            Id = id;
        }
    }

    /// <summary>It is not in the quarantine any more, though it should be: nobody knows whether it is as it was.</summary>
    public sealed class QuarantineLoose : Refusal
    {
        public QuarantineLoose(string path, string why)
            : base(Codes.Changed, "Nie wiadomo, czy ta rzecz jest po przywróceniu taka sama, a Windows nie pozwolił jej zabrać z powrotem (" + why + "). Leży w „" + path + "”: sprawdź ją albo usuń.")
        {
        }
    }

    /// <summary>„Used by a program”. Its name, when it is known, is beside the sentence: the window adds it in words of its own.</summary>
    public sealed class QuarantineBusy : Refusal
    {
        public readonly string Program;

        const string Used = "Inny program ma to otwarte. Zamknij go i spróbuj jeszcze raz.";

        /// <summary>With the name in it: for an answer that has no other place for one.</summary>
        public static string Words(string program) { return Used + " Trzyma to program: " + program + "."; }

        public QuarantineBusy(string program) : base(QuarantineExit.InUse, Used)
        {
            Program = program;
        }
    }
}
