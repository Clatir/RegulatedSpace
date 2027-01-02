// What QuarantineMover does with one thing, for up to a thousand plain files at once (docs/kontrakty.md 6, D60): one description, one
// wait for the disk before they move and one after. What is checked about a thing is checked about each of them; what is checked about
// its folder once, because a folder that is held open here cannot be renamed, removed or replaced, and no folder above it either.
// Whatever is not as plain as that goes the way of a single thing, before which nothing of it has happened yet.
using System;
using System.Collections.Generic;
using System.ComponentModel;
using System.IO;
using System.Text;
using Microsoft.Win32.SafeHandles;

namespace RegulatedSpace
{
    /// <summary>How it ended with one thing that went together with others: `Id` or `Path` as `Put` and `Restore` return them, or what they would throw.</summary>
    public sealed class QuarantineOutcome
    {
        public string Id, Path;
        public Exception Why;
    }

    public sealed partial class QuarantineMover
    {
        // ------------------------------------------------------------ the folders

        /// <summary>A folder things come from or go back to, held until the command is done with them.</summary>
        sealed class Level
        {
            public SafeFileHandle Handle;
            /// <summary>null = this is the root of the disk.</summary>
            public Level Above;
            /// <summary>`Path`: without the letter; „” = the root.</summary>
            public string Name = "", Path = "";
            public long Number;
            /// <summary>It is one a cloud program keeps in step.</summary>
            public bool Cloud;
            public readonly Dictionary<string, Level> Below = new Dictionary<string, Level>(StringComparer.Ordinal);

            /// <summary>Its rights, and why nothing may leave from here; both only after `Levels.Stays`.</summary>
            public byte[] Security;
            public string Stays;
            /// <summary>Where it stands in the description; -1 = not there yet.</summary>
            public int Index = -1;

            /// <summary>What the client may do here; null = not asked yet.</summary>
            public bool? Takes, GetsFile, GetsFolder;
            /// <summary>Names promised to things that are about to come back here.</summary>
            public readonly HashSet<string> Taken = new HashSet<string>(StringComparer.OrdinalIgnoreCase);
        }

        sealed class Levels : IDisposable
        {
            /// <summary>So many folders are held, and so much of their rights is remembered; what needs more goes alone. Whoever asks chooses the paths.</summary>
            const int Most = 4096;
            const long MostRights = 4 << 20;
            /// <summary>Everybody may read and write in it, nobody may take it away.</summary>
            const uint Held = 3;

            readonly VolumeFacts volume;
            readonly QuarantineVolume table;
            readonly Dictionary<long, Level> all = new Dictionary<long, Level>();
            readonly bool leaving;
            readonly Level root;
            long rights;

            /// <summary>`leaving`: things come from these folders; otherwise they go back there.</summary>
            public Levels(VolumeFacts volume, QuarantineVolume table, bool leaving)
            {
                this.volume = volume;
                this.table = table;
                this.leaving = leaving;
                root = new Level();
                root.Handle = PathGuard.OpenRoot(volume);
                root.Number = QuarantineContent.ReferenceOf(root.Handle) & NumberMask;
                all[root.Number] = root;
            }

            public void Dispose() { foreach (Level l in all.Values) l.Handle.Dispose(); }

            static Refusal Moving() { return Changed("Folder nad tą rzeczą zmienił się w trakcie sprawdzania."); }

            /// <summary>null = there is none. Two ways to write its name are one folder.</summary>
            Level Under(Level at, string name)
            {
                Level l;
                if (at.Below.TryGetValue(name, out l)) return l;
                if (all.Count >= Most) throw new Refusal(Codes.Busy, "Za dużo folderów naraz.");
                SafeFileHandle h = Step(at.Handle, name, Held);
                if (h == null) return null;
                bool kept = false;
                try
                {
                    long reference = QuarantineContent.ReferenceOf(h);
                    if (!all.TryGetValue(reference & NumberMask, out l))
                    {
                        l = new Level();
                        l.Handle = h;
                        l.Above = at;
                        l.Number = reference & NumberMask;
                        l.Name = name;
                        if (leaving)
                        {
                            RecordFacts f = table.Facts(reference);
                            if (f == null || f.Names.Count != 1 || f.Names[0].Parent != at.Number) throw Moving();
                            // As the disk writes it: the description tells where the things came from, and not what the client called it.
                            l.Name = f.Names[0].Name;
                            l.Cloud = QuarantineRules.Cloud(f.Attributes, f.Tag);
                        }
                        l.Path = at.Path + "\\" + l.Name;
                        all[l.Number] = l;
                        kept = true;
                    }
                    return at.Below[name] = l;
                }
                finally { if (!kept) h.Dispose(); }
            }

            /// <summary>The folder a thing of this path lies in; null = there is none, or its name is not the one it has on the disk (8.3).</summary>
            public Level Of(string[] names)
            {
                Level at = root;
                for (int i = 0; i < names.Length - 1; i++)
                {
                    Level next = Under(at, names[i]);
                    if (next == null || !string.Equals(next.Name, names[i], StringComparison.OrdinalIgnoreCase)) return null;
                    at = next;
                }
                return at;
            }

            /// <summary>It is a folder and no link, and lies where its path says.</summary>
            public bool Sure(Level l)
            {
                uint tag, attributes = Folders.Attributes(l.Handle, out tag);
                if ((attributes & Native.ATTR_DIRECTORY) == 0 || ((attributes & Native.ATTR_REPARSE) != 0 && QuarantineRules.Link(tag))) return false;
                return string.Equals(PathGuard.PathOnVolume(l.Handle, volume).TrimEnd('\\'), l.Path, StringComparison.OrdinalIgnoreCase);
            }

            /// <summary>As QuarantineMover.Parents, for each folder once. null = things may leave from here.</summary>
            public string Stays(Level l)
            {
                if (l.Security != null) return l.Stays;
                string why = l.Above == null ? null : Stays(l.Above);
                byte[] security = Binary(Folders.SecurityOf(l.Handle, Folders.OwnerAndDacl | 2));
                if ((rights += security.Length) > MostRights) throw new Refusal(Codes.Busy, "Za dużo różnych uprawnień naraz.");
                if (why == null && (Array.Exists(QuarantineRules.Repository, delegate(string mark) { return Has(l.Handle, mark); }) || Array.TrueForAll(QuarantineRules.BareMarks, delegate(string mark) { return Has(l.Handle, mark); }))) why = QuarantineRules.RepositoryWhy;
                if (why == null && (l.Cloud || Array.Exists(QuarantineRules.SyncMarks, delegate(string mark) { return Has(l.Handle, mark); }))) why = QuarantineRules.SyncedWhy;
                l.Stays = why;
                l.Security = security;
                return why;
            }

            /// <summary>The last folder of the way back that is there; `gone` = those below it that are not.</summary>
            public Level Down(List<QuarantineParent> parents, out List<QuarantineParent> gone)
            {
                Level at = root;
                int i = 1;
                for (; i < parents.Count; i++)
                {
                    Level next = Under(at, parents[i].Name);
                    if (next == null) break;
                    at = next;
                }
                gone = parents.GetRange(i, parents.Count - i);
                return at;
            }

            /// <summary>As QuarantineMover.MakeAgain.</summary>
            public Level MakeAgain(Level at, List<QuarantineParent> gone, QuarantineAccess who)
            {
                foreach (QuarantineParent p in gone)
                {
                    Make(at.Handle, p.Name, who == null || who.MayGive(p.Security) ? p.Security : null, volume.Letter + ":" + at.Path + "\\" + p.Name, who).Dispose();
                    QuarantinePoints.At("group.back.folder");
                    at = Under(at, p.Name);
                    if (at == null) throw Moving();
                }
                return at;
            }
        }

        /// <summary>What the client may do, asked once for the same rights. Nothing of it is kept for the next command.</summary>
        sealed class Asking
        {
            readonly QuarantineAccess who;
            readonly Dictionary<long, bool> byNumber = new Dictionary<long, bool>();
            readonly Dictionary<string, bool> byBytes = new Dictionary<string, bool>(StringComparer.Ordinal);

            /// <summary>`who` null = Windows has consented to all of it.</summary>
            public Asking(QuarantineAccess who) { this.who = who; }
            public bool Consented { get { return who == null; } }

            bool Takes(Level folder)
            {
                if (folder.Takes == null) folder.Takes = who.MayDeleteIn(QuarantineAccess.Binary(folder.Handle));
                return folder.Takes.Value;
            }

            bool Deletes(SafeFileHandle thing)
            {
                byte[] rights = QuarantineAccess.Binary(thing);
                string key = Convert.ToBase64String(rights);
                bool may;
                if (!byBytes.TryGetValue(key, out may)) byBytes[key] = may = who.MayDelete(rights);
                return may;
            }

            /// <summary>Of the very thing that is moved next, open so that nobody else can have it.</summary>
            public bool MayTake(Level folder, SafeFileHandle thing) { return who == null || Deletes(thing) || Takes(folder); }

            /// <summary>
            /// Before it is claimed: what the client may not take must not even be held for a moment. The file table has one number for the
            /// same rights, and the same number never stands for others, so only an unknown one has to be looked at.
            /// </summary>
            public bool MayTake(Level folder, RecordFacts f, long reference, QuarantineVolume table)
            {
                bool may;
                if (who == null || Takes(folder)) return true;
                if (f.Security != 0 && byNumber.TryGetValue(f.Security, out may)) return may;
                SafeFileHandle h;
                int status = NtFile.OpenExact(folder.Handle, f.Names[0].Name, Attributes | ReadOwnerAndRights, NtFile.FILE_OPEN, QuarantineContent.OpenOptions, Native.SHARE_ALL, out h);
                if (status < 0) throw PathGuard.Failure(status);
                using (h)
                {
                    may = Deletes(h);
                    RecordFacts now = table.Facts(reference);
                    if (f.Security != 0 && now != null && now.Security == f.Security && QuarantineContent.ReferenceOf(h) == reference) byNumber[f.Security] = may;
                    return may;
                }
            }

            /// <summary>Whether the client could make a file, or a folder, in this one.</summary>
            public bool MayPut(Level folder, bool directory)
            {
                if (who == null) return true;
                bool? known = directory ? folder.GetsFolder : folder.GetsFile;
                if (known != null) return known.Value;
                bool may = who.MayPut(folder.Handle, directory);
                if (directory) folder.GetsFolder = may;
                else folder.GetsFile = may;
                return may;
            }
        }

        /// <summary>false = one of the things that can happen with files did, and it is in `why`.</summary>
        static bool Went(Action work, out Exception why)
        {
            why = null;
            try { work(); }
            catch (Refusal e) { why = e; }
            catch (Win32Exception e) { why = e; }
            catch (IOException e) { why = e; }
            catch (UnauthorizedAccessException e) { why = e; }
            catch (BadRecord e) { why = e; }
            return why == null;
        }

        // ------------------------------------------------------------ there

        /// <summary>A file on its way to the quarantine.</summary>
        sealed class Arriving
        {
            /// <summary>Its place in the list of the command.</summary>
            public int I;
            public Level From;
            public QuarantineThing Thing;
            /// <summary>Claimed; later, of one that only goes back as it was, open again in the quarantine.</summary>
            public SafeFileHandle Handle;
            /// <summary>As in `Coming`.</summary>
            public bool Administrators, Same;
            /// <summary>QuarantineContent.Kept before it moved and after, and the mark for its seal; null = it gets none.</summary>
            public string Kept, Now, Seal;
            public bool Moved, Reached, Differs;
            /// <summary>DiskLog.End after its rename.</summary>
            public long Last;
            /// <summary>What went wrong with this one, as the beginning of a sentence.</summary>
            public string Failed;

            public void LetGo()
            {
                if (Handle != null) Handle.Dispose();
                Handle = null;
            }
        }

        /// <summary>
        /// Moves those of the wishes that can go together, each disk apart. What is not in the answer has not been touched and goes by `Put`:
        /// folders, files with more names, those in use, too few of them, and whatever else is not as it was expected.
        /// </summary>
        public Dictionary<int, QuarantineOutcome> PutTogether(IList<QuarantineWish> wishes, string reason, IList<string> keep, QuarantineAccess who)
        {
            Dictionary<int, QuarantineOutcome> done = new Dictionary<int, QuarantineOutcome>();
            foreach (KeyValuePair<string, List<int>> disk in Together(wishes))
                for (int from = 0; from < disk.Value.Count; from += QuarantineGroupId.Most)
                {
                    List<int> some = disk.Value.GetRange(from, Math.Min(QuarantineGroupId.Most, disk.Value.Count - from));
                    PutGroup(Disk(disk.Key), some, wishes, reason, keep, who, done);
                }
            return done;
        }

        /// <summary>By the letter of the disk. A guess by the file table, as `Apart`: everything is checked again when it is claimed.</summary>
        Dictionary<string, List<int>> Together(IList<QuarantineWish> wishes)
        {
            const int longPath = 500;
            Dictionary<string, List<int>> all = new Dictionary<string, List<int>>();
            if (wishes.Count < QuarantineGroupId.Fewest) return all;
            HashSet<string> paths = new HashSet<string>(StringComparer.OrdinalIgnoreCase), seen = new HashSet<string>(StringComparer.OrdinalIgnoreCase);
            foreach (QuarantineWish w in wishes) paths.Add(w.Path);
            Exception why;
            for (int i = 0; i < wishes.Count; i++)
            {
                QuarantineWish w = wishes[i];
                if (w.Files != 1 || w.Path.Length < 4 || w.Path.Length > longPath || w.Path[1] != ':' || !seen.Add(w.Path) || Inside(w.Path, paths)) continue;
                string letter = w.Path.Substring(0, 1).ToUpperInvariant();
                bool plain = false;
                Went(delegate() { plain = QuarantineGroupCounter.Plain(VolumeOf(Disk(letter)).Facts(w.Reference)); }, out why);
                if (!plain) continue;
                List<int> here;
                if (!all.TryGetValue(letter, out here)) all[letter] = here = new List<int>();
                here.Add(i);
            }
            foreach (string letter in new List<string>(all.Keys)) if (all[letter].Count < QuarantineGroupId.Fewest) all.Remove(letter);
            return all;
        }

        /// <summary>A folder above it is on the list as well: which of the two goes first matters then.</summary>
        static bool Inside(string path, HashSet<string> paths)
        {
            for (int at = path.LastIndexOf('\\'); at > 0; at = path.LastIndexOf('\\', at - 1)) if (paths.Contains(path.Substring(0, at))) return true;
            return false;
        }

        /// <summary>
        /// The checks of `Put` about one of them, in the same order, and its claim. null = it does not go with the others: `why` says for which
        /// reason it stays in its place, or is null when that is for `Put` to find out.
        /// </summary>
        Arriving Claimed(QuarantineWish w, IList<string> keep, Levels levels, Asking rights, QuarantineMarks marks, string log, out Refusal why)
        {
            why = null;
            VolumeFacts v = Disk(w.Path.Substring(0, 1).ToUpperInvariant());
            QuarantineVolume volume = VolumeOf(v);
            string[] names = PathGuard.Parts(w.Path, true);
            Level from = levels.Of(names);
            RecordFacts f = from == null ? null : volume.Facts(w.Reference);
            if (!QuarantineGroupCounter.Plain(f) || f.Names[0].Parent != from.Number || !string.Equals(f.Names[0].Name, names[names.Length - 1], StringComparison.OrdinalIgnoreCase)) return null;
            string name = f.Names[0].Name, path = v.Letter + ":" + from.Path + "\\" + name;
#if RS_TEST
            if (!Protected.Within(path, config.TestRoot)) return null;
#endif
            Learn();
            string stays = Protected.Reason(path, config.Owner) ?? QuarantineRules.Reason(path, false, facts, keep);
            if (stays != null)
            {
                why = No(stays);
                return null;
            }
            if (!rights.MayTake(from, f, w.Reference, volume))
            {
                why = NoRightToTake();
                return null;
            }
            stays = levels.Stays(from);
            if (stays != null)
            {
                why = No(stays);
                return null;
            }
            if (from.Index < 0 && !levels.Sure(from)) return null;

            Arriving a = new Arriving();
            bool passed = false;
            try
            {
                QuarantinePoints.At("group.claim");
                // Nobody waits for one that is in use while all the others are held.
                if (NtFile.OpenExact(from.Handle, name, Native.DELETE | Attributes | ReadOwnerAndRights, NtFile.FILE_OPEN, QuarantineContent.OpenOptions, 0, out a.Handle) < 0) return null;
                BY_HANDLE_FILE_INFORMATION info;
                if (!Native.GetFileInformationByHandle(a.Handle, out info)) throw new Win32Exception();
                if (((long)info.FileIndexHigh << 32 | info.FileIndexLow) != w.Reference || info.NumberOfLinks != 1 || (info.FileAttributes & Native.ATTR_DIRECTORY) != 0) return null;
                if (!rights.MayTake(from, a.Handle))
                {
                    why = NoRightToTake();
                    return null;
                }
                a.Administrators = rights.Consented || !rights.MayPut(from, false);
                if (a.Administrators && log == null) return null;
                a.Same = a.Administrators || w.Stamp != null;
                QuarantineThing t = a.Thing = new QuarantineThing();
                QuarantineFile.Basic(a.Handle, t.Times, out t.Attributes);
                t.ShortName = NtFile.ShortName(a.Handle);
                // Once more: until now somebody could still change it.
                f = volume.Facts(w.Reference);
                if (!QuarantineGroupCounter.Plain(f) || f.Names[0].Parent != from.Number || f.Names[0].Name != name) return null;
                stays = QuarantineRules.InsideReason(name, false, f.Attributes, f.Tag);
                if (stays != null)
                {
                    why = No(stays);
                    return null;
                }
                if (f.Bytes != w.Bytes || (w.Stamp != null && marks.Stamp(f, w.Reference, t.Times[2], t.Times[3]) != w.Stamp)) return null;
                t.Name = name;
                t.Reference = w.Reference;
                t.Bytes = f.Bytes;
                a.From = from;
                a.Kept = marks.Kept(f, w.Reference);
                passed = true;
                return a;
            }
            finally { if (!passed) a.LetGo(); }
        }

        void PutGroup(VolumeFacts v, List<int> some, IList<QuarantineWish> wishes, string reason, IList<string> keep, QuarantineAccess who, Dictionary<int, QuarantineOutcome> done)
        {
            List<Arriving> all = new List<Arriving>();
            Levels levels = null;
            QuarantineGroup g = null;
            QuarantineStore store = null;
            FileStream seal = null;
            string log = null;
            Exception failed;
            using (QuarantineMarks marks = new QuarantineMarks())
                try
                {
                    bool ready = false;
                    Went(delegate()
                    {
                        levels = new Levels(v, VolumeOf(v), true);
                        log = VolumeOf(v).Log;
                        Asking rights = new Asking(who);
                        foreach (int i in some)
                        {
                            Arriving a = null;
                            Refusal why = null;
                            Exception other;
                            if (!Went(delegate() { a = Claimed(wishes[i], keep, levels, rights, marks, log, out why); }, out other)) continue;
                            if (why != null) done[i] = new QuarantineOutcome { Why = why };
                            if (a == null) continue;
                            a.I = i;
                            all.Add(a);
                        }
                        if (all.Count < QuarantineGroupId.Fewest) return;
                        QuarantinePoints.At("group.claimed");
                        QuarantineGroupMeta m = Described(all, reason, log == null);
                        byte[] text = Lines.Bytes(m.ToJson());
                        if (!Says(text, m)) return;
                        store = StoreOf(v, true);
                        g = store.CreateGroup(m, text);
                        if (log != null) seal = QuarantineSeal.BeginGroup(g.Id, g.MetaHash, log);
                        QuarantinePoints.At("group.meta");
                        ready = true;
                    }, out failed);
                    // Nothing has moved yet: each goes alone, and says itself what is wrong if it is still so.
                    if (failed != null) Log.Warn("grupa do kwarantanny: " + failed.Message);
                    if (ready) Move(store, g, seal, all, levels, marks, log, done);
                    else if (g != null)
                    {
                        if (seal != null) seal.Dispose();
                        QuarantineGroupTidy.Drop(store, g);
                    }
                }
                finally
                {
                    foreach (Arriving a in all) a.LetGo();
                    if (levels != null) levels.Dispose();
                }
        }

        /// <summary>Gives them their numbers: those of an administrator come last, because they move a few at a time.</summary>
        static QuarantineGroupMeta Described(List<Arriving> all, string reason, bool noLog)
        {
            List<Arriving> last = all.FindAll(delegate(Arriving a) { return a.Administrators; });
            all.RemoveAll(delegate(Arriving a) { return a.Administrators; });
            all.AddRange(last);
            QuarantineGroupMeta m = new QuarantineGroupMeta();
            m.Id = QuarantineGroupId.New();
            m.Reason = reason;
            m.MovedAtMs = Tickets.NowMs();
            m.NoLog = noLog;
            for (int n = 0; n < all.Count; n++)
            {
                Level from = all[n].From;
                if (from.Index < 0)
                {
                    from.Index = m.Folders.Count;
                    QuarantinePlaceBefore place = new QuarantinePlaceBefore();
                    place.Path = from.Path;
                    for (Level l = from; l != null; l = l.Above) place.Parents.Insert(0, new QuarantineParent { Name = l.Name, Security = l.Security });
                    m.Folders.Add(place);
                }
                all[n].Thing.N = n;
                all[n].Thing.Folder = from.Index;
                m.Things.Add(all[n].Thing);
            }
            return m;
        }

        /// <summary>
        /// The text is read as it will be read later, before anything depends on it: one thing it cannot say right would take the way back from
        /// all of them.
        /// </summary>
        static bool Says(byte[] text, QuarantineGroupMeta m)
        {
            try
            {
                if (text.Length <= QuarantineGroupMeta.MostBytes)
                {
                    QuarantineGroupMeta read = QuarantineGroupMeta.Parse(new UTF8Encoding(false, true).GetString(text).TrimEnd('\n'), m.Id);
                    bool same = read.Things.Count == m.Things.Count;
                    for (int i = 0; i < m.Things.Count && same; i++) same = read.PathOf(read.Things[i]) == m.PathOf(m.Things[i]) && read.Things[i].Reference == m.Things[i].Reference;
                    if (same) return true;
                }
            }
            catch (FormatException e) { Log.Warn("opis grupy: " + e.Message); }
            catch (DecoderFallbackException e) { Log.Warn("opis grupy: " + e.Message); }
            return false;
        }

        /// <summary>
        /// The renames, and then the look at what came: as QuarantineMover.Move and Settle. Those of an administrator go a few at a time, each
        /// few with their seals on the disk before the next: one without a seal does not go back by itself, and a loss of power may leave
        /// only so many of them (T754).
        /// </summary>
        void Move(QuarantineStore store, QuarantineGroup g, FileStream seal, List<Arriving> all, Levels levels, QuarantineMarks marks, string log, Dictionary<int, QuarantineOutcome> done)
        {
            const int few = 8;
            const string changed = "W ostatniej chwili coś się tu zmieniło";
            QuarantineVolume volume = VolumeOf(store.Volume);
            Coming c = new Coming();
            List<Returning> back = new List<Returning>();
            string failed = null;
            bool over = false;
            try
            {
                using (seal)
                using (QuarantineJournal.Many())
                {
                    // One wait for the disk is enough for the renames and for the words about them, when both are on the same one.
                    bool near = QuarantineJournal.On(store.Volume.Device);
                    long items = g.ItemsNumber;
                    int own = all.FindIndex(delegate(Arriving a) { return a.Administrators; });
                    if (own < 0) own = all.Count;
                    for (int from = 0, to; from < all.Count && failed == null; from = to)
                    {
                        to = from < own ? own : Math.Min(all.Count, from + few);
                        List<Arriving> part = all.GetRange(from, to - from);
                        for (int i = 0; i < part.Count; i++)
                        {
                            Renamed(g, part[i], log);
                            if (i == part.Count / 2) QuarantinePoints.At("group.half");
                        }
                        QuarantinePoints.At("group.moved");
                        if (!near) failed = Written(c, store.Volume.Letter, g.Settle);
                        QuarantinePoints.At("group.flushed");
                        part.RemoveAll(delegate(Arriving a) { return !a.Moved; });
                        bool touched = false;
                        Exception unsure;
                        Went(delegate()
                        {
                            QuarantinePoints.Asked("group.touched");
                            touched = log != null && g.Touched;
                        }, out unsure);
                        if (unsure != null) foreach (Arriving a in part) a.Failed = a.Failed ?? Unread(unsure.Message);
                        foreach (Arriving a in part) Compare(a, volume, marks, log, items, touched);
                        if (seal != null && failed == null) failed = Written(c, OfSeals, delegate()
                        {
                            string[] stamps = new string[to - from];
                            foreach (Arriving a in part) stamps[a.Thing.N - from] = a.Seal;
                            QuarantineSeal.Line(seal, QuarantineGroupSeal.Marks(g.Id, from, stamps), true);
                        });
                        QuarantinePoints.At("group.sealed");
                        foreach (Arriving a in part)
                        {
                            string id = QuarantineGroupId.Of(g.Id, a.Thing.N), why = failed ?? a.Failed;
                            QuarantineJournal.TryAddMoved(g.Meta.Of(a.Thing), store.Volume.Letter + ":" + g.Meta.PathOf(a.Thing));
                            if (why == null && !a.Differs) done[a.I] = new QuarantineOutcome { Id = id };
                            // Not to a place of an administrator: that is where it could do harm.
                            else if (a.Reached && a.Administrators) done[a.I] = new QuarantineOutcome { Why = new QuarantineStranded(id, changed + ". Rzecz leży w kwarantannie. " + QuarantineSeal.Touched) };
                            else
                            {
                                Returning r = new Returning();
                                r.Of = a;
                                r.Entry = g.Entry(id, a.Thing.N);
                                r.To = a.From;
                                r.Item = a.Handle;
                                a.Handle = null;
                                if (a.Administrators) r.Last = a.Last;
                                r.Kept = a.Now;
                                r.Reason = why ?? changed;
                                r.Code = why == null ? Codes.Changed : c.Full != null ? c.Full.Code : Codes.Failed;
                                back.Add(r);
                            }
                        }
                        QuarantinePoints.At("group.journal");
                    }
                }
                if (back.Count > 0) Withdraw(store, g, back, levels, c, done);
                over = true;
            }
            finally { if (!over) QuarantineJournal.Owed = true; }
            // None of them may have come at all. After a way back it has gone already, or stays until the journal knows of that.
            if (back.Count == 0) QuarantineGroupTidy.Drop(store, g);
        }

        /// <summary>One that Windows does not let go stays where it is, and goes alone after the others.</summary>
        static void Renamed(QuarantineGroup g, Arriving a, string log)
        {
            int status = NtFile.Move(a.Handle, g.Items, QuarantineGroupId.NameOf(a.Thing.N));
            if (status >= 0)
            {
                a.Moved = true;
                g.Came(a.Thing.N, a.Thing.Reference);
                // Whatever was done to it before it came has no higher number than this one.
                try { a.Last = log == null ? 0 : DiskLog.End(a.Handle); }
                catch (Win32Exception e) { a.Failed = Unread(e.Message); }
            }
            else Log.Warn("rzecz w grupie " + g.Id + ": " + NtFile.Error(status, "zmiana nazwy").Message);
            // The claim ends before the look at it: only then does Windows write what the rename changed to the file table.
            a.LetGo();
            if (a.Moved && a.Administrators) a.Handle = Held(g.Entry(QuarantineGroupId.Of(g.Id, a.Thing.N), a.Thing.N));
        }

        static string Unread(string why) { return "Po przeniesieniu nie udało się sprawdzić, czy to nadal ta sama rzecz (" + why + ")"; }

        /// <summary>As the beginning of `Settle`, from the file table alone. `touched`: somebody else had a way to the group.</summary>
        static void Compare(Arriving a, QuarantineVolume volume, QuarantineMarks marks, string log, long items, bool touched)
        {
            RecordFacts f = null;
            try { f = volume.Facts(a.Thing.Reference); }
            catch (Win32Exception e) { a.Failed = a.Failed ?? Unread(e.Message); }
            catch (BadRecord e) { a.Failed = a.Failed ?? Unread(e.Message); }
            a.Now = a.Kept;
            if (a.Failed != null) return;
            bool here = QuarantineGroupCounter.Plain(f) && f.Names[0].Parent == items;
            if (here) a.Now = marks.Kept(f, a.Thing.Reference);
            a.Reached = !here || (log != null && (touched || f.Usn != a.Last));
            a.Differs = !here || (a.Same && (a.Reached || a.Now != a.Kept));
            if (log != null && !a.Reached) a.Seal = QuarantineMarks.Top(marks.Seal(f, a.Thing.Reference));
        }

        /// <summary>As `Withdrawn`, for all that came and may not stay.</summary>
        void Withdraw(QuarantineStore store, QuarantineGroup g, List<Returning> back, Levels levels, Coming c, Dictionary<int, QuarantineOutcome> done)
        {
            foreach (Returning r in back)
            {
                Returning it = r;
                if (r.Item == null) Went(delegate() { it.Item = Item(it.Entry, 0); }, out it.Why);
            }
            GiveBack(store, g, back, levels, null);
            foreach (Returning r in back)
            {
                Exception why;
                if (r.Why == null) why = new Refusal(r.Code, r.Reason + ", więc wszystko wróciło na miejsce: " + r.Path + (c.Full == null ? "" : ". " + DiskFull.Advice));
                else if (r.Why is QuarantineLoose) why = r.Why;
                else why = Stayed(r.Entry.Id, r.Reason, r.Why.Message, r.Of.Administrators, r.Of.Seal == null);
                Log.Warn("cofnięcie " + r.Entry.Id + ": " + r.Reason);
                done[r.Of.I] = new QuarantineOutcome { Why = why };
            }
        }

        // ------------------------------------------------------------ and back

        /// <summary>A file of a group on its way out of the quarantine.</summary>
        sealed class Returning
        {
            public QuarantineEntry Entry;
            public SafeFileHandle Item;
            /// <summary>The folder it goes to, or the last one above it that is there.</summary>
            public Level To;
            public List<QuarantineParent> Gone = new List<QuarantineParent>();
            /// <summary>The only name it may get; null = any that is free.</summary>
            public string Agreed;
            /// <summary>As for QuarantineMover.GiveBack; `Kept` = what it was when it was counted.</summary>
            public long? Last;
            public string Kept;
            /// <summary>The name it gets, which try that is, and the whole path where it lies then.</summary>
            public string Name, Path;
            public int Try;
            /// <summary>It is out of the quarantine, also when `Why` says that it should not be.</summary>
            public bool Out;
            public Exception Why;

            /// <summary>Of one that has only just come: why it may not stay.</summary>
            public Arriving Of;
            public string Reason, Code;

            public void LetGo()
            {
                if (Item != null) Item.Dispose();
                Item = null;
            }
        }

        /// <summary>
        /// As `Restore`, for things of one group: how it ended with each, in the order of `back`. One that somebody has open right now goes after the
        /// others, so that they need not be held while it waits.
        /// </summary>
        public QuarantineOutcome[] RestoreTogether(QuarantineStore store, QuarantineGroup g, List<QuarantineWayBack> back, QuarantineAccess who)
        {
            QuarantineOutcome[] done = new QuarantineOutcome[back.Count];
            List<int> all = new List<int>(), later = new List<int>();
            for (int i = 0; i < back.Count; i++) all.Add(i);
            RestoreGroup(store, g, back, all, who, 1, done, later);
            foreach (int i in later) RestoreGroup(store, g, back, new List<int> { i }, who, patience.Tries, done, null);
            return done;
        }

        void RestoreGroup(QuarantineStore store, QuarantineGroup g, List<QuarantineWayBack> back, List<int> some, QuarantineAccess who, int tries, QuarantineOutcome[] done, List<int> later)
        {
            List<Returning> all = some.ConvertAll<Returning>(delegate { return new Returning(); });
            Exception failed;
            try
            {
                Went(delegate()
                {
                    QuarantinePoints.Asked("group.back.levels");
                    using (Levels levels = new Levels(store.Volume, VolumeOf(store.Volume), false))
                    {
                        Asking rights = new Asking(who);
                        for (int i = 0; i < some.Count; i++)
                        {
                            Returning r = all[i];
                            QuarantineWayBack way = back[some[i]];
                            Went(delegate() { Ready(r, store, way, who, levels, rights, tries); }, out r.Why);
                        }
                        // After all of them were looked at, so that no folder is made for things that do not come.
                        foreach (Returning one in all)
                        {
                            Returning r = one;
                            if (r.Why == null && r.Gone.Count > 0) Went(delegate() { r.To = MadeAgain(r, levels, who, rights); }, out r.Why);
                        }
                        GiveBack(store, g, all, levels, who);
                    }
                }, out failed);
            }
            finally { foreach (Returning r in all) r.LetGo(); }
            if (failed != null) Log.Warn("powrót grupy " + g.Id + ": " + failed.Message);
            for (int i = 0; i < some.Count; i++)
            {
                Returning r = all[i];
                // What is wrong with all of them is no answer about one that is in its place already.
                if (r.Why == null && !r.Out) r.Why = failed;
                if (later != null && r.Why is QuarantineBusy) later.Add(some[i]);
                else done[some[i]] = new QuarantineOutcome { Path = r.Path, Why = r.Why };
            }
        }

        /// <summary>The checks of `Restore` about one of them, in the same order, and its claim.</summary>
        void Ready(Returning r, QuarantineStore store, QuarantineWayBack back, QuarantineAccess who, Levels levels, Asking rights, int tries)
        {
            r.Entry = Leaving(store, back.Id);
            if (who == null)
            {
                NeedAgreed(r.Entry, store, back);
                r.Agreed = back.Path.Substring(back.Path.LastIndexOf('\\') + 1);
            }
            r.To = levels.Down(r.Entry.Meta.Parents, out r.Gone);
            if (!levels.Sure(r.To)) throw Elsewhere();
            if (!rights.MayPut(r.To, r.Gone.Count > 0)) throw NoRightToPut();
            r.Item = Item(r.Entry, who == null ? 0 : Native.SHARE_ALL, tries);
            if (QuarantineContent.ReferenceOf(r.Item) != r.Entry.Meta.Reference) throw No(QuarantineSeal.Touched);
            if (who != null) return;
            QuarantineContent was = Untouched(r.Entry, r.Item, store, tries);
            r.Last = was.Last;
            r.Kept = was.Kept;
        }

        /// <summary>null = things that are in this folder now lie where they should. One that cannot be looked at is not known to be it.</summary>
        static Refusal Unsure(Levels levels, Level to)
        {
            bool good = false;
            Exception unread;
            Went(delegate()
            {
                QuarantinePoints.Asked("group.back.sure");
                good = levels.Sure(to);
            }, out unread);
            if (unread == null) return good ? null : Elsewhere();
            Log.Warn("folder powrotu: " + unread.Message);
            return No("Po przywróceniu nie udało się sprawdzić folderu, z którego pochodzi ta rzecz (" + unread.Message + "), więc wróciła do kwarantanny.");
        }

        static Refusal Elsewhere() { return No("Folder, z którego pochodzi ta rzecz, prowadzi teraz gdzie indziej."); }

        /// <summary>One before it may have made some of these folders already.</summary>
        static Level MadeAgain(Returning r, Levels levels, QuarantineAccess who, Asking rights)
        {
            List<QuarantineParent> gone;
            Level at = levels.Down(r.Entry.Meta.Parents, out gone);
            if (!rights.MayPut(at, gone.Count > 0)) throw NoRightToPut();
            return levels.MakeAgain(at, gone, who);
        }

        /// <summary>The next name for it that nobody has there and no other thing of these was promised.</summary>
        static void Name(Returning r)
        {
            do
            {
                string path = Free(r.To.Handle, r.Entry.Meta, ref r.Try);
                r.Name = path.Substring(path.LastIndexOf('\\') + 1);
            }
            while (!r.To.Taken.Add(r.Name));
        }

        static Dictionary<int, object> NewNames(List<Returning> some)
        {
            Dictionary<int, object> names = new Dictionary<int, object>();
            foreach (Returning r in some) if (r.Name != r.Entry.Meta.Name) names[r.Entry.N] = r.Name;
            return names;
        }

        static List<int> Numbers(List<Returning> some) { return some.ConvertAll<int>(delegate(Returning r) { return r.Entry.N; }); }

        /// <summary>
        /// The way back of open things into folders that are there: as the other GiveBack, with one word on the disk before the first of them
        /// moves and one wait after the last. Those with `Why` already stay. What is known afterwards is in each of them.
        /// </summary>
        void GiveBack(QuarantineStore store, QuarantineGroup g, List<Returning> all, Levels levels, QuarantineAccess who)
        {
            Exception failed;
            foreach (Returning one in all)
            {
                Returning r = one;
                if (r.Why != null) continue;
                if (r.Agreed != null) r.Name = r.Agreed;
                else Went(delegate() { Name(r); }, out r.Why);
            }
            List<Returning> going = all.FindAll(delegate(Returning r) { return r.Why == null; });
            if (going.Count == 0) return;
            // Says, should the program end in the middle, that this was a restoring and under which names.
            Went(delegate()
            {
                g.Say(QuarantineGroupLog.Back, Numbers(going), NewNames(going), false);
                QuarantinePoints.At("group.back.written");
                g.Settle();
            }, out failed);
            if (failed != null)
            {
                foreach (Returning r in going) r.Why = failed;
                return;
            }
            QuarantinePoints.At("group.back.mark");
            bool over = false, taken = false;
            try
            {
                for (int i = 0; i < going.Count; i++)
                {
                    Returning r = going[i];
                    Went(delegate() { Back(store, g, r); }, out r.Why);
                    taken |= r.Why != null;
                    if (i == going.Count / 2) QuarantinePoints.At("group.back.half");
                }
                QuarantinePoints.At("group.back.moved");
                // Until the first thing came to it a folder could be empty, and an empty one can be made a link even while it is held.
                Dictionary<Level, Refusal> looked = new Dictionary<Level, Refusal>();
                foreach (Returning one in going)
                {
                    Returning r = one;
                    if (!r.Out || r.Why != null) continue;
                    Refusal elsewhere;
                    if (!looked.TryGetValue(r.To, out elsewhere)) looked[r.To] = elsewhere = Unsure(levels, r.To);
                    if (elsewhere == null) continue;
                    taken = true;
                    Went(delegate()
                    {
                        TakeBack(g, r);
                        throw elsewhere;
                    }, out r.Why);
                }
                foreach (Returning r in going) r.LetGo();
                List<Returning> back = going.FindAll(delegate(Returning r) { return r.Out; });
                // The log of NTFS keeps the order on one disk. On another one than that of the journal the lines could outlive the renames they tell of.
                string unsettled = back.Count == 0 || QuarantineJournal.On(store.Volume.Device) ? null : Written(null, store.Volume.Letter, g.Settle);
                QuarantinePoints.At("group.back.flushed");
                bool written = unsettled == null;
                using (QuarantineJournal.Many())
                    foreach (Returning r in back) written = written && QuarantineJournal.TryAddRestored(r.Entry.Id, r.Path, QuarantineSum.Came(r.Entry.Meta));
                written = written && (back.Count == 0 || QuarantineJournal.Save());
                QuarantinePoints.At("group.back.journal");
                if (written && back.Count > 0) g.Over(Numbers(back));
                if (taken) g.Unsay();
                // Of some that went before these the journal may still know nothing, and then the list here is all there is to write their lines from.
                if (written && g.Known(new HashSet<int>())) QuarantineGroupTidy.Drop(store, g);
                QuarantinePoints.At("group.back.done");
                over = written;
            }
            finally { if (!over) QuarantineJournal.Owed = true; }
        }

        /// <summary>As the other `Back`, and then the look at it in its place.</summary>
        void Back(QuarantineStore store, QuarantineGroup g, Returning r)
        {
            string above = store.Volume.Letter + ":" + r.Entry.Meta.Path.Substring(0, r.Entry.Meta.Path.LastIndexOf('\\') + 1);
            for (;;)
            {
                if (r.Last != null && (DiskLog.Last(r.Item) != r.Last || g.Touched)) throw No(QuarantineSeal.Touched);
                int status = Rename(r.Item, r.To.Handle, r.Name, patience);
                if (status >= 0) break;
                if (status != NtFile.STATUS_OBJECT_NAME_COLLISION) throw DiskFull.Refused(NtFile.Error(status, "zmiana nazwy"), store.Volume.Letter, "Windows nie pozwolił przywrócić tej rzeczy (", ").");
                if (r.Agreed != null) throw OtherThanAgreed();
                // Somebody took the name just now: the new one is on the disk before the thing gets it.
                Name(r);
                g.Say(QuarantineGroupLog.Back, new[] { r.Entry.N }, NewNames(new List<Returning> { r }), true);
                QuarantinePoints.At("group.back.other");
            }
            r.Out = true;
            r.Path = above + r.Name;
            g.Left(r.Entry.N);
            if (r.Last != null)
            {
                string unread;
                QuarantineContent there = There(r.To.Handle, r.Name, r.Entry.Meta, VolumeOf(store.Volume), out unread);
                if (there == null || there.Kept != r.Kept)
                {
                    TakeBack(g, r);
                    if (there != null) throw No(QuarantineSeal.Touched);
                    Written(null, OfSeals, delegate() { QuarantineSeal.DoubtOf(g.Id, r.Entry.N); });
                    throw No("Po przywróceniu nie udało się sprawdzić, czy to nadal ta sama rzecz (" + unread + "), więc wróciła do kwarantanny.");
                }
            }
            Finish(r.Item, r.Entry.Meta, r.Name);
        }

        /// <summary>Into the group again.</summary>
        void TakeBack(QuarantineGroup g, Returning r)
        {
            int status = Rename(r.Item, g.Items, QuarantineGroupId.NameOf(r.Entry.N), patience);
            if (status < 0) throw new QuarantineLoose(r.Path, NtFile.Error(status, "zmiana nazwy").Message);
            r.Out = false;
            g.Came(r.Entry.N, r.Entry.Meta.Reference);
        }
    }
}
