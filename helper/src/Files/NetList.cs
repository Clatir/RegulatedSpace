// net.list: what this account has in the quarantines of all connected network disks (docs/kontrakty.md 10). All disks are
// asked at once, and one that does not answer is a sentence in `gaps`, never a list that waits.
using System;
using System.Collections.Generic;
using System.Threading;
using RegulatedSpace.Walk;

namespace RegulatedSpace.Files
{
    static class NetList
    {
        /// <summary>As long as the list of disks waits for a network disk (DiskList).</summary>
        public const int SilentMs = 8000;
        /// <summary>Of one disk: anybody may lay thousands of folders there.</summary>
        const int MostGaps = 20;
        /// <summary>Of all disks, beside the things themselves (NetCommands.MostText).</summary>
        const int MostGapText = 150 * 1024;
        public const int Threads = 8;

        /// <summary>Where each thing was seen last: then only that disk is asked about it, and not one that is asleep.</summary>
        static readonly Dictionary<string, string> Seen = new Dictionary<string, string>();

        public static void SeenOn(string id, NetDisk disk) { lock (Seen) Seen[id] = disk.Address; }

        /// <summary>
        /// What was counted when a thing was weighed, for the time of this agent. The description beside it can be changed by whoever
        /// may write there, and a server can find a smaller place for the same files, so the list then says what is really there.
        /// </summary>
        static readonly Dictionary<string, long[]> Weighed_ = new Dictionary<string, long[]>();

        public static void Weighed(string id, NetContent c)
        {
            lock (Weighed_)
            {
                if (Weighed_.Count > 20000) Weighed_.Clear();
                Weighed_[id] = new[] { c.Files, c.Bytes };
            }
        }

        /// <summary>What one disk has said.</summary>
        sealed class Found
        {
            public NetDisk Disk;
            /// <summary>The folder of the quarantine; null = there is none.</summary>
            public string Folder, Mark;
            public readonly List<Row> Rows = new List<Row>();
            public readonly List<string> Gaps = new List<string>(), Left = new List<string>();
            public int Others, Strange;
            /// <summary>Why nobody knows what lies there.</summary>
            public string Silent;
        }

        sealed class Row
        {
            public string Id, Mark;
            public JObj Shown;
        }

        // ------------------------------------------------------------ one disk

        static Found Look(NetDisk disk, string me)
        {
            Found f = new Found();
            f.Disk = disk;
            using (NetWay store = NetStore.Open(disk))
            {
                if (store == null) return f;
                f.Folder = store.Folder;
                f.Mark = store.Mark;
                List<string> ids = NetStore.Ids(disk, store, out f.Strange);
                long now = Tickets.NowMs();
                NetAsk.Beside(Threads, ids.Count, delegate(int i)
                {
                    try
                    {
                        using (NetHeld e = new NetHeld(disk, store, ids[i], me, true))
                        {
                            if (NetStore.Left(e, me, now)) { lock (f) f.Left.Add(ids[i]); return; }
                            if (e.Meta != null && e.Meta.Owner != me) { lock (f) f.Others++; return; }
                            // A move that is under way on another computer.
                            if (!e.Item && e.Why == null) return;
                            if (e.Meta == null || NetEntry.Link(e.Thing))
                            {
                                lock (f) f.Gaps.Add("Rzeczy w „" + e.Folder + "” nie da się odczytać (" + (e.Meta == null ? e.Why : "leży tam dowiązanie do innego miejsca") + "), więc nie wiadomo, czyja jest. Program jej nie rusza.");
                                return;
                            }
                            Row row = new Row();
                            row.Id = ids[i];
                            row.Mark = e.Mark;
                            row.Shown = Shown(disk, e, now);
                            lock (f) f.Rows.Add(row);
                        }
                    }
                    catch (NetGone) { throw; }
                    catch (Refusal x)
                    {
                        // Gone since the names were listed.
                        if (x.Code != Codes.Missing) lock (f) f.Gaps.Add("Folder „" + store.Folder + "\\" + ids[i] + "” w kwarantannie: " + x.Message);
                    }
                });
            }
            return f;
        }

        static JObj Shown(NetDisk disk, NetHeld e, long now)
        {
            NetMeta m = e.Meta;
            long files = m.Files, bytes = m.Bytes;
            bool part = false;
            long[] counted;
            if (e.Purging)
            {
                // Part of it may be gone, so what counts is what is left.
                NetContent left = disk.Count(e.Thing, e.Folder + "\\" + NetMeta.Item, new FolderEntry[0], e.Place, e.Proven, false);
                files = left.Files;
                bytes = left.Bytes;
                part = left.Stamp != m.Stamp && left.Content != m.Content;
            }
            else lock (Weighed_) if (Weighed_.TryGetValue(e.Id, out counted)) { files = counted[0]; bytes = counted[1]; }
            JObj o = new JObj().Set("id", NetCommands.Prefix + e.Id).Set("path", disk.Place.Root + m.Rel).Set("dir", m.Directory).Set("bytes", bytes).Set("files", files).Set("movedAt", m.MovedAtMs)
                .Set("expired", m.Expired(now)).Set("reason", m.Reason).Set("share", disk.Address);
            if (m.Shared) o.Set("shared", true);
            return part ? o.Set("partial", true) : o;
        }

        /// <summary>What cut-offs of this account left behind: descriptions without a thing, and a quarantine with nothing in it.</summary>
        static void Tidy(NetDisk disk, List<string> left, string me)
        {
            using (NetWay store = NetStore.Open(disk))
            {
                if (store == null) return;
                long now = Tickets.NowMs();
                foreach (string id in left)
                {
                    try
                    {
                        using (NetHeld e = new NetHeld(disk, store, id, me, false)) if (NetStore.Left(e, me, now)) NetStore.Drop(e, me);
                    }
                    catch (NetGone) { throw; }
                    catch (Refusal x) { Log.Warn("wpis kwarantanny " + id + ": " + x.Message); }
                }
                store.Dispose();
                NetFile.RemoveFolder(store.Folder);
            }
        }

        // ------------------------------------------------------------ all of them

        static Found[] All(List<NetDisk> disks, string me)
        {
            Found[] all = new Found[disks.Count];
            Thread[] asking = new Thread[disks.Count];
            for (int i = 0; i < all.Length; i++)
            {
                int n = i;
                asking[i] = new Thread(delegate()
                {
                    Found none = new Found();
                    none.Disk = disks[n];
                    try { NetAsk.Run(SilentMs, delegate() { Found f = Look(disks[n], me); NetAsk.Say(delegate() { all[n] = f; }); }); }
                    catch (NetGone) { }
                    catch (Refusal e) { none.Silent = "Nie udało się sprawdzić kwarantanny na dysku " + Named(disks[n]) + ". " + e.Message; }
                    catch (InvalidOperationException e)
                    {
                        Log.Error("lista z sieci: " + e);
                        none.Silent = "Nie udało się sprawdzić kwarantanny na dysku " + Named(disks[n]) + ". " + e.Message;
                    }
                    if (all[n] != null) return;
                    if (none.Silent == null) none.Silent = "Dysk sieciowy " + Named(disks[n]) + " nie odpowiada, więc nie wiadomo, co leży w jego kwarantannie.";
                    all[n] = none;
                });
                asking[i].IsBackground = true;
                asking[i].Start();
            }
            foreach (Thread t in asking) t.Join();
            return all;
        }

        /// <summary>„N: (\\serwer\dane)”</summary>
        static string Named(NetDisk disk) { return disk.Address == disk.Shown ? disk.Shown : disk.Shown + " (" + disk.Address + ")"; }

        static string OthersWhy(Found f)
        {
            int n = f.Others, tens = n % 100;
            bool few = n % 10 >= 2 && n % 10 <= 4 && !(tens >= 12 && tens <= 14);
            return "W „" + f.Folder + "” " + (few ? "leżą " : "leży ") + n + (n == 1 ? " rzecz" : " rzeczy") + " z innego konta. Przywrócić albo usunąć może " + (n == 1 ? "ją" : "je") + " tylko to konto.";
        }

        public static void Fill(JObj r, Dictionary<string, object> m)
        {
            long offset = Json.Long(m, "offset", 0);
            if (offset < 0) throw new Refusal(Codes.Argument, "Nieprawidłowe miejsce na liście.");
            string me = NetCommands.Account();
            Found[] found = All(new NetDisks(me, new string[0]).All(), me);

            List<Gap> said = new List<Gap>(), unread = new List<Gap>();
            List<JObj> all = new List<JObj>();
            Dictionary<string, Found> stores = new Dictionary<string, Found>();
            Dictionary<string, KeyValuePair<string, NetDisk>> known = new Dictionary<string, KeyValuePair<string, NetDisk>>();
            foreach (Found f in found)
            {
                if (f.Silent != null) { said.Add(new Gap(f, f.Silent, false)); continue; }
                if (f.Folder == null) continue;
                // One share under two names of its server.
                if (stores.ContainsKey(f.Mark)) continue;
                stores[f.Mark] = f;
                NetDisk copyOf = null;
                foreach (Row row in f.Rows)
                {
                    KeyValuePair<string, NetDisk> first;
                    if (known.TryGetValue(row.Id, out first))
                    {
                        if (first.Key != row.Mark) copyOf = first.Value;
                        continue;
                    }
                    known[row.Id] = new KeyValuePair<string, NetDisk>(row.Mark, f.Disk);
                    SeenOn(row.Id, f.Disk);
                    all.Add(row.Shown);
                }
                if (copyOf != null) said.Add(new Gap(f, "Dysk " + Named(f.Disk) + " ma kopię kwarantanny z dysku " + Named(copyOf) + ". Rzeczy z tej kopii nie ma na liście.", false));
                if (f.Others > 0) said.Add(new Gap(f, OthersWhy(f), true));
                for (int i = 0; i < f.Gaps.Count && i < MostGaps; i++) unread.Add(new Gap(f, f.Gaps[i], false));
                if (f.Gaps.Count > MostGaps) unread.Add(new Gap(f, "W „" + f.Folder + "” jest jeszcze więcej rzeczy, których nie da się odczytać (" + (f.Gaps.Count - MostGaps) + "). Nadal tam leżą.", false));
                if (f.Strange > 0) unread.Add(new Gap(f, "W „" + f.Folder + "” leży coś, czego program tam nie położył. Nie rusza tego.", true));
                if (f.Left.Count > 0 || f.Rows.Count + f.Others + f.Gaps.Count + f.Strange == 0) Clean(f, me);
            }
            said.AddRange(unread);
            // The number as well: things moved in the same moment must not change places between two pages.
            all.Sort(delegate(JObj a, JObj b)
            {
                int newer = ((long)b["movedAt"]).CompareTo((long)a["movedAt"]);
                return newer != 0 ? newer : string.CompareOrdinal((string)a["id"], (string)b["id"]);
            });
            List<object> page = new List<object>();
            int text = 0;
            for (long i = offset; i < all.Count; i++)
            {
                JObj o = all[(int)i];
                text += 300 + 3 * (((string)o["path"]).Length + ((string)o["reason"]).Length + ((string)o["share"]).Length);
                if (text > NetCommands.MostText) break;
                page.Add(o);
            }
            List<object> gaps = new List<object>(), of = new List<object>();
            text = 0;
            foreach (Gap g in said)
            {
                text += 100 + 6 * g.Text.Length + 3 * g.Share.Length;
                if (text > MostGapText)
                {
                    gaps.Add("Takich miejsc na dyskach sieciowych jest więcej, ale nie mieszczą się na tej liście.");
                    break;
                }
                gaps.Add(g.Text);
                JObj o = new JObj().Set("share", g.Share).Set("text", g.Text);
                of.Add(g.Others ? o.Set("others", true) : o);
            }
            r.Set("items", page).Set("total", all.Count).Set("version", VersionOf(all)).Set("gaps", gaps).Set("gapsOf", of);
        }

        sealed class Gap
        {
            public readonly string Share, Text;
            /// <summary>It is about what is not of this account, so nothing of it is missing on the list.</summary>
            public readonly bool Others;

            public Gap(Found f, string text, bool others)
            {
                Share = f.Disk.Address;
                Text = text;
                Others = others;
            }
        }

        static void Clean(Found f, string me)
        {
            NetCommands.Meanwhile(delegate()
            {
                try { NetAsk.Run(SilentMs, delegate() { Tidy(f.Disk, f.Left, me); }); }
                catch (Refusal e) { Log.Warn("porządki w kwarantannie " + f.Folder + ": " + e.Message); }
            });
        }

        /// <summary>As that of q.list: the same for every page of one list, and another as soon as anything came, went or lost a part.</summary>
        static string VersionOf(List<JObj> all)
        {
            System.Text.StringBuilder s = new System.Text.StringBuilder();
            foreach (JObj o in all) s.Append((string)o["id"]).Append(' ').Append((long)o["files"]).Append(' ').Append((long)o["bytes"]).Append('\n');
            using (System.Security.Cryptography.SHA256 h = System.Security.Cryptography.SHA256.Create())
                return BitConverter.ToString(h.ComputeHash(System.Text.Encoding.ASCII.GetBytes(s.ToString())), 0, 16).Replace("-", "").ToLowerInvariant();
        }

        // ------------------------------------------------------------ where one of them lies

        /// <summary>The disk of each of these things; where there is none, `why` says what is known.</summary>
        public static NetDisk[] Where(NetDisks disks, List<string> ids, out Refusal[] why)
        {
            List<NetDisk> all = disks.All();
            NetDisk[] where = new NetDisk[ids.Count];
            why = new Refusal[ids.Count];
            bool ask = false;
            for (int i = 0; i < where.Length; i++)
            {
                string address;
                lock (Seen) if (!Seen.TryGetValue(ids[i], out address)) address = null;
                where[i] = all.Find(delegate(NetDisk d) { return string.Equals(d.Address, address, StringComparison.OrdinalIgnoreCase); });
                ask |= where[i] == null;
            }
            if (!ask) return where;
            List<string> silent = new List<string>();
            foreach (NetDisk d in all)
            {
                NetDisk disk = d;
                HashSet<string> there = null;
                try
                {
                    NetAsk.Run(SilentMs, delegate()
                    {
                        HashSet<string> names = new HashSet<string>();
                        using (NetWay store = NetStore.Open(disk))
                        {
                            int strange;
                            if (store != null) names.UnionWith(NetStore.Ids(disk, store, out strange));
                        }
                        NetAsk.Say(delegate() { there = names; });
                    });
                }
                catch (Refusal e) { Log.Warn("kwarantanna na " + Named(disk) + ": " + e.Message); }
                if (there == null) silent.Add(Named(disk));
                else for (int i = 0; i < where.Length; i++) if (where[i] == null && there.Contains(ids[i])) where[i] = disk;
            }
            for (int i = 0; i < where.Length; i++)
                if (where[i] == null) why[i] = silent.Count == 0 ? NetStore.None() : new Refusal(Codes.Failed, "Nie wiadomo, gdzie leży ta rzecz, bo nie odpowiada dysk sieciowy: " + string.Join(", ", silent.ToArray()) + ". Podłącz go i spróbuj jeszcze raz.");
            return where;
        }
    }
}
