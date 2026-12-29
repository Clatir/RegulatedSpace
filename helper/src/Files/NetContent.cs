// Counts what a file or folder on a network disk holds: with the lists of folders the scan asks for (helper/src/Walk) and by
// its rules, so both give the same numbers. No file is opened and no link is followed. No call of Windows:
// tests/ntfs/walk.test.ts compares it with the scan.
using System;
using System.Collections.Generic;
using System.Globalization;
using System.Security.Cryptography;
using RegulatedSpace.Walk;

namespace RegulatedSpace.Files
{
    /// <summary>One file or folder as its folder listed it, with everything below it.</summary>
    public sealed class NetEntry
    {
        public FolderEntry Facts;
        /// <summary>null = a file or a link.</summary>
        public List<NetEntry> Inside;
        /// <summary>Another name of a file that is counted already.</summary>
        public bool Again;
        /// <summary>A link the server followed by itself; what is behind it was not looked at.</summary>
        public bool Linked;
        /// <summary>The same folder stands in this list under another name, and is counted there; `Twins` = there, all such names.</summary>
        public NetEntry Twin;
        public List<NetEntry> Twins;
        /// <summary>The server has agreed to remove it, and it was counted as gone.</summary>
        public bool Dropped;
        /// <summary>What its own list said of where it lies.</summary>
        public FolderPlace Place;

        public bool Directory { get { return (Facts.Attributes & 0x10) != 0; } }

        /// <summary>For what is no link the list has another number in that field.</summary>
        public static uint TagOf(FolderEntry e) { return (e.Attributes & 0x400) != 0 ? e.ReparseTag : 0; }

        /// <summary>It stands for another place. A tag the server did not tell may be one too, so it is not entered either.</summary>
        public static bool Link(FolderEntry e) { return (e.Attributes & 0x400) != 0 && (e.ReparseTag == 0 || QuarantineRules.Link(e.ReparseTag)); }
    }

    public sealed class NetContent
    {
        const int StampLength = 48;
        /// <summary>„Archive” comes with a rename, „normal” means nothing.</summary>
        const uint Changing = 0x20 | 0x80;

        /// <summary>Files and size on disk; a file with more than one name in it once.</summary>
        public long Files, Bytes;
        /// <summary>
        /// Of every name, size, date (not that of the last reading) and attribute in it; the name of the thing itself is left out.
        /// Not of the date a folder was changed: NTFS writes that into the list the folder stands in only when somebody opens the
        /// folder, as this count does, so the second look would find another one. What changes it shows in the names anyway.
        /// Not of the date of coming to be either: a server that keeps none (Samba) makes it up from that of the last reading.
        /// </summary>
        public string Stamp;
        /// <summary>The same of its files alone, without what a server adds by itself (NetMeta.Content).</summary>
        public string Content;
        /// <summary>The latest date of coming to be or of change among everything counted (FILETIME).</summary>
        public long NewestDate;
        /// <summary>The same of the files alone, because a folder changes when something in it goes; as NetMeta.Newest.</summary>
        public long NewestFile;
        /// <summary>The first link in it that the server followed by itself, and the first folder that may be one; null = there is none. „” = the thing itself.</summary>
        public string Link, Unsure;
        public NetEntry Top;

        sealed class Place
        {
            public NetEntry Entry;
            public string Path, Below;
            public Place Up;
            public bool OfServer;
        }

        sealed class Marks : IDisposable
        {
            readonly SHA256 hash = SHA256.Create();

            public void Add(string text)
            {
                // Not through Encoding: half of a surrogate pair must stay what it is.
                byte[] b = new byte[text.Length * 2 + 2];
                Buffer.BlockCopy(text.ToCharArray(), 0, b, 0, b.Length - 2);
                hash.TransformBlock(b, 0, b.Length, b, 0);
            }

            public string End()
            {
                hash.TransformFinalBlock(new byte[0], 0, 0);
                return BitConverter.ToString(hash.Hash).Replace("-", "").ToLowerInvariant().Substring(0, StampLength);
            }

            public void Dispose() { hash.Dispose(); }
        }

        static string Text(params long[] numbers)
        {
            return string.Join("|", Array.ConvertAll<long, string>(numbers, delegate(long n) { return n.ToString(CultureInfo.InvariantCulture); }));
        }

        static Refusal No(string why, string inside) { return new Refusal(Codes.Refused, why + (inside.Length == 0 ? "" : " (" + inside + ")")); }

        /// <summary>
        /// `top` = the thing as its folder lists it, `path` = where it lies, `above` = the folders it lies in, without the root of
        /// the disk. `check` may refuse for something in it (name, folder, attributes, tag); null = nothing is refused.
        /// `fs` = the file system the server names: only there are the numbers of files to be trusted (WalkScan.FindLinks).
        /// `from` = the folder it lies in, `trusted` = whether the server tells the truth about such numbers elsewhere on the disk;
        /// null = nobody has to ask, because the server marks its links.
        /// </summary>
        public static NetContent Count(IFolderReader reader, string fs, FolderEntry top, string path, IList<FolderEntry> above, FolderPlace from, Func<bool> trusted, Func<string, bool, uint, uint, string> check)
        {
            NetContent c = new NetContent();
            c.Top = new NetEntry();
            c.Top.Facts = top;
            string name = path.Substring(path.LastIndexOf('\\') + 1);
            using (Marks all = new Marks())
            using (Marks files = new Marks())
            {
                List<NetEntry> found = new List<NetEntry>();
                Stack<Place> waiting = new Stack<Place>();
                Place first = new Place();
                first.Entry = c.Top;
                first.Path = path;
                first.Below = "";
                c.Note(first, all, files, found);
                if (Enters(top)) waiting.Push(first);
                while (waiting.Count > 0)
                {
                    Place at = waiting.Pop();
                    if (LeadsBack(at, above)) { c.Linked(at, all); continue; }
                    List<FolderEntry> list = new List<FolderEntry>();
                    try { at.Entry.Place = reader.Read(at.Path + "\\", list); }
                    catch (FolderException e) { throw Problem(e, name + at.Below); }
                    FolderPlace up = at.Up == null ? from : at.Up.Entry.Place;
                    bool? inside = true;
                    try { if (trusted != null) inside = ServerLinks.Inside(reader, at.Path + "\\", at.Entry.Place, up); }
                    catch (FolderException e) { throw Problem(e, name + at.Below); }
                    if (ServerLinks.Leads(reader, at.Entry.Facts, at.Path + "\\", list, at.Entry.Place, inside, trusted)) { c.Linked(at, all); continue; }
                    if (inside != true && list.Count > 0 && c.Unsure == null) c.Unsure = at.Below;
                    // One server lists by the letters, another as it likes.
                    list.Sort(delegate(FolderEntry a, FolderEntry b) { return string.CompareOrdinal(a.Name, b.Name); });
                    if (check != null && QuarantineRules.Bare(list.ConvertAll<string>(delegate(FolderEntry e) { return e.Name; }))) throw No(QuarantineRules.RepositoryWhy, at == first ? "" : name + at.Below);
                    at.Entry.Inside = new List<NetEntry>();
                    HashSet<int> twice = trusted == null ? new HashSet<int>() : ServerLinks.Twice(list);
                    for (int i = 0; i < list.Count; i++)
                    {
                        FolderEntry e = list[i];
                        Place p = new Place();
                        p.Entry = new NetEntry();
                        p.Entry.Facts = e;
                        p.Path = at.Path + "\\" + e.Name;
                        p.Below = at.Below + "\\" + e.Name;
                        p.Up = at;
                        p.OfServer = at.OfServer || NetRules.OfServer(e.Name);
                        string why = check == null ? null : check(e.Name, p.Entry.Directory, e.Attributes, NetEntry.TagOf(e));
                        if (why != null) throw No(why, name + p.Below);
                        at.Entry.Inside.Add(p.Entry);
                        c.Note(p, all, files, found);
                        if (twice.Contains(i))
                        {
                            NetEntry one = at.Entry.Inside.Find(delegate(NetEntry o) { return ServerLinks.Plain(o.Facts) && o.Facts.FileId == e.FileId; });
                            p.Entry.Twin = one;
                            if (one.Twins == null) one.Twins = new List<NetEntry>();
                            one.Twins.Add(p.Entry);
                        }
                        else if (Enters(e)) waiting.Push(p);
                    }
                }
                c.Stamp = all.End();
                c.Content = files.End();
                c.Sum(found, fs);
            }
            return c;
        }

        void Linked(Place at, Marks all)
        {
            at.Entry.Linked = true;
            all.Add(at.Below + "|dowiązanie");
            if (Link == null) Link = at.Below;
        }

        static bool Enters(FolderEntry e) { return (e.Attributes & 0x10) != 0 && !NetEntry.Link(e); }

        void Note(Place p, Marks all, Marks files, List<NetEntry> found)
        {
            FolderEntry e = p.Entry.Facts;
            bool dir = p.Entry.Directory;
            NewestDate = Math.Max(NewestDate, Math.Max(e.Created, e.Modified));
            // Some servers tell the size of the folder's own list, which is nobody's file.
            all.Add(p.Below + "|" + Text(dir ? 0 : e.Size, dir ? 0 : e.Modified, e.Attributes & ~Changing, NetEntry.TagOf(e)));
            if (dir) return;
            NewestFile = Math.Max(NewestFile, Math.Max(e.Created, e.Modified) / 10000);
            if (!p.OfServer) files.Add(p.Below + "|" + Text(e.Size, e.Modified));
            found.Add(p.Entry);
        }

        /// <summary>As WalkScan.LeadsBack: a server that follows links by itself shows a folder we are already in.</summary>
        static bool LeadsBack(Place at, IList<FolderEntry> above)
        {
            FolderEntry e = at.Entry.Facts;
            if (e.FileId == 0 || e.FileId == ulong.MaxValue || e.Modified <= UnixEpoch) return false;
            for (Place up = at.Up; up != null; up = up.Up) if (Same(up.Entry.Facts, e)) return true;
            foreach (FolderEntry up in above) if (Same(up, e)) return true;
            return false;
        }

        const long UnixEpoch = 116444736000000000L;

        static bool Same(FolderEntry a, FolderEntry b)
        {
            return a.FileId == b.FileId && a.FileIdHigh == b.FileIdHigh && a.Created / 10000000 == b.Created / 10000000 && a.Modified / 10000000 == b.Modified / 10000000;
        }

        /// <summary>As WalkScan.FindLinks.</summary>
        void Sum(List<NetEntry> found, string fs)
        {
            bool wide = true;
            foreach (NetEntry e in found) wide = wide && e.Facts.WideId;
            if (fs == "NTFS" || fs == "ReFS" && wide)
            {
                Dictionary<string, List<NetEntry>> many = new Dictionary<string, List<NetEntry>>();
                foreach (NetEntry e in found)
                {
                    if (e.Facts.FileId == 0 && e.Facts.FileIdHigh == 0 || e.Facts.FileId == ulong.MaxValue) continue;
                    string id = e.Facts.FileIdHigh.ToString("x", CultureInfo.InvariantCulture) + "-" + e.Facts.FileId.ToString("x", CultureInfo.InvariantCulture);
                    List<NetEntry> list;
                    if (!many.TryGetValue(id, out list)) many[id] = list = new List<NetEntry>();
                    list.Add(e);
                }
                foreach (List<NetEntry> list in many.Values)
                {
                    if (list.Count < 2 || !list.TrueForAll(delegate(NetEntry e) { return e.Facts.Size == list[0].Facts.Size && e.Facts.Alloc == list[0].Facts.Alloc; })) continue;
                    for (int i = 1; i < list.Count; i++) list[i].Again = true;
                }
            }
            foreach (NetEntry e in found)
            {
                if (e.Again) continue;
                Files++;
                Bytes += Math.Max(0, e.Facts.Alloc);
            }
        }

        public static Refusal Problem(FolderException e, string where)
        {
            switch (e.Reason)
            {
                case "denied": return new Refusal(Codes.Refused, "Serwer nie pozwala zajrzeć do folderu „" + where + "”, więc nie wiadomo, co w nim jest.");
                case "changed": return new Refusal(Codes.Changed, "Zawartość zmienia się w tej chwili, więc nie da się jej policzyć. Zamknij program, który tam pisze, i spróbuj jeszcze raz.");
                case "busy": return new Refusal(QuarantineExit.InUse, "Folder „" + where + "” jest teraz używany przez inny program, na tym komputerze albo na innym.");
                case "offline": return new NetGone(e.Message);
                default: return new Refusal(Codes.Failed, "Folder „" + where + "” nie dał się przeczytać (" + e.Message + ").");
            }
        }
    }

    /// <summary>The way to the server broke: what was asked last may have been done and may not.</summary>
    public sealed class NetGone : Refusal
    {
        public NetGone(string detail) : base(Codes.Failed, "Połączenie z dyskiem sieciowym zostało przerwane (" + detail + ").") { }
    }
}
