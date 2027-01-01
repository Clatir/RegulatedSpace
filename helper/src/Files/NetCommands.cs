// net.put, net.list, net.restore, net.weigh, net.purge and the network part of files.measure (docs/kontrakty.md 10): the
// quarantine of network disks. The service has no account on another computer, so all of it happens here, with the rights of
// the user, and a removal for good asks the service whether Windows has consented to exactly this.
using System;
using System.Collections.Generic;
using System.ComponentModel;
using System.IO;
using System.Security.Cryptography;
using System.Security.Principal;
using System.Text;
using System.Threading;
using Microsoft.Win32.SafeHandles;
using RegulatedSpace.Walk;

namespace RegulatedSpace.Files
{
    static class NetCommands
    {
        /// <summary>The ids of what lies on a network disk begin with this (src/shared/net.ts).</summary>
        public const string Prefix = "siec-";
        /// <summary>The same limits as those of the quarantine of this computer (QuarantineCommands).</summary>
        const int MostItems = 2000, MostPaths = 200, MostKeep = 5000, MostReason = 1000;
        public const int MostIds = 20000, MostText = 600 * 1024;
        /// <summary>One command that changes something at a time, as with the quarantine of this computer.</summary>
        static readonly object Changing = new object();
        /// <summary>A list that tidies up does it in a moment, and nobody has to hear of it.</summary>
        const int MomentMs = 3000;

        public static string Account()
        {
            using (WindowsIdentity me = WindowsIdentity.GetCurrent()) return me.User.Value;
        }

        // ------------------------------------------------------------ what was asked for

        static List<object> ListOf(Dictionary<string, object> args, string key, int most)
        {
            object v;
            List<object> list = args.TryGetValue(key, out v) ? v as List<object> : null;
            if (list == null || list.Count == 0) throw new Refusal(Codes.Argument, "Brak listy „" + key + "”.");
            if (list.Count > most) throw new Refusal(Codes.Argument, "Za dużo rzeczy naraz (najwyżej " + most + ").");
            return list;
        }

        public static List<string> Ids(Dictionary<string, object> args, int most)
        {
            List<string> ids = new List<string>();
            HashSet<string> once = new HashSet<string>();
            foreach (object o in ListOf(args, "ids", most))
            {
                string id = o as string;
                if (id == null || !id.StartsWith(Prefix, StringComparison.Ordinal) || !Tickets.ValidId(id.Substring(Prefix.Length))) throw new Refusal(Codes.Argument, "Nieprawidłowy numer rzeczy w kwarantannie.");
                id = id.Substring(Prefix.Length);
                if (once.Add(id)) ids.Add(id);
            }
            return ids;
        }

        static void Fits(IEnumerable<string> texts)
        {
            long all = 0;
            foreach (string t in texts) all += 3L * t.Length;
            if (all > MostText) throw new Refusal(Codes.Argument, "Za dużo rzeczy naraz. Podziel je na części.");
        }

        sealed class Wish
        {
            public string Path, Stamp;
            public long Bytes, Files, Written;
        }

        static List<Wish> Wishes(Dictionary<string, object> args)
        {
            List<Wish> all = new List<Wish>();
            foreach (object o in ListOf(args, "items", MostItems))
            {
                Dictionary<string, object> i = o as Dictionary<string, object>;
                Wish w = new Wish();
                w.Path = Json.Str(i, "path");
                w.Bytes = Json.Long(i, "bytes", -1);
                w.Files = Json.Long(i, "files", -1);
                w.Written = Json.Long(i, "mtime", -1);
                w.Stamp = Json.Str(i, "stamp");
                if (Json.Has(i, "stamp") && w.Stamp != null && !QuarantineContent.ValidStamp(w.Stamp)) throw new Refusal(Codes.Argument, "Nieprawidłowy znacznik na liście „items”.");
                if (w.Path == null || w.Bytes < 0 || w.Files < 0) throw new Refusal(Codes.Argument, "Nieprawidłowa pozycja na liście „items”.");
                all.Add(w);
            }
            Fits(all.ConvertAll<string>(delegate(Wish w) { return w.Path; }));
            return all;
        }

        /// <summary>The list has to be there: without it nobody knows whether the window asked.</summary>
        static List<string> Keep(Dictionary<string, object> args)
        {
            object v;
            List<object> list = args.TryGetValue("keep", out v) ? v as List<object> : null;
            if (list == null || list.Count > MostKeep) throw new Refusal(Codes.Argument, "Brak listy miejsc „nie ruszać”.");
            List<string> keep = new List<string>();
            foreach (object o in list)
            {
                string p = o as string;
                if (p == null || p.Length < 3 || !(p[1] == ':' && p[2] == '\\' || p[0] == '\\' && p[1] == '\\')) throw new Refusal(Codes.Argument, "Nieprawidłowe miejsce na liście „nie ruszać”.");
                keep.Add(p);
            }
            return keep;
        }

        // ------------------------------------------------------------ one after another

        /// <summary>Where the work on a list is, told by the thread that asks the server.</summary>
        public sealed class Turn
        {
            public int At = -1;
            /// <summary>What is the answer if the server falls silent now; null = nothing has happened to this thing.</summary>
            public JObj Said;

            /// <summary>From here on, until it is told anew.</summary>
            public void Is(JObj said) { NetAsk.Say(delegate() { Said = said; }); }
        }

        static void Failed(JObj one, Exception e)
        {
            Log.Error("dysk sieciowy: " + e);
            one.Set("code", Codes.Failed).Set("error", "Nie udało się: " + e.Message);
        }

        static JObj Each(JObj one, Action work)
        {
            try { work(); }
            catch (Refusal e) { one.Set("code", e.Code).Set("error", e.Message); }
            catch (Win32Exception e) { Failed(one, e); }
            catch (IOException e) { Failed(one, e); }
            catch (InvalidOperationException e) { Failed(one, e); }
            catch (UnauthorizedAccessException e) { Failed(one, e); }
            catch (System.Security.SecurityException e) { Failed(one, e); }
            return one;
        }

        /// <summary>The server fell silent while it changed the name: the thing is in one of two places, and the window counts it in neither.</summary>
        const string Unsure = "nie-wiadomo";
        const string Untouched = "Dysk sieciowy przestał odpowiadać, więc z tą rzeczą nic się nie stało. Spróbuj jeszcze raz, gdy wróci.";

        /// <summary>
        /// Things of one disk in their order, each with a result of its own. When the server falls silent, the one it was asked about
        /// says what is known of it, and the rest were not touched.
        /// </summary>
        public static void OneByOne(JObj[] results, List<int> which, Func<int, JObj> named, Action<int, JObj, Turn> work)
        {
            Turn turn = new Turn();
            int gone = 0;
            NetAsk.Run(NetAsk.PatienceMs, delegate()
            {
                foreach (int i in which)
                {
                    int n = i;
                    NetAsk.Say(delegate() { turn.At = n; turn.Said = null; });
                    JObj one = named(n);
                    Each(one, delegate()
                    {
                        try
                        {
                            work(n, one, turn);
                            gone = 0;
                        }
                        catch (NetGone e)
                        {
                            gone++;
                            if (turn.Said == null) throw new Refusal(Codes.Failed, e.Message + " Z tą rzeczą nic się nie stało. Spróbuj jeszcze raz, gdy dysk wróci.");
                            one = turn.Said;
                        }
                    });
                    NetAsk.Say(delegate() { results[n] = one; });
                    // Once is a server that began anew. Twice is one that is away, and each question to it takes half a minute.
                    if (gone == 2) return;
                }
            });
            foreach (int i in which)
                if (results[i] == null) results[i] = i == turn.At && turn.Said != null ? turn.Said : named(i).Set("code", Codes.Failed).Set("error", Untouched);
        }

        /// <summary>The places on the list by the disk they lie on; what has none is left out.</summary>
        public static List<List<int>> ByDisk(IList<NetDisk> disks)
        {
            Dictionary<NetDisk, List<int>> all = new Dictionary<NetDisk, List<int>>();
            List<List<int>> order = new List<List<int>>();
            for (int i = 0; i < disks.Count; i++)
            {
                if (disks[i] == null) continue;
                List<int> of;
                if (!all.TryGetValue(disks[i], out of)) order.Add(all[disks[i]] = of = new List<int>());
                of.Add(i);
            }
            return order;
        }

        public static void Alone(Action work)
        {
            if (!Monitor.TryEnter(Changing, MomentMs)) throw new Refusal(Codes.Busy, "Trwa inna operacja na kwarantannie. Poczekaj, aż się skończy.");
            try
            {
                QuarantinePoints.Begin();
                work();
            }
            finally { Monitor.Exit(Changing); }
        }

        /// <summary>Only while nothing else is changed; otherwise not at all.</summary>
        public static void Meanwhile(Action work)
        {
            if (!Monitor.TryEnter(Changing)) return;
            try { work(); }
            finally { Monitor.Exit(Changing); }
        }

        // ------------------------------------------------------------ files.measure

        public static bool HasNetwork(IList<object> paths)
        {
            if (paths != null) foreach (object o in paths) if (o is string && NetLetters.PlaceOf((string)o) != null) return true;
            return false;
        }

        static List<string> Paths(Dictionary<string, object> m, string key)
        {
            List<string> paths = new List<string>();
            foreach (object o in ListOf(m, key, MostPaths))
            {
                if (!(o is string)) throw new Refusal(Codes.Argument, "Nieprawidłowa ścieżka na liście „" + key + "”.");
                paths.Add((string)o);
            }
            Fits(paths);
            return paths;
        }

        /// <summary>The service answers for the disks of this computer and this for the others; the answers in the order of the question.</summary>
        public static void Measure(JObj r, Dictionary<string, object> m)
        {
            List<string> paths = Paths(m, "paths"), beside = m.ContainsKey("beside") ? Paths(m, "beside") : new List<string>();
            bool leaving = Json.Bool(m, "leaving", false);
            long seconds = Json.Long(m, "seconds", LocalSeconds);
            if (seconds < 1 || seconds > MostSeconds) throw new Refusal(Codes.Argument, "Nieprawidłowy limit czasu.");
            NetDisks all = new NetDisks(Account(), new string[0]);
            List<int> localPaths = new List<int>(), localBeside = new List<int>();
            DatabaseFiles files = new DatabaseFiles();
            // First, as in the service: what is born later beside a file already counted is a change after the question anyway.
            JObj[] names = Far(all, beside, false, localBeside, delegate(NetDisk disk, string rest, JObj one)
            {
                int cut = rest.LastIndexOf('\\');
                string why = disk.Rules.PlaceReason(rest);
                if (why != null) throw new Refusal(Codes.Refused, why);
                using (NetWay way = new NetWay(disk, cut < 0 ? "" : rest.Substring(0, cut), false))
                    one.Set("names", files.Of(disk.List(way.Folder, way.Folder).ConvertAll<string>(delegate(FolderEntry e) { return e.Name; })));
            });
            JObj[] items = Far(all, paths, leaving, localPaths, delegate(NetDisk disk, string rest, JObj one)
            {
                using (NetThing t = new NetThing(disk, rest, leaving))
                {
                    NetContent c = t.Count(leaving);
                    if (c.Unsure != null) one.Set("note", NetPurge.UnsureNote);
                    one.Set("dir", t.Directory).Set("record", 0).Set("seq", 0).Set("bytes", c.Bytes).Set("files", c.Files).Set("stamp", c.Stamp).Set("newest", (c.NewestDate - UnixEpoch) / 10000);
                }
            });
            List<object> said = new List<object>(items), named = new List<object>(names);
            if (localPaths.Count > 0)
            {
                JObj call = new JObj().Set("cmd", "files.measure").Set("paths", localPaths.ConvertAll<object>(delegate(int i) { return paths[i]; })).Set("leaving", leaving).Set("seconds", seconds);
                if (m.ContainsKey("measureId")) call.Set("measureId", Json.Str(m, "measureId"));
                if (localBeside.Count > 0) call.Set("beside", localBeside.ConvertAll<object>(delegate(int i) { return beside[i]; }));
                Dictionary<string, object> answer = NetService.Ask(call, (int)seconds * 1000 + NetService.AnswerMs - LocalSeconds * 1000);
                Put(answer, "items", localPaths, said);
                // A service from before this question says nothing of it, and neither does this answer then.
                if (localBeside.Count > 0 && !answer.ContainsKey("beside")) named = null;
                else if (localBeside.Count > 0) Put(answer, "beside", localBeside, named);
            }
            else if (localBeside.Count > 0) throw new Refusal(Codes.Argument, "O folder na dysku tego komputera można spytać tylko razem z plikami z takiego dysku.");
            r.Set("items", said);
            if (beside.Count > 0 && named != null) r.Set("beside", named);
        }

        /// <summary>Less than NetService waits, so what was counted by then is not lost with the rest.</summary>
        const int LocalSeconds = 100;
        public const int MostSeconds = 3600;

        /// <summary>The work for each path on a network disk, disk after disk; the places of the others go to `local`.</summary>
        static JObj[] Far(NetDisks all, List<string> paths, bool leaving, List<int> local, Action<NetDisk, string, JObj> work)
        {
            JObj[] results = new JObj[paths.Count];
            NetDisk[] disks = new NetDisk[paths.Count];
            string[] rests = new string[paths.Count];
            for (int i = 0; i < paths.Count; i++)
            {
                int n = i;
                if (NetLetters.PlaceOf(paths[i]) == null) { local.Add(i); continue; }
                JObj no = Each(new JObj().Set("path", paths[i]), delegate() { disks[n] = all.Find(paths[n], leaving, out rests[n]); if (leaving) disks[n].Coming.Add(rests[n]); });
                if (disks[i] == null) results[i] = no;
            }
            foreach (List<int> which in ByDisk(disks))
                OneByOne(results, which, delegate(int i) { return new JObj().Set("path", paths[i]); }, delegate(int i, JObj one, Turn turn) { work(disks[i], rests[i], one); });
            return results;
        }

        static void Put(Dictionary<string, object> answer, string key, List<int> at, List<object> into)
        {
            List<object> answers = answer[key] as List<object>;
            if (answers == null || answers.Count != at.Count) throw new Refusal(Codes.Failed, "Usługa pomocnika odpowiedziała niezrozumiale.");
            for (int i = 0; i < answers.Count; i++) into[at[i]] = answers[i];
        }

        const long UnixEpoch = 116444736000000000L;

        // ------------------------------------------------------------ net.put

        public static void Put(JObj r, Dictionary<string, object> m)
        {
            List<Wish> wishes = Wishes(m);
            string reason = Json.Str(m, "reason"), me = Account();
            if (reason == null || reason.Length > MostReason) throw new Refusal(Codes.Argument, "Brak powodu przeniesienia albo jest za długi.");
            List<string> keep = Keep(m);
            JObj[] results = new JObj[wishes.Count];
            Alone(delegate()
            {
                NetDisk[] disks = new NetDisk[wishes.Count];
                string[] rests = new string[wishes.Count];
                NetDisks all = new NetDisks(me, keep);
                for (int i = 0; i < wishes.Count; i++)
                {
                    int n = i;
                    JObj no = Each(new JObj().Set("path", wishes[i].Path), delegate() { disks[n] = all.Find(wishes[n].Path, true, out rests[n]); disks[n].Coming.Add(rests[n]); });
                    if (disks[i] == null) results[i] = no;
                }
                foreach (List<int> which in ByDisk(disks))
                    OneByOne(results, which, delegate(int i) { return new JObj().Set("path", wishes[i].Path); }, delegate(int i, JObj one, Turn turn)
                    {
                        PutOne(disks[i], rests[i], wishes[i], reason, me, one, turn);
                    });
            });
            r.Set("results", new List<object>(results));
        }

        /// <summary>As WalkScan.Seconds writes a date into the scan: 0 = the server told none that makes sense.</summary>
        static long Seconds(long fileTime)
        {
            long s = (fileTime - UnixEpoch) / 10000000;
            return s <= 0 || s > uint.MaxValue ? 0 : s;
        }

        static Refusal Changed(string why) { return new Refusal(Codes.Changed, why); }

        static void PutOne(NetDisk disk, string rest, Wish w, string reason, string me, JObj one, Turn turn)
        {
            using (NetThing t = new NetThing(disk, rest, true))
            {
                int error;
                // Held before it is counted, so that what is counted is what moves.
                using (SafeFileHandle h = NetFile.Try(t.Path, Native.DELETE | Native.FILE_READ_ATTRIBUTES, NetFile.Stay, out error))
                {
                    if (h == null) throw NetFile.Problem(error, t.Path);
                    OfflineFiles.Refuse(h);
                    BY_HANDLE_FILE_INFORMATION info = NetFile.Info(h, t.Path);
                    if (!NetFile.Same(info, t.Top)) throw Changed("Ten plik zmienia się w tej chwili. Zamknij program, który go zapisuje, i spróbuj jeszcze raz.");
                    if (!t.Directory && w.Stamp == null)
                    {
                        if (w.Written < 0) throw new Refusal(Codes.Argument, "Brak daty pliku na liście „items”.");
                        if (Seconds(t.Top.Modified) != w.Written / 1000) throw Changed("Pod tą nazwą jest teraz inny plik niż podczas skanu. Zeskanuj dysk jeszcze raz.");
                    }
                    NetContent c = t.Count(true);
                    bool shared = !t.Directory && info.NumberOfLinks > 1;
                    if (w.Stamp != null && c.Stamp != w.Stamp) throw Changed("Od ostatniego sprawdzenia coś się tu zmieniło. Nic nie zostało przeniesione.");
                    if ((c.Files != w.Files || c.Bytes != w.Bytes) && !(shared = w.Stamp == null && t.Elsewhere(c, w.Files, w.Bytes))) throw Changed("Zawartość jest inna niż podczas skanu. Zeskanuj dysk jeszcze raz.");
                    QuarantinePoints.At("net.put.checked");

                    NetMeta meta = new NetMeta();
                    meta.Owner = me;
                    meta.Rel = t.Rest;
                    meta.Share = disk.Place.Address;
                    meta.Reason = reason;
                    meta.MovedAtMs = Tickets.NowMs();
                    meta.Files = c.Files;
                    meta.Bytes = c.Bytes;
                    meta.Stamp = c.Stamp;
                    meta.Content = c.Content;
                    meta.Newest = Math.Max(0, c.NewestFile);
                    meta.Directory = t.Directory;
                    meta.Shared = shared;
                    meta.Links = c.Link != null;
                    string id = Guid.NewGuid().ToString("N");
                    JObj done = new JObj().Set("path", w.Path).Set("id", Prefix + id);
                    if (shared) done.Set("shared", true);
                    using (NetRoom room = new NetRoom(disk, id, meta))
                    {
                        turn.Is(new JObj().Set("path", w.Path).Set("code", Unsure).Set("error", "Dysk sieciowy przestał odpowiadać w trakcie przenoszenia. Nie wiadomo, czy ta rzecz jest już w kwarantannie. Nic nie zginęło: gdy dysk wróci, będzie tam albo na swoim miejscu."));
                        error = NetFile.Rename(h, room.Item, t.Directory);
                        if (error != 0)
                        {
                            // The answer got lost on the way, not the question: then only the disk itself can say.
                            if (!FolderReader.Gone(error) || NetFile.Exists(room.Item) != true)
                            {
                                bool? there = FolderReader.Gone(error) ? NetFile.Exists(t.Path) : true;
                                if (there != true) throw NetFile.Problem(error, t.Path);
                                turn.Is(null);
                                room.Undo();
                                throw Refused(error, t.Path, t.Directory);
                            }
                        }
                        turn.Is(done);
                        QuarantinePoints.At("net.put.moved");
                    }
                    one.Set("id", Prefix + id);
                    if (shared) one.Set("shared", true);
                    NetList.SeenOn(id, disk);
                }
            }
        }

        static Refusal Refused(int error, string path, bool folder)
        {
            // It let itself be opened for this, so the right is there; Windows refuses a folder so when something below it is open.
            if (folder && NetFile.Denied(error)) return new Refusal(QuarantineExit.InUse, "Serwer nie pozwala teraz przenieść tego folderu. Najczęściej to znaczy, że coś w nim jest otwarte, na tym komputerze albo na innym. Zamknij to i spróbuj jeszcze raz.");
            if (FolderReader.Gone(error)) return new Refusal(Codes.Failed, Untouched);
            return NetFile.Problem(error, path);
        }

        // ------------------------------------------------------------ net.restore

        public static void Restore(JObj r, Dictionary<string, object> m)
        {
            List<string> ids = Ids(m, MostIds);
            Dictionary<string, string> expected = Expected(m);
            string me = Account();
            JObj[] results = new JObj[ids.Count];
            Alone(delegate()
            {
                Refusal[] why;
                NetDisk[] disks = NetList.Where(new NetDisks(me, new string[0]), ids, out why);
                for (int i = 0; i < ids.Count; i++) if (disks[i] == null) results[i] = new JObj().Set("id", Prefix + ids[i]).Set("code", why[i].Code).Set("error", why[i].Message);
                foreach (List<int> which in ByDisk(disks))
                    OneByOne(results, which, delegate(int i) { return new JObj().Set("id", Prefix + ids[i]); }, delegate(int i, JObj one, Turn turn) { RestoreOne(disks[i], ids[i], expected.ContainsKey(ids[i]) ? expected[ids[i]] : null, me, one, turn); });
            });
            r.Set("results", new List<object>(results));
        }

        /// <summary>Where each of these goes back to, as the person was asked; without the letter, because the disk may have another one by now.</summary>
        static Dictionary<string, string> Expected(Dictionary<string, object> m)
        {
            Dictionary<string, string> all = new Dictionary<string, string>();
            if (!m.ContainsKey("expect")) return all;
            List<object> ids = ListOf(m, "ids", MostIds), paths = m["expect"] as List<object>;
            if (paths == null || paths.Count != ids.Count) throw new Refusal(Codes.Argument, "Lista „expect” nie pasuje do listy „ids”.");
            for (int i = 0; i < ids.Count; i++)
            {
                if (paths[i] == null) continue;
                NetPlace p = NetPlace.Of(paths[i] as string, delegate(string letter) { return ""; });
                if (p == null) throw new Refusal(Codes.Argument, "Nieprawidłowa ścieżka na liście „expect”.");
                all[((string)ids[i]).Substring(Prefix.Length)] = p.Rest;
            }
            return all;
        }

        static void RestoreOne(NetDisk disk, string id, string expected, string me, JObj one, Turn turn)
        {
            using (NetWay store = NetStore.Need(disk))
            using (NetHeld entry = NetStore.Mine(disk, store, id, me))
            {
                NetMeta meta = entry.Meta;
                // Whoever may write on the share can write another place into the description after the question was read.
                if (expected != null && !string.Equals(expected, meta.Rel, StringComparison.OrdinalIgnoreCase)) throw Changed("Ta rzecz ma teraz zapisane inne miejsce powrotu niż w pytaniu: „" + disk.Place.Root + meta.Rel + "”. Nic się nie zmieniło. Odśwież listę i zdecyduj jeszcze raz.");
                string why = disk.Rules.SystemReason(meta.Rel), item = entry.Folder + "\\" + NetMeta.Item;
                if (why != null) throw new Refusal(Codes.Refused, why);
                bool folder = (entry.Thing.Attributes & Native.ATTR_DIRECTORY) != 0;
                int cut = meta.Rel.LastIndexOf('\\'), error;
                if (folder && entry.Purging) NetRemoval.Mend(NetFile.Hands(disk), disk.Count(entry.Thing, item, new FolderEntry[0], entry.Place, entry.Proven, false).Top, item, NetDisk.AsideOf(id));
                using (SafeFileHandle h = NetFile.Try(item, Native.DELETE | Native.FILE_READ_ATTRIBUTES, NetFile.Stay, out error))
                {
                    if (h == null) throw NetFile.Problem(error, disk.Place.Root + meta.Rel);
                    OfflineFiles.Refuse(h);
                    if (!NetFile.Same(NetFile.Info(h, item), entry.Thing)) throw Changed("Ta rzecz zmienia się w tej chwili. Spróbuj jeszcze raz.");
                    using (NetWay way = new NetWay(disk, cut < 0 ? "" : meta.Rel.Substring(0, cut), true))
                    {
                        QuarantinePoints.At("net.back.folders");
                        string back = null;
                        turn.Is(new JObj().Set("id", Prefix + id).Set("code", Unsure).Set("error", "Dysk sieciowy przestał odpowiadać w trakcie przywracania. Nie wiadomo, czy ta rzecz wróciła na swoje miejsce. Nic nie zginęło: gdy dysk wróci, będzie tam albo nadal w kwarantannie."));
                        for (int attempt = 0; back == null; attempt++)
                        {
                            string to = way.Folder + "\\" + QuarantineRules.NextName(meta.Name, folder, attempt);
                            error = NetFile.Rename(h, to, folder);
                            if (NetFile.Taken(error) && attempt < 1000) continue;
                            if (FolderReader.Gone(error))
                            {
                                bool? still = NetFile.Exists(item);
                                if (still == null) throw NetFile.Problem(error, item);
                                if (still == false) error = 0;
                            }
                            if (error == 0) { back = to; break; }
                            turn.Is(null);
                            // Held, they do not go.
                            way.Dispose();
                            way.Unmake();
                            throw Refused(error, disk.Place.Root + meta.Rel, folder);
                        }
                        // The path may begin with another letter than the one it left by, so the window cannot tell from it.
                        bool renamed = back != way.Folder + "\\" + meta.Name;
                        JObj returned = new JObj().Set("id", Prefix + id);
                        foreach (JObj o in new[] { returned, one })
                        {
                            o.Set("path", back);
                            if (renamed) o.Set("renamed", true);
                        }
                        turn.Is(returned);
                        QuarantinePoints.At("net.back.moved");
                    }
                }
                // It is back, whatever becomes of the description: a list would clear it away.
                try { NetStore.Close(store, entry, me); }
                catch (Refusal e) { Log.Warn("wpis kwarantanny " + id + ": " + e.Message); }
            }
        }
    }

    /// <summary>A file or a folder on a network disk, looked at by the way that leads to it, which is held meanwhile.</summary>
    sealed class NetThing : IDisposable
    {
        readonly NetDisk disk;
        readonly NetWay way;
        /// <summary>As its folder lists it.</summary>
        public readonly FolderEntry Top;

        public bool Directory { get { return (Top.Attributes & Native.ATTR_DIRECTORY) != 0; } }
        public string Path { get { return way.Folder + "\\" + Top.Name; } }
        /// <summary>From the root of the disk, as the names are written there.</summary>
        public string Rest { get { return (way.Rest.Length == 0 ? "" : way.Rest + "\\") + Top.Name; } }

        /// <summary>`leaving` = it is to be taken away, so all the rules for that; otherwise only those of places nobody looks into.</summary>
        public NetThing(NetDisk disk, string rest, bool leaving)
        {
            this.disk = disk;
            int cut = rest.LastIndexOf('\\');
            way = new NetWay(disk, cut < 0 ? "" : rest.Substring(0, cut), false);
            bool passed = false;
            try
            {
                Top = way.Find(rest.Substring(cut + 1));
                if (NetEntry.Link(Top)) throw new Refusal(Codes.Refused, "To dowiązanie do innego miejsca, a nie plik ani folder.");
                string other = disk.Double(way.Folder, Top.Name, Names);
                if (other != null) throw new Refusal(Codes.Refused, "„" + Top.Name + "” i „" + other + "” to na serwerze ta sama rzecz pod dwiema nazwami. Jedna z nich jest skrótem, a serwer nie mówi która, więc program jej nie rusza. Usuń skrót na samym serwerze.");
                string why = leaving ? disk.Rules.Reason(Rest, Directory) ?? QuarantineRules.InsideReason(Top.Name, Directory, Top.Attributes, NetEntry.TagOf(Top)) ?? disk.AboveReason(way.Folder) ?? disk.OwnReason(Rest) : disk.Rules.PlaceReason(Rest);
                if (why != null) throw new Refusal(Codes.Refused, why);
                passed = true;
            }
            finally { if (!passed) way.Dispose(); }
        }

        uint Names()
        {
            int error;
            if (Directory) return 1;
            using (SafeFileHandle h = NetFile.Try(Path, Native.FILE_READ_ATTRIBUTES, Native.SHARE_ALL, out error))
            {
                if (h == null) throw NetFile.Problem(error, Path);
                return NetFile.Info(h, Path).NumberOfLinks;
            }
        }

        public NetContent Count(bool rules)
        {
            NetContent c = disk.Count(Top, Path, way.Above, way.Place, false, rules);
            if (Directory && c.Top.Inside == null) throw new Refusal(Codes.Refused, "To dowiązanie do innego miejsca, a nie plik ani folder.");
            return c;
        }

        /// <summary>
        /// The scan counts a file with several names once, wherever on the disk it met the first of them, so a folder with another
        /// of the names had less there. True = that explains the numbers of the scan.
        /// </summary>
        public bool Elsewhere(NetContent c, long files, long bytes)
        {
            if (files > c.Files || bytes > c.Bytes) return false;
            long most = 0, size = 0;
            Stack<KeyValuePair<NetEntry, string>> waiting = new Stack<KeyValuePair<NetEntry, string>>();
            waiting.Push(new KeyValuePair<NetEntry, string>(c.Top, Path));
            while (waiting.Count > 0)
            {
                KeyValuePair<NetEntry, string> at = waiting.Pop();
                if (at.Key.Inside != null) foreach (NetEntry e in at.Key.Inside) waiting.Push(new KeyValuePair<NetEntry, string>(e, at.Value + "\\" + e.Facts.Name));
                if (at.Key.Directory || at.Key.Again || NetEntry.Link(at.Key.Facts)) continue;
                int error;
                using (SafeFileHandle h = NetFile.Try(at.Value, Native.FILE_READ_ATTRIBUTES, Native.SHARE_ALL, out error))
                {
                    if (h == null) throw NetFile.Problem(error, at.Value);
                    if (NetFile.Info(h, at.Value).NumberOfLinks < 2) continue;
                    most++;
                    size += Math.Max(0, at.Key.Facts.Alloc);
                }
            }
            return most > 0 && files >= c.Files - most && bytes >= c.Bytes - size;
        }

        public void Dispose() { way.Dispose(); }
    }
}
