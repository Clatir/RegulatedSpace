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
        /// <summary>`Path`: with the name it gets, as Windows was asked about it. null = the thing came a moment ago with the description `Meta`, and only goes back.</summary>
        public string Id, Path, Meta;
    }

    public sealed class QuarantineMover : IDisposable
    {
        const int WaitMs = 100, Attempts = 10;
        const uint Attributes = Native.FILE_READ_ATTRIBUTES;
        const uint ReadOwnerAndRights = Native.READ_CONTROL;
        const long NumberMask = 0xFFFFFFFFFFFFL, UnixEpoch = 116444736000000000L;

        readonly Config config;
        readonly PathGuard guard;
        readonly QuarantineFacts facts;
        bool tasks;
        readonly Dictionary<string, QuarantineVolume> volumes = new Dictionary<string, QuarantineVolume>();
        readonly Dictionary<string, QuarantineStore> stores = new Dictionary<string, QuarantineStore>();

        public QuarantineMover(Config config)
        {
            this.config = config;
#if RS_TEST
            guard = new PathGuard(config.Owner, config.TestRoot);
#else
            guard = new PathGuard(config.Owner);
#endif
            facts = QuarantineLook.Facts(config.Owner);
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
            if (!volumes.TryGetValue(v.Letter, out q)) volumes[v.Letter] = q = new QuarantineVolume(v);
            return q;
        }

        // ------------------------------------------------------------ looking

        /// <summary>Opens the thing, or refuses for the place it is in.</summary>
        GuardedPath Find(string path, uint access, uint share)
        {
            if (path != null && path.StartsWith("\\\\", StringComparison.Ordinal)) throw No("To adres w sieci albo ścieżka urządzenia. Kwarantanna tam nie działa: podaj ścieżkę z literą dysku tego komputera.");
            if (path != null && path.Length >= 3 && path[1] == ':') QuarantineStore.NeedVolume(path.Substring(0, 1).ToUpperInvariant());
            return guard.Open(path, access, share, true);
        }

        /// <summary>
        /// Numbers of the thing as `Put` compares them. `leaving` = it is about to go there, so whatever `Put` would refuse for
        /// its place, for what is in it or for who uses it is refused now; otherwise only the rules of the place count.
        /// </summary>
        public JObj Measure(string path, bool leaving)
        {
            using (GuardedPath g = Find(path, Attributes, Native.SHARE_ALL))
            {
                string why = leaving ? QuarantineRules.Reason(g.Path, g.Directory, facts, new string[0]) : QuarantineRules.PlaceReason(g.Path, facts);
                if (why != null) throw No(why);
                if (leaving) Parents(g);
                QuarantineContent c = Count(g, leaving);
                return new JObj().Set("path", path).Set("dir", g.Directory).Set("record", g.Reference & NumberMask).Set("seq", g.Reference >> 48 & 0xFFFF).Set("bytes", c.Bytes).Set("files", c.Files).Set("stamp", c.Stamp).Set("newest", (c.Newest - UnixEpoch) / 10000);
            }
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
                return QuarantineContent.Count(folder, g.Reference, g.Path.Substring(2), -1, volume, check);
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
        static SafeFileHandle Step(SafeFileHandle at, string name)
        {
            const uint access = Native.FILE_READ_ATTRIBUTES | Native.READ_CONTROL | Native.FILE_TRAVERSE;
            SafeFileHandle h;
            int status = NtFile.OpenExact(at, name, access, NtFile.FILE_OPEN, QuarantineContent.OpenOptions, Native.SHARE_ALL, out h);
            if (status == NtFile.STATUS_OBJECT_NAME_NOT_FOUND) status = NtFile.Open(at, name, access, NtFile.FILE_OPEN, QuarantineContent.OpenOptions, Native.SHARE_ALL, null, out h);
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
        /// Everything `Put` would refuse for, without touching the thing: nobody is asked for a consent to something that would not
        /// happen anyway.
        /// </summary>
        public void Check(QuarantineWish wish, IList<string> keep)
        {
            using (GuardedPath seen = Seen(wish, keep))
            {
                Parents(seen);
                Agree(Count(seen, true), wish);
            }
        }

        GuardedPath Seen(QuarantineWish wish, IList<string> keep)
        {
            GuardedPath seen = Find(wish.Path, Attributes | ReadOwnerAndRights, Native.SHARE_ALL);
            bool passed = false;
            try
            {
                if (!tasks) QuarantineLook.Tasks(facts);
                tasks = true;
                string why = QuarantineRules.Reason(seen.Path, seen.Directory, facts, keep);
                if (why != null) throw No(why);
                if (seen.Reference != wish.Reference) throw Changed("Pod tą nazwą jest teraz inny plik niż podczas skanu. Zeskanuj dysk jeszcze raz.");
                passed = true;
                return seen;
            }
            finally { if (!passed) seen.Dispose(); }
        }

        static void Agree(QuarantineContent content, QuarantineWish wish)
        {
            if (content.Files != wish.Files || content.Bytes != wish.Bytes) throw Changed("Zawartość jest inna niż podczas skanu. Zeskanuj dysk jeszcze raz.");
            if (wish.Stamp != null && content.Stamp != wish.Stamp) throw Changed("Od ostatniego sprawdzenia coś się tu zmieniło. Nic nie zostało przeniesione.");
        }

        /// <summary>null = Windows has consented to this one.</summary>
        static void NeedRight(GuardedPath g, QuarantineAccess who)
        {
            if (who == null) return;
            using (SafeFileHandle above = Above(g))
                if (!who.MayTake(g.Handle, above)) throw new Refusal(QuarantineExit.Rights, "To należy do administratora komputera. Przeniesienie wymaga zgody Windowsa.");
        }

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
        /// Returns the entry's number; `shared` = its space will not all come back. `who` is asked about the open thing and its
        /// folder: whether the client could take it away itself; null = Windows has consented to it.
        /// </summary>
        public string Put(QuarantineWish wish, string reason, IList<string> keep, QuarantineAccess who, out bool shared)
        {
            QuarantineStore store;
            QuarantineContent content;
            bool compare, seal;
            QuarantineWayBack back = new QuarantineWayBack();
            // Without a claim on it first: what may not be moved must not even be held for a moment.
            using (GuardedPath seen = Seen(wish, keep))
            {
                NeedRight(seen, who);
                QuarantinePoints.At("put.seen");
                using (GuardedPath g = Claim(seen))
                {
                    NeedRight(g, who);
                    // Its own thing may lie where the client could not put it again either, and then it goes back with a consent too.
                    using (SafeFileHandle above = Above(g)) seal = who == null || !who.MayPut(above, g.Directory);
                    QuarantineMeta m = new QuarantineMeta();
                    // Before the count: to list a folder is to read it, and Windows may note the time of that.
                    QuarantineFile.Basic(g.Handle, m.Times, out m.Attributes);
                    m.ShortName = NtFile.ShortName(g.Handle);
                    m.Parents.AddRange(Parents(g));
                    content = Count(g, true);
                    Agree(content, wish);
                    shared = m.Shared = content.Shared;
                    m.Reason = reason;
                    back.Meta = Move(g, m, content);
                    back.Id = m.Id;
                    store = stores[g.Volume.Letter];
                    compare = wish.Stamp != null && g.Directory;
                }
            }
            if (!compare && !seal) return back.Id;
            // A file is held from the check to the rename, but in a folder a program can still open a file, write and close it in
            // that moment. After the rename nobody finds them under the old name any more, so what is the same now stays so.
            QuarantinePoints.At("put.compare");
            QuarantineContent now = Arrived(store, back.Id);
            // What cannot be compared did not stay the same: the answer must not say that it did.
            if (compare && (now == null || now.Below != content.Below || now.Written != content.Written)) throw Withdrawn(store, back);
            if (seal && now != null) QuarantineSeal.Write(back.Id, back.Meta, now.Stamp);
            return back.Id;
        }

        /// <summary>The thing as it lies in the quarantine; null = it cannot be counted.</summary>
        QuarantineContent Arrived(QuarantineStore store, string id)
        {
            string why = "nie ma tego wpisu";
            try
            {
                using (QuarantineEntry e = store.Open(id))
                    if (e != null && e.Kept)
                    {
                        // NTFS notes the rename once more when the last one who had the thing open lets it go.
                        using (SafeFileHandle item = Item(e, Native.SHARE_ALL))
                            for (int i = 1; !NtFile.Alone(item) && i < Attempts; i++) Thread.Sleep(WaitMs);
                        return QuarantineStore.Count(e, VolumeOf(store.Volume));
                    }
            }
            catch (Refusal e) { why = e.Message; }
            catch (Win32Exception e) { why = e.Message; }
            catch (BadRecord e) { why = e.Message; }
            Log.Warn("porównanie po przeniesieniu " + id + ": " + why);
            return null;
        }

        /// <summary>Back where it was a moment ago, so without a question; `back` = only by the description written just now.</summary>
        Refusal Withdrawn(QuarantineStore store, QuarantineWayBack back)
        {
            const string changed = "W ostatniej chwili coś się tu zmieniło";
            string why;
            try { return Changed(changed + ", więc wszystko wróciło na miejsce: " + Restore(store, back.Id, null, back)); }
            catch (Refusal e) { why = e.Message; }
            catch (Win32Exception e) { why = e.Message; }
            catch (IOException e) { why = e.Message; }
            return new QuarantineStranded(back.Id, changed + ". Rzecz leży w kwarantannie i można ją stamtąd przywrócić. Nie wróciła sama: " + why);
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
                    if (i >= Attempts) throw InUse(NtFile.Users(seen.Handle));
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

        /// <summary>Returns the mark of the description (QuarantineMeta.HashOf).</summary>
        string Move(GuardedPath g, QuarantineMeta m, QuarantineContent content)
        {
            m.Path = g.Path.Substring(2);
            m.Directory = g.Directory;
            m.Reference = g.Reference;
            m.Bytes = content.Bytes;
            m.Files = content.Files;
            m.MovedAtMs = Tickets.NowMs();

            QuarantineStore store;
            if (!stores.TryGetValue(g.Volume.Letter, out store)) stores[g.Volume.Letter] = store = QuarantineStore.Open(g.Volume, config.TestRoot, true);
            byte[] text;
            using (QuarantineEntry entry = store.Create())
            {
                bool moved = false;
                try
                {
                    m.Id = entry.Id;
                    QuarantinePoints.At("put.entry");
                    QuarantineFile.Create(entry.Folder, QuarantineMeta.Content, QuarantineMeta.WriteContent(content.References)).Dispose();
                    QuarantinePoints.At("put.content");
                    text = Lines.Bytes(m.ToJson());
                    using (FileStream meta = QuarantineFile.Create(entry.Folder, QuarantineMeta.File, text))
                    {
                        QuarantinePoints.At("put.checked");
                        int status = Rename(g.Handle, entry.Folder, QuarantineMeta.Item);
                        if (status == NtFile.STATUS_ACCESS_DENIED && g.Directory) throw InUse(Inside(g.Volume, content));
                        if (status < 0) throw new Refusal(Codes.Failed, "Windows nie pozwolił przenieść tej rzeczy (" + NtFile.Error(status, "zmiana nazwy").Message + ").");
                        moved = true;
                        QuarantinePoints.At("put.moved");
                        // The rename is in the log of NTFS before this one; now that is on the disk too.
                        meta.Flush(true);
                    }
                }
                finally { if (!moved) store.Clear(entry); }
            }
            QuarantineJournal.TryAdd(QuarantineJournal.Moved, m.Id, g.Path, m.Files, m.Bytes, true, m.MovedAtMs);
            QuarantinePoints.At("put.journal");
            return QuarantineMeta.HashOf(text);
        }

        /// <summary>Again for a second when something inside a folder is open: an antivirus or the index of Windows looks for a moment.</summary>
        static int Rename(SafeFileHandle thing, SafeFileHandle folder, string name)
        {
            for (int i = 1; ; i++)
            {
                int status = NtFile.Move(thing, folder, name);
                if ((status != NtFile.STATUS_ACCESS_DENIED && status != NtFile.STATUS_SHARING_VIOLATION) || i >= Attempts) return status;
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
                if (e == null || !e.Kept) throw new Refusal(Codes.Missing, "Nie ma tej rzeczy w kwarantannie.");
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
        /// things of the same consent; this one is added.
        /// </summary>
        public string WayBack(QuarantineStore store, string id, HashSet<string> taken)
        {
            using (QuarantineEntry e = Leaving(store, id))
            {
                List<QuarantineParent> gone;
                using (SafeFileHandle parent = Parent(store.Volume, e.Meta, out gone))
                {
                    string path;
                    int i = 0;
                    do path = store.Volume.Letter + ":" + Free(gone.Count == 0 ? parent : null, e.Meta, ref i);
                    while (!taken.Add(path));
                    return path;
                }
            }
        }

        /// <summary>What there is of the thing, or whatever else `Restore` with a consent would refuse for.</summary>
        public QuarantineContent CheckBack(QuarantineStore store, string id)
        {
            using (QuarantineEntry e = Leaving(store, id))
            {
                QuarantinePoints.At("back.check");
                return NeedSeal(e, store);
            }
        }

        /// <summary>The thing and its description are as the service has left them, or it does not go where only an administrator writes.</summary>
        QuarantineContent NeedSeal(QuarantineEntry e, QuarantineStore store)
        {
            QuarantineContent now = QuarantineStore.Count(e, VolumeOf(store.Volume));
            string why = QuarantineSeal.Broken(e, now.Stamp);
            if (why != null) throw No(why);
            return now;
        }

        /// <summary>
        /// Returns the full path where the thing really lies now. Either `who` could put it there itself, or `agreed` says where
        /// it goes and `who` is null.
        /// </summary>
        public string Restore(QuarantineStore store, string id, QuarantineAccess who, QuarantineWayBack agreed)
        {
            bool consent = agreed != null && agreed.Path != null;
            using (QuarantineEntry e = Leaving(store, id))
            {
                if (agreed != null && !consent && e.MetaHash != agreed.Meta) throw OtherThanAgreed();
                List<QuarantineParent> gone;
                SafeFileHandle parent = Parent(store.Volume, e.Meta, out gone);
                try
                {
                    if (agreed == null && !who.MayPut(parent, e.Meta.Directory || gone.Count > 0)) throw new Refusal(QuarantineExit.Rights, "W tym miejscu może pisać tylko administrator komputera. Przywrócenie wymaga zgody Windowsa.");
                    using (SafeFileHandle item = consent ? Untouched(e, store) : Item(e, Native.SHARE_ALL))
                    {
                        MakeAgain(ref parent, e.Meta, gone, store.Volume, who);
                        string path = store.Volume.Letter + ":" + Back(e, item, parent, consent ? agreed.Path.Substring(2) : null);
                        QuarantinePoints.At("restore.moved");
                        Finish(item, e.Meta, path.Substring(path.LastIndexOf('\\') + 1));
                        bool written = QuarantineJournal.TryAdd(QuarantineJournal.Restored, id, path, e.Meta.Files, e.Meta.Bytes, true, Tickets.NowMs());
                        QuarantinePoints.At("restore.journal");
                        if (written) store.Clear(e);
                        return path;
                    }
                }
                finally { parent.Dispose(); }
            }
        }

        static Refusal OtherThanAgreed() { return Changed("Od Twojej zgody coś się tu zmieniło, więc nic nie zostało przywrócone. Spróbuj jeszcze raz."); }

        static SafeFileHandle Item(QuarantineEntry e, uint share)
        {
            SafeFileHandle h = null;
            int status = 0;
            for (int i = 0; i < Attempts; i++)
            {
                status = NtFile.OpenExact(e.Folder, QuarantineMeta.Item, Native.DELETE | Attributes | Native.FILE_WRITE_ATTRIBUTES, NtFile.FILE_OPEN, QuarantineContent.OpenOptions, share, out h);
                if (status != NtFile.STATUS_SHARING_VIOLATION) break;
                Thread.Sleep(WaitMs);
            }
            if (status == NtFile.STATUS_SHARING_VIOLATION) throw new QuarantineBusy(null);
            if (status < 0) throw new Refusal(Codes.Failed, "Rzecz w kwarantannie nie dała się otworzyć (" + NtFile.Error(status, "otwarcie").Message + ").");
            return h;
        }

        /// <summary>
        /// Opened so that nobody writes to it or gives it another name, and then compared. A file that somebody else still has
        /// open could change right after that, and in a place only an administrator writes to.
        /// </summary>
        SafeFileHandle Untouched(QuarantineEntry e, QuarantineStore store)
        {
            const uint fileShare = 0, folderShare = 3;
            SafeFileHandle h = Item(e, e.Meta.Directory ? folderShare : fileShare);
            bool passed = false;
            try
            {
                for (int i = 1; !NtFile.Alone(h); i++)
                {
                    if (i >= Attempts) throw InUse(NtFile.Users(h));
                    Thread.Sleep(WaitMs);
                }
                NeedSeal(e, store);
                passed = true;
                return h;
            }
            finally { if (!passed) h.Dispose(); }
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
            if (status < 0) throw new Refusal(Codes.Failed, "Nie udało się odtworzyć folderu „" + full + "” (" + NtFile.Error(status, "folder").Message + "). Utwórz go w Eksploratorze i spróbuj jeszcze raz. Rzecz nadal leży w kwarantannie.");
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
            const int most = 1000;
            string above = m.Path.Substring(0, m.Path.LastIndexOf('\\') + 1);
            while (i < most)
            {
                string name = QuarantineRules.NextName(m.Name, m.Directory, i++);
                if (folder == null || !Has(folder, name)) return above + name;
            }
            throw new Refusal(Codes.Failed, "W tym folderze jest za dużo rzeczy o tej samej nazwie.");
        }

        /// <summary>
        /// The rename back; returns the path without the letter. What is there now is never replaced. `agreed` = the only path
        /// it may get; null = any that is free.
        /// </summary>
        static string Back(QuarantineEntry e, SafeFileHandle item, SafeFileHandle parent, string agreed)
        {
            for (int i = 0; ; )
            {
                string path = agreed ?? Free(parent, e.Meta, ref i);
                // Says, should the program end right after the rename, that this was a restoring and where to.
                QuarantineFile.Remove(e.Folder, QuarantineMeta.Restoring);
                QuarantineFile.Write(e.Folder, QuarantineMeta.Restoring, new JObj().Set("path", path).Set("at", Tickets.NowMs()));
                QuarantinePoints.At("restore.checked");
                int status = Rename(item, parent, path.Substring(path.LastIndexOf('\\') + 1));
                if (status == NtFile.STATUS_OBJECT_NAME_COLLISION)
                {
                    if (agreed != null) throw OtherThanAgreed();
                    continue;
                }
                if (status == NtFile.STATUS_ACCESS_DENIED && e.Meta.Directory) throw new QuarantineBusy(null);
                if (status < 0) throw new Refusal(Codes.Failed, "Windows nie pozwolił przywrócić tej rzeczy (" + NtFile.Error(status, "zmiana nazwy").Message + ").");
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

    /// <summary>„Used by a program”, with its name when it is known.</summary>
    public sealed class QuarantineBusy : Refusal
    {
        public readonly string Program;

        public QuarantineBusy(string program)
            : base(QuarantineExit.InUse, program == null ? "Inny program ma to otwarte. Zamknij go i spróbuj jeszcze raz." : "Program „" + program + "” ma to otwarte. Zamknij go i spróbuj jeszcze raz.")
        {
            Program = program;
        }
    }
}
