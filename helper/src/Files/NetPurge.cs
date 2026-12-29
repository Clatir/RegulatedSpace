// net.weigh and net.purge: removing for good from the quarantine of a network disk (docs/kontrakty.md 10). What the consent of
// Windows was about is told by a digest of everything that lies there. It is computed anew right before, the service says
// once whether that consent was given, and only what was weighed goes: each thing is looked at once more by its own handle.
using System;
using System.Collections.Generic;
using Microsoft.Win32.SafeHandles;
using RegulatedSpace.Walk;

namespace RegulatedSpace.Files
{
    static class NetPurge
    {
        /// <summary>The things of one command as they lie there now.</summary>
        sealed class Weight
        {
            public List<string> Ids;
            public NetDisk[] Disks;
            public string[] Paths, Stamps;
            public long Files, Bytes;
        }

        /// <summary>For numbers that are only shown.</summary>
        public const string UnsureNote = "Nie wiadomo, czy są tu skróty serwera do innych miejsc.";

        static NetContent Count(NetDisk disk, NetHeld e)
        {
            NetContent c = disk.Count(e.Thing, e.Folder + "\\" + NetMeta.Item, new FolderEntry[0], e.Place, e.Proven, false);
            NetMeta m = e.Meta;
            NetRemoval.Check(c, m.Name, e.Proven, m.Links);
            bool same = c.Stamp == m.Stamp || c.Content == m.Content;
            // Part of it is gone, so only what must not be there can be told: what came later.
            if (!same && e.Purging) same = c.Files <= m.Files && c.NewestFile <= m.Newest;
            if (!same) throw new Refusal(Codes.Changed, "W kwarantannie coś się zmieniło od przeniesienia: „" + disk.Place.Root + m.Rel + "”. Przywróć tę rzecz i sprawdź, co to jest.");
            return c;
        }

        sealed class Begun
        {
            public NetDisk Disk;
            public string Id, Folder;
            public bool Renamed;
        }

        /// <summary>`begun` = also writes down at each thing that its removal begins, and here what was written; null = nothing is changed.</summary>
        static Weight Weigh(List<string> ids, string me, List<Begun> begun)
        {
            Weight w = new Weight();
            w.Ids = ids;
            w.Paths = new string[ids.Count];
            w.Stamps = new string[ids.Count];
            Refusal[] why;
            w.Disks = NetList.Where(new NetDisks(me, new string[0]), ids, out why);
            foreach (Refusal no in why) if (no != null) throw no;
            foreach (List<int> which in NetCommands.ByDisk(w.Disks))
            {
                NetDisk disk = w.Disks[which[0]];
                if (NetAsk.Run(NetAsk.PatienceMs, delegate()
                {
                    using (NetWay store = NetStore.Need(disk))
                    {
                        disk.Ask();
                        NetAsk.Beside(NetList.Threads, which.Count, delegate(int at)
                        {
                            int i = which[at];
                            using (NetHeld e = NetStore.Mine(disk, store, ids[i], me))
                            {
                                NetContent c = Count(disk, e);
                                if (begun != null && !e.Purging)
                                {
                                    Begun b = new Begun();
                                    b.Disk = disk;
                                    b.Id = ids[i];
                                    b.Folder = e.Folder;
                                    b.Renamed = e.Begin();
                                    NetAsk.Say(delegate() { begun.Add(b); });
                                    QuarantinePoints.At("net.purge.marked");
                                }
                                NetAsk.Say(delegate()
                                {
                                    // Never from the description, which others can change: the window compares them with those it has shown.
                                    NetList.Weighed(ids[i], c);
                                    w.Files += c.Files;
                                    w.Bytes += c.Bytes;
                                    w.Paths[i] = disk.Place.Root + e.Meta.Rel;
                                    w.Stamps[i] = c.Stamp;
                                });
                            }
                        });
                    }
                })) continue;
                throw new Refusal(Codes.Failed, "Dysk sieciowy " + disk.Shown + " przestał odpowiadać, więc nie wiadomo, co by zniknęło. Nic nie zostało usunięte.");
            }
            return w;
        }

        static string Proof(Weight w)
        {
            Dictionary<string, string> stamps = new Dictionary<string, string>();
            for (int i = 0; i < w.Stamps.Length; i++) stamps[w.Ids[i]] = w.Stamps[i];
            return NetMeta.Proof(stamps);
        }

        // ------------------------------------------------------------ net.weigh

        public static void Weigh(JObj r, Dictionary<string, object> m)
        {
            List<string> ids = NetCommands.Ids(m, NetCommands.MostIds);
            NetCommands.Alone(delegate()
            {
                Weight w = Weigh(ids, NetCommands.Account(), null);
                List<object> paths = new List<object>();
                int text = 0;
                foreach (string p in w.Paths)
                {
                    if ((text += 3 * p.Length) > NetCommands.MostText) break;
                    paths.Add(p);
                }
                r.Set("files", w.Files).Set("bytes", w.Bytes).Set("paths", paths).Set("proof", Proof(w));
                if (paths.Count < w.Paths.Length) r.Set("morePaths", w.Paths.Length - paths.Count);
                Bins(r, w.Disks);
            });
        }

        /// <summary>Some servers put into a bin of their own what others remove, and only its owner empties that.</summary>
        static void Bins(JObj r, IList<NetDisk> disks)
        {
            List<string> said = new List<string>();
            foreach (NetDisk d in new HashSet<NetDisk>(disks))
            {
                NetDisk disk = d;
                string bin = null;
                try { NetAsk.Run(NetList.SilentMs, delegate() { string found = disk.OwnBin(); NetAsk.Say(delegate() { bin = found; }); }); }
                catch (Refusal e) { Log.Warn("Kosz serwera na " + disk.Shown + ": " + e.Message); }
                if (bin != null) said.Add("Serwer dysku " + disk.Shown + " ma własny Kosz („" + bin + "”). Usunięte pliki mogą trafić do niego, a wtedy miejsce zwolni się dopiero po opróżnieniu go na serwerze.");
            }
            if (said.Count > 0) r.Set("note", string.Join(" ", said.ToArray()));
        }

        // ------------------------------------------------------------ net.purge

        const string Left = "Dysk sieciowy przestał odpowiadać w trakcie usuwania. Część tej rzeczy mogła już zniknąć, a reszta nadal leży w kwarantannie.";

        public static void Purge(JObj r, Dictionary<string, object> m)
        {
            List<string> ids = NetCommands.Ids(m, NetCommands.MostIds);
            string ticket = Json.Str(m, "ticketId");
            if (!Tickets.ValidId(ticket)) throw new Refusal(Codes.Argument, "Nieprawidłowy numer zgody.");
            NetCommands.Alone(delegate()
            {
                string me = NetCommands.Account();
                JObj[] results = new JObj[ids.Count];
                NetRemoval.Gone gone = new NetRemoval.Gone();
                Weight w;
                List<Begun> begun = new List<Begun>();
                HashSet<string> touched = new HashSet<string>();
                try
                {
                    // The consent is used up by the question about it, so everything that can still stand in the way comes before.
                    w = Weigh(ids, me, begun);
                    QuarantinePoints.At("net.purge.weighed");
                    NetService.Ask(new JObj().Set("cmd", "net.consent").Set("ticketId", ticket).Set("proof", Proof(w)));
                    QuarantinePoints.At("net.purge.allowed");
                }
                catch (Refusal e)
                {
                    Unmark(begun, null);
                    // Without a result for each the window would take it for an answer that got lost after everything was gone.
                    if (e.Code != Codes.Failed) throw;
                    for (int i = 0; i < results.Length; i++) results[i] = new JObj().Set("id", NetCommands.Prefix + ids[i]).Set("code", e.Code).Set("error", e.Message);
                    r.Set("files", 0).Set("bytes", 0).Set("results", new List<object>(results));
                    return;
                }
                HashSet<NetDisk> silent = new HashSet<NetDisk>();
                foreach (List<int> which in NetCommands.ByDisk(w.Disks))
                {
                    NetCommands.OneByOne(results, which, delegate(int i) { return new JObj().Set("id", NetCommands.Prefix + ids[i]); }, delegate(int i, JObj one, NetCommands.Turn turn)
                    {
                        Remove(w.Disks[i], ids[i], w.Stamps[i], me, one, turn, gone, touched);
                    });
                    foreach (int i in which) if (Codes.Failed.Equals(results[i]["code"])) silent.Add(w.Disks[i]);
                }
                begun.RemoveAll(delegate(Begun b) { return touched.Contains(b.Id); });
                Unmark(begun, silent);
                r.Set("files", gone.Files).Set("bytes", gone.Bytes).Set("results", new List<object>(results));
                if (gone.Files > 0) Bins(r, Array.FindAll(w.Disks, delegate(NetDisk d) { return !silent.Contains(d); }));
            });
        }

        /// <summary>`but` = disks that have just been silent: nobody waits for them once more.</summary>
        static void Unmark(List<Begun> begun, HashSet<NetDisk> but)
        {
            foreach (NetDisk d in new HashSet<NetDisk>(begun.ConvertAll<NetDisk>(delegate(Begun b) { return b.Disk; })))
            {
                NetDisk disk = d;
                List<Begun> here = begun.FindAll(delegate(Begun b) { return b.Disk == disk; });
                if (but != null && but.Contains(disk)) continue;
                try { NetAsk.Run(NetList.SilentMs, delegate() { NetAsk.Beside(NetList.Threads, here.Count, delegate(int i) { NetHeld.Unmark(here[i].Folder, here[i].Renamed); }); }); }
                catch (Refusal e) { Log.Warn("znacznik usuwania na " + disk.Shown + ": " + e.Message); }
            }
        }

        /// <summary>`touched` = things of which something may be gone.</summary>
        static void Remove(NetDisk disk, string id, string stamp, string me, JObj one, NetCommands.Turn turn, NetRemoval.Gone gone, HashSet<string> touched)
        {
            using (NetWay store = NetStore.Need(disk))
            using (NetHeld e = NetStore.Mine(disk, store, id, me))
            {
                NetContent c = Count(disk, e);
                if (c.Stamp != stamp) throw new Refusal(Codes.Changed, "Ta rzecz zmieniła się po Twojej zgodzie, więc została w kwarantannie.");
                // Written before the consent, but it lies where others may take it away.
                if (!e.Purging) e.Begin();
                NetAsk.Say(delegate() { touched.Add(id); });
                QuarantinePoints.At("net.purge.begun");
                turn.Is(new JObj().Set("id", NetCommands.Prefix + id).Set("code", QuarantineExit.Partly).Set("error", Left));
                long before = gone.Things;
                Refusal stayed = NetRemoval.Remove(NetFile.Hands(disk), c.Top, e.Folder + "\\" + NetMeta.Item, e.Open(disk), disk.Aside(id), gone);
                if (stayed == null)
                {
                    turn.Is(new JObj().Set("id", NetCommands.Prefix + id));
                    QuarantinePoints.At("net.purge.gone");
                    try { NetStore.Close(store, e, me); }
                    catch (Refusal x) { Log.Warn("wpis kwarantanny " + id + ": " + x.Message); }
                    return;
                }
                if (gone.Things > before) throw new Refusal(QuarantineExit.Partly, stayed.Message);
                NetAsk.Say(delegate() { touched.Remove(id); });
                throw stayed;
            }
        }
    }
}
