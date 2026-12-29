// net.weigh and net.purge: removing for good from the quarantine of a network disk (docs/kontrakty.md 10). What the consent of
// Windows was about is told by a digest of everything that lies there. It is computed anew right before, the service says
// once whether that consent was given, and only what was weighed goes: each thing is looked at once more by its own handle.
using System;
using System.Collections.Generic;
using System.Text;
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
            bool same = c.Stamp == m.Stamp || !e.Purging && c.Content == m.Content;
            // Part of it is gone, so only what must not be there can be told: what came after the removal began.
            if (!same && e.Purging) same = c.Files <= m.Files && c.NewestFile <= e.PurgingSince;
            if (!same) throw new Refusal(Codes.Changed, "W kwarantannie coś się zmieniło od przeniesienia: „" + disk.Place.Root + m.Rel + "”. Przywróć tę rzecz i sprawdź, co to jest.");
            return c;
        }

        static Weight Weigh(List<string> ids, string me)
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
                                NetAsk.Say(delegate()
                                {
                                    // Of a whole thing those of the list: a server may since have found it a smaller place, and the window compares.
                                    w.Files += e.Purging ? c.Files : e.Meta.Files;
                                    w.Bytes += e.Purging ? c.Bytes : e.Meta.Bytes;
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
                Weight w = Weigh(ids, NetCommands.Account());
                List<object> paths = new List<object>();
                int text = 0;
                foreach (string p in w.Paths)
                {
                    if ((text += 3 * p.Length) > NetCommands.MostText) break;
                    paths.Add(p);
                }
                r.Set("files", w.Files).Set("bytes", w.Bytes).Set("paths", paths).Set("proof", Proof(w));
                if (paths.Count < w.Paths.Length) r.Set("morePaths", w.Paths.Length - paths.Count);
            });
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
                try
                {
                    w = Weigh(ids, me);
                    QuarantinePoints.At("net.purge.weighed");
                    NetService.Ask(new JObj().Set("cmd", "net.consent").Set("ticketId", ticket).Set("proof", Proof(w)));
                    QuarantinePoints.At("net.purge.allowed");
                }
                catch (Refusal e)
                {
                    // Without a result for each the window would take it for an answer that got lost after everything was gone.
                    if (e.Code != Codes.Failed) throw;
                    for (int i = 0; i < results.Length; i++) results[i] = new JObj().Set("id", NetCommands.Prefix + ids[i]).Set("code", e.Code).Set("error", e.Message);
                    r.Set("files", 0).Set("bytes", 0).Set("results", new List<object>(results));
                    return;
                }
                foreach (List<int> which in NetCommands.ByDisk(w.Disks))
                    NetCommands.OneByOne(results, which, delegate(int i) { return new JObj().Set("id", NetCommands.Prefix + ids[i]); }, delegate(int i, JObj one, NetCommands.Turn turn)
                    {
                        Remove(w.Disks[i], ids[i], w.Stamps[i], me, one, turn, gone);
                    });
                r.Set("files", gone.Files).Set("bytes", gone.Bytes).Set("results", new List<object>(results));
            });
        }

        static void Remove(NetDisk disk, string id, string stamp, string me, JObj one, NetCommands.Turn turn, NetRemoval.Gone gone)
        {
            using (NetWay store = NetStore.Need(disk))
            using (NetHeld e = NetStore.Mine(disk, store, id, me))
            {
                NetContent c = Count(disk, e);
                if (c.Stamp != stamp) throw new Refusal(Codes.Changed, "Ta rzecz zmieniła się po Twojej zgodzie, więc została w kwarantannie.");
                string note = e.Folder + "\\" + NetMeta.Purging;
                // From now on it is known that some of it may be missing.
                if (!e.Purging) using (NetFile.Write(note, Encoding.UTF8.GetBytes(Json.Write(new JObj().Set("format", 1).Set("at", Tickets.NowMs()))), e.Folder)) { }
                QuarantinePoints.At("net.purge.begun");
                turn.Is(new JObj().Set("id", NetCommands.Prefix + id).Set("code", QuarantineExit.Partly).Set("error", Left));
                long before = gone.Things;
                Refusal stayed = NetRemoval.Remove(NetFile.Hands(disk), c.Top, e.Folder + "\\" + NetMeta.Item, e.Place, gone);
                if (stayed == null)
                {
                    turn.Is(new JObj().Set("id", NetCommands.Prefix + id));
                    QuarantinePoints.At("net.purge.gone");
                    try { NetStore.Close(store, e, me); }
                    catch (Refusal x) { Log.Warn("wpis kwarantanny " + id + ": " + x.Message); }
                    return;
                }
                if (gone.Things > before) throw new Refusal(QuarantineExit.Partly, stayed.Message);
                // Nothing went, so it is still whole.
                if (!e.Purging) NetFile.RemoveFile(note);
                throw stayed;
            }
        }
    }
}
