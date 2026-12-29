// Removes for good what was weighed, and nothing else (docs/kontrakty.md 10). A server that follows links by itself shows the
// files of another place as if they were inside, so nothing goes from a folder that does not say, once more and by its own
// handle, that it lies in the one above it. No call of Windows: tests/ntfs/walk.test.ts removes from made-up servers.
using System;
using System.Collections.Generic;
using RegulatedSpace.Walk;

namespace RegulatedSpace.Files
{
    /// <summary>One file or folder of a server, opened to be removed.</summary>
    public interface INetOpen : IDisposable
    {
        /// <summary>It is what its folder listed.</summary>
        bool Same(FolderEntry listed);
        /// <summary>Of a folder: where it lies, by its own list.</summary>
        FolderPlace Place();
        /// <summary>0 = done, otherwise the error of Windows. A folder goes only when it is empty.</summary>
        int Remove(uint attributes);
        int Rename(string to);
    }

    public enum NetHold
    {
        /// <summary>To be removed at once, or renamed.</summary>
        Loose,
        /// <summary>A folder that stays where it is while things in it are removed, and then goes too.</summary>
        Folder,
        /// <summary>The same, but it is not removed through this handle: a server renames nothing in a folder somebody has open to be removed.</summary>
        Place
    }

    public interface INetHands
    {
        /// <summary>What has exactly this name, a link as itself. null = it did not open.</summary>
        INetOpen Open(string path, NetHold hold, uint attributes, out int error);
        /// <summary>null = nobody can tell.</summary>
        bool? Exists(string path);
        Refusal Problem(int error, string shown);
    }

    public sealed class NetRemoval
    {
        const int NotFound = 2, PathNotFound = 3, NotEmpty = 145;

        /// <summary>What has gone so far, told also when the server falls silent.</summary>
        public sealed class Gone
        {
            public long Files, Bytes, Things;
        }

        sealed class Folder
        {
            public NetEntry Entry;
            public string Path;
            public INetOpen Handle;
            public FolderPlace Place;
            public NetHold Hold;
            public int Next;
        }

        readonly INetHands hands;
        readonly FolderPlace from;
        readonly Gone gone;
        readonly List<Folder> open = new List<Folder>();
        /// <summary>What stayed first, and why.</summary>
        Refusal stayed;

        NetRemoval(INetHands hands, FolderPlace from, Gone gone)
        {
            this.hands = hands;
            this.from = from;
            this.gone = gone;
        }

        // ------------------------------------------------------------ whether at all

        const string OnServer = " Nic nie zostało usunięte. Przywróć tę rzecz i usuń ją na samym serwerze.";

        static Refusal Elsewhere(string shown, string more)
        {
            return new Refusal(Codes.Refused, "„" + shown + "” to na serwerze dowiązanie do innego miejsca. Usuwanie stąd skasowałoby pliki, które tam leżą." + more);
        }

        /// <summary>
        /// Refuses for a link the server follows, and for a doubt about one. `proven` = the entry of the quarantine, a folder the
        /// agent has made, tells the truth about where it lies; `links` = there was such a link when the thing was taken.
        /// </summary>
        public static void Check(NetContent c, string name, bool proven, bool links)
        {
            if (c.Link != null) throw Elsewhere(name + c.Link, OnServer);
            if (links) throw new Refusal(Codes.Refused, "W „" + name + "” było na serwerze dowiązanie, które stąd prowadzi donikąd, i serwer go nie pokazuje." + OnServer);
            if (c.Unsure == null) return;
            throw new Refusal(Codes.Refused, (proven ? "Serwer nie mówi, gdzie naprawdę leży folder" : "Ten serwer nie podaje prawdziwych numerów folderów, więc nie wiadomo, gdzie naprawdę leży") + " „" + name + c.Unsure + "”. Gdyby to było dowiązanie, zniknęłyby pliki z innego miejsca." + OnServer);
        }

        // ------------------------------------------------------------ removing

        /// <summary>
        /// Removes `top` with everything below it, but only what was weighed: what came or changed later stays, and so do the
        /// folders around it. What cannot be removed is left and the rest goes on. The refusal says what stayed first and why;
        /// null = everything is gone. `from` = the folder it lies in.
        /// </summary>
        public static Refusal Remove(INetHands hands, NetEntry top, string path, FolderPlace from, Gone gone)
        {
            NetRemoval r = new NetRemoval(hands, from, gone);
            try { r.All(top, path); }
            finally { foreach (Folder f in r.open) f.Handle.Dispose(); }
            return r.stayed;
        }

        void All(NetEntry top, string path)
        {
            Enter(top, path);
            while (open.Count > 0)
            {
                Folder f = open[open.Count - 1];
                if (f.Next < f.Entry.Inside.Count)
                {
                    NetEntry e = f.Entry.Inside[f.Next++];
                    // The same folder once more: it goes with the one that was entered.
                    if (e.Twin == null) Enter(e, f.Path + "\\" + e.Facts.Name);
                    continue;
                }
                open.RemoveAt(open.Count - 1);
                if (f.Entry.Twins == null && f.Hold == NetHold.Folder) { Drop(f.Entry, f.Handle, f.Path, open.Count == 0 ? f.Path : null); continue; }
                f.Handle.Dispose();
                if (f.Entry.Twins != null) { DropTwins(f.Entry, f.Path.Substring(0, f.Path.LastIndexOf('\\') + 1)); continue; }
                INetOpen h = Open(f.Path, NetHold.Loose, f.Entry.Facts.Attributes);
                if (h != null) Drop(f.Entry, h, f.Path, open.Count == 0 ? f.Path : null);
            }
        }

        static string Shown(string path)
        {
            int at = path.IndexOf("\\" + NetMeta.Item + "\\", StringComparison.Ordinal);
            return at < 0 ? path : path.Substring(at + NetMeta.Item.Length + 2);
        }

        void Stays(Refusal why) { if (stayed == null) stayed = why; }

        static bool NotThere(int error) { return error == NotFound || error == PathNotFound; }

        /// <summary>null = it is not there any more, or it stays.</summary>
        INetOpen Open(string path, NetHold hold, uint attributes)
        {
            int error;
            INetOpen h = hands.Open(path, hold, attributes, out error);
            if (h != null) return h;
            if (FolderReader.Gone(error)) throw hands.Problem(error, path);
            if (!NotThere(error)) Stays(hands.Problem(error, Shown(path)));
            return null;
        }

        /// <summary>
        /// `look` = the name it has now, looked for afterwards: a server may agree and say only at the end, to nobody, that it did
        /// not work. Not for everything, because a folder that is not empty after all says so itself.
        /// </summary>
        void Drop(NetEntry e, INetOpen h, string path, string look)
        {
            int error;
            using (h) error = h.Remove(e.Facts.Attributes);
            if (FolderReader.Gone(error)) throw hands.Problem(error, path);
            if (error != 0)
            {
                // A link that leads nowhere is not listed, and one server says of its folder that it is not there.
                Stays(error == NotEmpty || e.Inside != null && NotThere(error) ? new Refusal(Codes.Changed, "W tym folderze jest coś, czego serwer nie pokazuje albo czego nie było przy ważeniu („" + Shown(path) + "”).") : hands.Problem(error, Shown(path)));
                return;
            }
            if (look != null && hands.Exists(look) != false)
            {
                Stays(new Refusal(Codes.Failed, "Serwer nie potwierdza, że „" + Shown(path) + "” zniknęło, więc to zostało w kwarantannie."));
                return;
            }
            NetAsk.Say(delegate()
            {
                gone.Things++;
                if (e.Directory || e.Again) return;
                gone.Files++;
                gone.Bytes += Math.Max(0, e.Facts.Alloc);
            });
            QuarantinePoints.At("net.purge.deleted");
        }

        /// <summary>Every folder from the entry of the quarantine down to here has said that it lies in the one before.</summary>
        bool Chained()
        {
            FolderPlace above = from;
            foreach (Folder f in open)
            {
                if (f.Place.In(above) != true) return false;
                above = f.Place;
            }
            return true;
        }

        /// <summary>Removes a file or a marked link; a folder is left open on the pile, for what has to go first.</summary>
        void Enter(NetEntry e, string path)
        {
            bool folder = e.Inside != null;
            if (e.Linked || !Chained()) { Stays(Elsewhere(Shown(path), "")); return; }
            NetHold hold = !folder ? NetHold.Loose : e.Inside.Exists(delegate(NetEntry i) { return i.Twins != null; }) ? NetHold.Place : NetHold.Folder;
            INetOpen h = Open(path, hold, e.Facts.Attributes);
            if (h == null) return;
            bool kept = false;
            try
            {
                if (!h.Same(e.Facts)) { Stays(new Refusal(Codes.Changed, "Ta rzecz zmieniła się po ważeniu („" + Shown(path) + "”).")); return; }
                if (!folder)
                {
                    kept = true;
                    Drop(e, h, path, open.Count == 0 ? path : null);
                    return;
                }
                FolderPlace place = h.Place(), above = open.Count == 0 ? from : open[open.Count - 1].Place;
                // An empty one takes nothing with it, wherever it is.
                if (e.Inside.Count > 0 && (place.In(above) != true || place.Id != e.Place.Id || place.IdHigh != e.Place.IdHigh)) { Stays(Elsewhere(Shown(path), "")); return; }
                Folder f = new Folder();
                f.Entry = e;
                f.Path = path;
                f.Handle = h;
                f.Place = place;
                f.Hold = hold;
                open.Add(f);
                kept = true;
            }
            finally { if (!kept) h.Dispose(); }
        }

        /// <summary>
        /// One emptied folder under several names, all but one of them links on the server. Taken before the links, it would leave
        /// them leading nowhere, and then the server neither shows nor removes them. So a name goes only when, with it out of the
        /// way, all the others still lead somewhere.
        /// </summary>
        void DropTwins(NetEntry one, string folder)
        {
            List<NetEntry> names = new List<NetEntry>(one.Twins);
            names.Add(one);
            for (int kept = 0; stayed == null && names.Count > 1 && kept < names.Count; )
            {
                NetEntry e = names[0];
                string path = folder + e.Facts.Name, aside = folder + Guid.NewGuid().ToString("N");
                INetOpen h = Open(path, NetHold.Loose, 0);
                if (h == null) { Stays(new Refusal(Codes.Changed, "Ta rzecz zmieniła się po ważeniu („" + Shown(path) + "”).")); return; }
                names.RemoveAt(0);
                using (h)
                {
                    Renamed(h, aside, path);
                    if (stayed != null) return;
                    if (!names.TrueForAll(delegate(NetEntry o) { return hands.Exists(folder + o.Facts.Name) == true; }))
                    {
                        Renamed(h, path, path);
                        names.Add(e);
                        kept++;
                        continue;
                    }
                }
                h = Open(aside, NetHold.Loose, 0);
                if (h != null) Drop(e, h, path, aside);
                kept = 0;
                if (stayed == null) continue;
                // It gets its name back, whatever the reason.
                h = Open(aside, NetHold.Loose, 0);
                if (h != null) using (h) Renamed(h, path, path);
            }
            foreach (NetEntry e in names)
            {
                INetOpen h = stayed == null ? Open(folder + e.Facts.Name, NetHold.Loose, 0) : null;
                if (h != null) Drop(e, h, folder + e.Facts.Name, folder + e.Facts.Name);
            }
        }

        void Renamed(INetOpen h, string to, string path)
        {
            int error = h.Rename(to);
            if (FolderReader.Gone(error)) throw hands.Problem(error, path);
            if (error != 0) Stays(hands.Problem(error, Shown(path)));
        }
    }
}
