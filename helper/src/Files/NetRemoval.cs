// Removes for good what was weighed, and nothing else (docs/kontrakty.md 10). A server that follows links by itself shows the
// files of another place as if they were inside, so nothing goes from a folder that does not say, once more and by its own
// handle, that it lies in the one above it, nor from one the server refuses another name: something may be mounted there.
// Windows marks all of these itself. No call of Windows: tests/ntfs/walk.test.ts removes from made-up servers.
using System;
using System.Collections.Generic;
using RegulatedSpace.Walk;

namespace RegulatedSpace.Files
{
    /// <summary>One file or folder of a server, opened to be removed.</summary>
    public interface INetOpen : IDisposable
    {
        /// <summary>It looks like what its folder listed: the kind, and of a file the size and the date.</summary>
        bool Same(FolderEntry listed);
        /// <summary>It has the number its folder listed; null = the server does not tell.</summary>
        bool? Is(FolderEntry listed);
        /// <summary>Of a folder: where it lies, by its own list.</summary>
        FolderPlace Place();
        /// <summary>Of a folder: what is in it now, whatever its path leads to by now.</summary>
        void List(List<FolderEntry> into);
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
        const int NotFound = 2, PathNotFound = 3, NotEmpty = 145, InvalidName = 123, TooLong = 206, HandleFull = 39, DiskFull = 112, QuotaFull = 1295;
        /// <summary>So many times one folder is listed anew for numbers that have changed.</summary>
        const int MostLists = 50;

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
            /// <summary>It has said that it lies in the one above it, and so has that one.</summary>
            public bool Sure;
            /// <summary>What is open has here the same number as in a list, so the two can be compared.</summary>
            public bool Numbered;
            public int Lists;
        }

        readonly INetHands hands;
        /// <summary>The one the thing lies in.</summary>
        readonly Folder under;
        readonly string aside;
        /// <summary>Nothing more goes.</summary>
        bool over;
        readonly Gone gone;
        readonly List<Folder> open = new List<Folder>();
        /// <summary>What stayed first, and why.</summary>
        Refusal stayed;

        NetRemoval(INetHands hands, NetEntry top, INetOpen from, string aside, Gone gone)
        {
            this.hands = hands;
            this.aside = aside;
            this.gone = gone;
            under = new Folder();
            under.Entry = new NetEntry();
            under.Entry.Inside = new List<NetEntry> { top };
            under.Handle = from;
            under.Sure = true;
            Know(under, from.Place(), top.Facts.WideId);
        }

        static void Know(Folder f, FolderPlace place, bool wide)
        {
            f.Place = place;
            FolderEntry own = new FolderEntry();
            own.FileId = place.Id;
            own.FileIdHigh = place.IdHigh;
            own.WideId = wide;
            f.Numbered = f.Handle.Is(own) == true;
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
        /// null = everything is gone. `from` = the folder it lies in, held by the caller. `aside` = what a name ends with for a
        /// moment (Own); null = a server that marks what leads elsewhere by itself.
        /// </summary>
        public static Refusal Remove(INetHands hands, NetEntry top, string path, INetOpen from, string aside, Gone gone)
        {
            NetRemoval r = new NetRemoval(hands, top, from, aside, gone);
            try { r.All(top, path); }
            finally { foreach (Folder f in r.open) f.Handle.Dispose(); }
            return r.stayed;
        }

        void All(NetEntry top, string path)
        {
            Enter(top, path);
            while (open.Count > 0 && !over)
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
                if (h == null) continue;
                if (Listed(f.Entry, h)) Drop(f.Entry, h, f.Path, open.Count == 0 ? f.Path : null);
                else using (h) Stays(Later(f.Path));
            }
        }

        static Refusal Later(string path) { return new Refusal(Codes.Changed, "Ta rzecz zmieniła się po ważeniu („" + Shown(path) + "”)."); }

        // ------------------------------------------------------------ whether it is still the same one

        Folder Last { get { return open.Count == 0 ? under : open[open.Count - 1]; } }

        /// <summary>
        /// Asks the last folder on the pile for its list once more, by its handle, and takes the numbers from it: a disk without
        /// lasting numbers gives a file another one whenever the server has forgotten it, but not while it is open. A folder whose
        /// path has been led elsewhere still lists its own files. False = that was asked often enough.
        /// </summary>
        bool Again()
        {
            Folder f = Last;
            if (f.Lists++ == MostLists) return false;
            List<FolderEntry> list = new List<FolderEntry>();
            f.Handle.List(list);
            Dictionary<string, FolderEntry> now = new Dictionary<string, FolderEntry>();
            foreach (FolderEntry e in list) now[e.Name] = e;
            foreach (NetEntry o in f.Entry.Inside)
            {
                FolderEntry e;
                if (!now.TryGetValue(o.Facts.Name, out e)) continue;
                o.Facts.FileId = e.FileId;
                o.Facts.FileIdHigh = e.FileIdHigh;
            }
            return true;
        }

        /// <summary>What was opened by its path is what the last folder on the pile lists under this name.</summary>
        bool Listed(NetEntry e, INetOpen h)
        {
            return !Last.Numbered || h.Is(e.Facts) != false || Again() && h.Is(e.Facts) != false;
        }

        /// <summary>The same for a folder, which says its number itself.</summary>
        bool Listed(NetEntry e, FolderPlace place)
        {
            FolderPlace listed = e.Place;
            if (place.Same(listed) || !FolderPlace.Told(place.Id, place.IdHigh)) return true;
            for (int i = 0; ; i++)
            {
                listed.Id = e.Facts.FileId;
                listed.IdHigh = e.Facts.FileIdHigh;
                if (place.Same(listed)) return true;
                if (i == 1 || !Again()) return false;
            }
        }

        /// <summary>It lies in the last folder on the pile. Both are held, so what they say now they say for good.</summary>
        bool Inside(INetOpen h, ref FolderPlace place)
        {
            if (place.In(Last.Place) == false)
            {
                Last.Place = Last.Handle.Place();
                place = h.Place();
            }
            bool? inside = place.In(Last.Place);
            return aside == null ? inside != false : inside == true;
        }

        /// <summary>
        /// On a server another folder or disk may be mounted over one of these (a bind mount), and its files are somebody else's.
        /// No number tells, but the server refuses it another name, so each folder gets one for a moment. The thing itself does
        /// not: it came here by a change of its name. What a cut-off leaves behind is told by its ending, for Mend.
        /// </summary>
        bool Own(NetEntry e, string path)
        {
            INetOpen h = Open(path, NetHold.Loose, 0);
            if (h == null) return false;
            using (h)
            {
                if (!Listed(e, h)) { Stays(Later(path)); return false; }
                int error = h.Rename(path + aside);
                if (FolderReader.Gone(error)) throw hands.Problem(error, path);
                if (error != 0)
                {
                    Stays(error == HandleFull || error == DiskFull || error == QuotaFull
                        ? new Refusal(Codes.Failed, "Na dysku sieciowym nie ma miejsca na sprawdzenie folderu „" + Shown(path) + "”, więc został w kwarantannie. Zwolnij na nim trochę miejsca i usuń tę rzecz ponownie.")
                        : new Refusal(Codes.Refused, error == InvalidName || error == TooLong
                        ? "Nazwa folderu „" + Shown(path) + "” jest za długa, żeby sprawdzić, czy to nie miejsce podłączone na serwerze z innego folderu. Został więc w kwarantannie. Przywróć tę rzecz i usuń ją na samym serwerze."
                        : "Serwer nie pozwala zmienić nazwy folderu „" + Shown(path) + "”: coś w nim jest otwarte albo to miejsce podłączone na serwerze z innego folderu lub dysku. Wtedy zniknęłyby cudze pliki, więc został w kwarantannie."));
                    return false;
                }
                QuarantinePoints.At("net.purge.aside");
                error = h.Rename(path);
                if (FolderReader.Gone(error)) throw hands.Problem(error, path);
                if (error == 0) return true;
                over = true;
                stayed = new Refusal(Codes.Failed, "Usuwanie zostało przerwane: serwer nie pozwolił oddać nazwy folderowi „" + Shown(path) + "”, który nazywa się teraz „" + Shown(path + aside) + "”. „Przywróć” odda mu właściwą.");
                return false;
            }
        }

        /// <summary>Gives back the names a removal that was cut off has left changed. `path` = where `top` lies.</summary>
        public static void Mend(INetHands hands, NetEntry top, string path, string aside)
        {
            Stack<KeyValuePair<NetEntry, string>> waiting = new Stack<KeyValuePair<NetEntry, string>>();
            waiting.Push(new KeyValuePair<NetEntry, string>(top, path));
            while (waiting.Count > 0)
            {
                KeyValuePair<NetEntry, string> at = waiting.Pop();
                foreach (NetEntry e in at.Key.Inside)
                {
                    if (e.Inside == null) continue;
                    string name = e.Facts.Name, now = at.Value + "\\" + name;
                    while (name.Length > aside.Length && name.EndsWith(aside, StringComparison.Ordinal)) name = name.Substring(0, name.Length - aside.Length);
                    string was = at.Value + "\\" + name;
                    if (was != now)
                    {
                        int error;
                        using (INetOpen h = hands.Open(now, NetHold.Loose, 0, out error)) if (h != null) error = h.Rename(was);
                        if (error != 0) throw hands.Problem(error, Shown(now));
                    }
                    waiting.Push(new KeyValuePair<NetEntry, string>(e, was));
                }
            }
        }

        // ------------------------------------------------------------ one after another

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
                Stays(error == NotEmpty || e.Inside != null && NotThere(error) ? StillIn(e, path) : hands.Problem(error, Shown(path)));
                return;
            }
            if (look != null && hands.Exists(look) != false) { Stays(Unproven(path)); return; }
            Count(e, 1);
            QuarantinePoints.At("net.purge.deleted");
        }

        static Refusal Unproven(string path) { return new Refusal(Codes.Failed, "Serwer nie potwierdza, że „" + Shown(path) + "” zniknęło, więc to zostało w kwarantannie."); }

        void Count(NetEntry e, int one)
        {
            e.Dropped = one > 0;
            NetAsk.Say(delegate()
            {
                gone.Things += one;
                if (e.Directory || e.Again) return;
                gone.Files += one;
                gone.Bytes += one * Math.Max(0, e.Facts.Alloc);
            });
        }

        /// <summary>
        /// A folder that is not empty after all. A server may agree to remove a file and say to nobody that it could not (Samba,
        /// where the account may not write into the folder), so what is still listed is not counted as gone.
        /// </summary>
        Refusal StillIn(NetEntry e, string path)
        {
            Dictionary<string, NetEntry> dropped = new Dictionary<string, NetEntry>();
            foreach (NetEntry o in e.Inside) if (o.Dropped) dropped[o.Facts.Name] = o;
            List<FolderEntry> list = new List<FolderEntry>();
            int error;
            using (INetOpen h = hands.Open(path, NetHold.Place, 0, out error)) if (h != null) h.List(list);
            Refusal why = null;
            foreach (FolderEntry f in list)
            {
                NetEntry o;
                if (!dropped.TryGetValue(f.Name, out o)) continue;
                Count(o, -1);
                if (why == null) why = Unproven(path + "\\" + f.Name);
            }
            return why ?? new Refusal(Codes.Changed, "W tym folderze jest coś, czego serwer nie pokazuje albo czego nie było przy ważeniu („" + Shown(path) + "”).");
        }

        /// <summary>Removes a file or a marked link; a folder is left open on the pile, for what has to go first.</summary>
        void Enter(NetEntry e, string path)
        {
            bool folder = e.Inside != null;
            if (e.Linked || !Last.Sure) { Stays(Elsewhere(Shown(path), "")); return; }
            // Of an empty one nothing is entered.
            if (folder && aside != null && open.Count > 0 && e.Inside.Count > 0)
            {
                if (!Own(e, path)) return;
                // A link beside a mounted folder does get another name, and leads into it all the same: every name has to be asked.
                if (e.Twins != null) foreach (NetEntry t in e.Twins) if (!Own(t, path.Substring(0, path.LastIndexOf('\\') + 1) + t.Facts.Name)) return;
            }
            NetHold hold = !folder ? NetHold.Loose : e.Inside.Exists(delegate(NetEntry i) { return i.Twins != null || aside != null && i.Inside != null; }) ? NetHold.Place : NetHold.Folder;
            INetOpen h = Open(path, hold, e.Facts.Attributes);
            if (h == null) return;
            bool kept = false;
            try
            {
                if (!h.Same(e.Facts) || !folder && !Listed(e, h)) { Stays(Later(path)); return; }
                if (!folder)
                {
                    kept = true;
                    Drop(e, h, path, open.Count == 0 ? path : null);
                    return;
                }
                FolderPlace place = h.Place();
                bool sure = Inside(h, ref place);
                // An empty one takes nothing with it, wherever it is.
                if (e.Inside.Count > 0 && (!sure || !Listed(e, place))) { Stays(Elsewhere(Shown(path), "")); return; }
                Folder f = new Folder();
                f.Entry = e;
                f.Path = path;
                f.Handle = h;
                f.Hold = hold;
                f.Sure = sure;
                Know(f, place, e.Facts.WideId);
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
                if (h == null) { Stays(Later(path)); return; }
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
