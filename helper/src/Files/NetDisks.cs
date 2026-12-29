// The network disks of this account during one command, and the rules for each of them (NetRules): what this computer knows
// about programs, services and clouds, laid over what the server shares.
using System;
using System.Collections.Generic;
using System.IO;
using System.Threading;
using Microsoft.Win32.SafeHandles;
using RegulatedSpace.Walk;

namespace RegulatedSpace.Files
{
    /// <summary>One network disk during one command. Everything here asks the server, so only inside NetAsk.</summary>
    sealed class NetDisk
    {
        sealed class Reader : IFolderReader, IPlaceReader
        {
            readonly FolderReader inner;

            public Reader(string fs)
            {
                inner = new FolderReader(fs);
                inner.Answered = NetAsk.Beat;
            }

            public FolderPlace Read(string path, List<FolderEntry> into)
            {
                NetAsk.Beat();
                FolderPlace place = inner.Read(path, into);
                NetAsk.Beat();
                return place;
            }

            public FolderPlace Place(string path)
            {
                NetAsk.Beat();
                FolderPlace place = inner.Place(path);
                NetAsk.Beat();
                return place;
            }

            public FolderPlace PlaceOf(SafeFileHandle folder)
            {
                NetAsk.Beat();
                FolderPlace place = inner.PlaceOf(folder);
                NetAsk.Beat();
                return place;
            }

            public bool? Is(SafeFileHandle h, FolderEntry listed)
            {
                NetAsk.Beat();
                bool? same = inner.Is(h, listed);
                NetAsk.Beat();
                return same;
            }

            public void List(SafeFileHandle folder, List<FolderEntry> into)
            {
                NetAsk.Beat();
                inner.List(folder, into);
                NetAsk.Beat();
            }
        }

        /// <summary>The root of the disk.</summary>
        public readonly NetPlace Place;
        readonly Func<NetDisk, NetRules> rulesOf;
        readonly Dictionary<string, string> above = new Dictionary<string, string>();
        NetRules rules;
        Reader reader;
        string fs;
        /// <summary>The server marks what leads elsewhere (Volumes.MarksLinks), so no number has to tell.</summary>
        bool marks;
        readonly object once = new object();
        bool? trusted;
        /// <summary>„” = not a folder of this computer.</summary>
        string own;

        public NetDisk(NetPlace root, Func<NetDisk, NetRules> rulesOf)
        {
            Place = root;
            this.rulesOf = rulesOf;
        }

        /// <summary>„N:” or `\\server\folder`.</summary>
        public string Shown { get { return Place.Root.TrimEnd('\\'); } }
        public string Address { get { return Place.Address.Length == 0 ? Shown : Place.Address; } }
        public NetRules Rules { get { return rules ?? (rules = rulesOf(this)); } }

        /// <summary>What the disk is; before many threads ask about it at once.</summary>
        public void Ask()
        {
            if (reader != null) return;
            NetAsk.Beat();
            VolumeFacts v = Volumes.Read(Place.Root);
            NetAsk.Beat();
            if (v == null) throw new NetGone("dysk " + Shown + " nie odpowiada");
            fs = v.Fs;
            NetAsk.Beat();
            marks = Volumes.MarksLinks(Place.Root);
            // Only for a test: there is no other server than Windows there.
            try { QuarantinePoints.Asked("net.disk.marks"); }
            catch (IOException) { marks = false; }
            NetAsk.Beat();
            reader = new Reader(fs);
        }

        /// <summary>For NetRemoval: what the name of a folder in the thing `id` ends with for a moment; null = this server needs no such trial.</summary>
        public string Aside(string id)
        {
            Ask();
            return marks ? null : AsideOf(id);
        }

        public static string AsideOf(string id) { return "~" + id.Substring(0, 8); }

        public List<FolderEntry> List(string folder, string shown)
        {
            FolderPlace place;
            return List(folder, shown, out place);
        }

        public List<FolderEntry> List(string folder, string shown, out FolderPlace place)
        {
            Ask();
            List<FolderEntry> all = new List<FolderEntry>();
            try { place = reader.Read(folder + "\\", all); }
            catch (FolderException e) { throw NetContent.Problem(e, shown); }
            return all;
        }

        /// <summary>Of a folder that is held.</summary>
        public FolderPlace PlaceOf(SafeFileHandle folder, string shown)
        {
            Ask();
            try { return reader.PlaceOf(folder); }
            catch (FolderException e) { throw NetContent.Problem(e, shown); }
        }

        /// <summary>The list of a folder that is held: also of one whose path somebody has meanwhile led elsewhere.</summary>
        public void List(SafeFileHandle folder, string shown, List<FolderEntry> into)
        {
            Ask();
            try { reader.List(folder, into); }
            catch (FolderException e) { throw NetContent.Problem(e, shown); }
        }

        public bool? Is(SafeFileHandle h, FolderEntry listed)
        {
            Ask();
            return reader.Is(h, listed);
        }

        /// <summary>ServerLinks.Inside. `held` = what the folder at `path` says itself, `from` = the one it was found in.</summary>
        public bool? Inside(string path, FolderPlace held, FolderPlace from)
        {
            Ask();
            if (marks) return true;
            try { return ServerLinks.Inside(reader, path + "\\", held, from); }
            catch (FolderException e) { throw NetContent.Problem(e, path); }
        }

        /// <summary>Whether this server tells the truth about where its folders lie.</summary>
        bool Trusted()
        {
            lock (once)
            {
                if (trusted == null)
                    try { trusted = ServerLinks.Trusted(reader, Place.Root); }
                    catch (FolderException e) { throw NetContent.Problem(e, Shown); }
                return trusted.Value;
            }
        }

        /// <summary>A folder on the way that is a link the server follows by itself. `held` = the folder at `path`, `from` = the one it was found in.</summary>
        public bool Linked(FolderEntry facts, string path, FolderPlace held, FolderPlace from)
        {
            // Asked for its list only when there is a doubt.
            return Inside(path, held, from) == false && ServerLinks.Leads(reader, facts, path + "\\", List(path, path), held, false, Trusted);
        }

        /// <summary>
        /// `rules` = refuse for something in it, as when it is to be taken away. `from` = the folder it lies in, `proven` = that one
        /// has told the truth about where it lies itself.
        /// </summary>
        public NetContent Count(FolderEntry top, string path, IList<FolderEntry> way, FolderPlace from, bool proven, bool rules)
        {
            Ask();
            return NetContent.Count(reader, fs, top, path, way, from, marks ? (Func<bool>)null : delegate() { return proven || Trusted(); }, rules ? QuarantineRules.InsideReason : (Func<string, bool, uint, uint, string>)null);
        }

        readonly Dictionary<string, List<FolderEntry>> lists = new Dictionary<string, List<FolderEntry>>();

        /// <summary>ServerLinks.Double in this folder, which is listed once for one command.</summary>
        public string Double(string folder, string name, Func<uint> names)
        {
            Ask();
            if (marks) return null;
            List<FolderEntry> list;
            if (!lists.TryGetValue(folder, out list)) lists[folder] = list = List(folder, folder);
            return ServerLinks.Double(list, name, names);
        }

        /// <summary>Bins a server fills by itself when somebody on another computer removes something: Synology, QNAP, Samba. Asked anew each time, because some are made with the first file.</summary>
        static readonly string[] OwnBins = { "#recycle", "@Recycle", ".recycle" };

        /// <summary>The name of such a bin on this share; null = none is seen.</summary>
        public string OwnBin()
        {
            Ask();
            foreach (string root in new[] { Shown, Place.Share })
            {
                if (root.Length == 0 || root == Place.Share && Address.Length == Place.Share.Length) continue;
                try
                {
                    foreach (FolderEntry e in List(root, root))
                        if ((e.Attributes & Native.ATTR_DIRECTORY) != 0 && Array.Exists(OwnBins, delegate(string b) { return string.Equals(b, e.Name, StringComparison.OrdinalIgnoreCase); })) return e.Name;
                }
                catch (NetGone) { throw; }
                catch (Refusal) { }
            }
            return null;
        }

        /// <summary>A repository or a folder in step with others above the thing; asked once for each folder. null = there is none.</summary>
        public string AboveReason(string folder)
        {
            for (; ; folder = folder.Substring(0, folder.LastIndexOf('\\')))
            {
                string why = Look(folder, false);
                if (why != null) return why;
                if (folder.Length <= Shown.Length) break;
            }
            // The letter may stand for a folder deep in the share, and what keeps it may lie higher.
            for (string at = Place.Address; Place.Share.Length > 0 && at.Length > Place.Share.Length; )
            {
                at = at.Substring(0, at.LastIndexOf('\\'));
                string why = Look(at, true);
                if (why != null) return why;
            }
            return null;
        }

        /// <summary>`may` = it is outside of what this account has connected, so it need not be let in; then nobody knows, and that is no reason.</summary>
        string Look(string folder, bool may)
        {
            string why;
            if (above.TryGetValue(folder, out why)) return why;
            try { why = NetRules.AboveReason(List(folder, folder).ConvertAll<string>(delegate(FolderEntry e) { return e.Name; })); }
            catch (NetGone) { throw; }
            catch (Refusal) { if (!may) throw; }
            return above[folder] = why;
        }

        /// <summary>As many as the service takes at once (QuarantineCommands), and as much text.</summary>
        const int MostAsked = 200, MostText = 400 * 1024;

        /// <summary>What the command is about, in its order: the service is then asked about many things at once, because each question takes it a while.</summary>
        public readonly List<string> Coming = new List<string>();
        int came;
        readonly Dictionary<string, string> ownSaid = new Dictionary<string, string>(StringComparer.OrdinalIgnoreCase);
        Refusal ownFailed;

        /// <summary>
        /// On a share of this computer the thing has an ordinary path too, and there the service knows more: what is installed, what
        /// lies above the share, whose folders these are. null = nothing against it, or it is another computer's.
        /// </summary>
        public string OwnReason(string rest)
        {
            if (own == null) own = DiskList.OwnFolder(Place, DiskList.Own()) ?? "";
            if (own.Length == 0) return null;
            string why;
            if (ownSaid.TryGetValue(rest, out why)) return why;
            if (ownFailed != null) throw ownFailed;
            List<string> asked = new List<string> { rest };
            for (int text = 3 * rest.Length; came < Coming.Count && asked.Count < MostAsked && text < MostText; came++)
            {
                string next = Coming[came];
                if (string.Equals(next, rest, StringComparison.OrdinalIgnoreCase)) continue;
                asked.Add(next);
                text += 3 * next.Length;
            }
            List<object> items = null;
            Thread asking = new Thread(delegate()
            {
                try { items = NetService.Ask(new JObj().Set("cmd", "files.measure").Set("paths", asked.ConvertAll<object>(delegate(string r) { return own.TrimEnd('\\') + "\\" + r; })).Set("leaving", true).Set("rulesOnly", true))["items"] as List<object>; }
                catch (Exception e) { ownFailed = e as Refusal ?? new Refusal(Codes.Failed, "Usługa pomocnika nie odpowiedziała: " + e.Message); }
            });
            asking.IsBackground = true;
            asking.Start();
            // It is this computer that works meanwhile, so the server is not silent.
            while (!asking.Join(20)) NetAsk.Beat();
            if (ownFailed == null && (items == null || items.Count != asked.Count)) ownFailed = new Refusal(Codes.Failed, "Usługa pomocnika odpowiedziała niezrozumiale.");
            if (ownFailed != null) throw ownFailed;
            for (int i = 0; i < asked.Count; i++)
            {
                Dictionary<string, object> one = items[i] as Dictionary<string, object>;
                ownSaid[asked[i]] = one != null && Json.Str(one, "code") == Codes.Refused ? Json.Str(one, "error") : null;
            }
            return ownSaid[rest];
        }
    }

    /// <summary>The network disks of one command.</summary>
    sealed class NetDisks
    {
        readonly string account;
        readonly IList<string> keep;
        readonly Dictionary<string, NetDisk> known = new Dictionary<string, NetDisk>(StringComparer.OrdinalIgnoreCase);
        readonly object once = new object();
        MovePlaces places;
        List<NetPlace> letters;

        public NetDisks(string account, IList<string> keep)
        {
            this.account = account;
            this.keep = keep;
        }

        /// <summary>A test build touches only the shares of the tests.</summary>
        static bool Allowed(NetPlace p)
        {
#if RS_TEST
            foreach (string server in new[] { "\\\\localhost\\rs-", "\\\\127.0.0.1\\rs-" }) if (p.Share.StartsWith(server, StringComparison.OrdinalIgnoreCase)) return true;
            return false;
#else
            return true;
#endif
        }

        List<NetPlace> Letters { get { return letters ?? (letters = NetLetters.All()); } }

        NetDisk Of(NetPlace root)
        {
            NetDisk d;
            if (!known.TryGetValue(root.Root, out d)) known[root.Root] = d = new NetDisk(root, Rules);
            return d;
        }

        /// <summary>Every connected network disk; two letters of one share are one disk.</summary>
        public List<NetDisk> All()
        {
            List<NetDisk> all = new List<NetDisk>();
            foreach (NetPlace p in Letters) if (Allowed(p) && !all.Exists(delegate(NetDisk d) { return d.Place.SameRoot(p); })) all.Add(Of(p));
            return all;
        }

        /// <summary>
        /// The disk of this path and what is left of the path. `leaving` = it is to be taken away: then it needs a letter, because
        /// only what lies on one is found again.
        /// </summary>
        public NetDisk Find(string path, bool leaving, out string rest)
        {
            NetPlace p = NetLetters.PlaceOf(path);
            if (p == null) throw new Refusal(Codes.Argument, "To nie jest miejsce na dysku sieciowym.");
            if (!Allowed(p)) throw new Refusal(Codes.RefusedTest, "Wersja testowa działa tylko w miejscu testu.");
            rest = p.Rest;
            NetPlace root = NetPlace.Of(p.Root, NetLetters.Address);
            if (leaving && p.Root[0] == '\\')
            {
                root = Letters.Find(delegate(NetPlace l) { return l.Address.Length > 0 && QuarantineRules.Within(p.Unc, l.Address); });
                if (root == null) throw new Refusal(Codes.Refused, "Podłącz ten folder w Windowsie jako dysk z literą („Mapuj dysk sieciowy”). Bez litery program nie znalazłby potem tej rzeczy w kwarantannie.");
                rest = p.Unc.Substring(root.Address.Length).Trim('\\');
            }
            // The rules for the text are those of a path with a letter; a name may end with a dot, no part of Windows rewrites it on the way.
            PathGuard.Parts("X:\\" + rest, true);
            return Of(root);
        }

        /// <summary>`share` = its address, `root` = where it is looked into; null = this account may not.</summary>
        static NetShape Shape(string share, string root)
        {
            return NetFile.Has(root) ? NetShape.Of(share, delegate(string name) { return NetFile.Has(root + name); }) : null;
        }

        NetRules Rules(NetDisk disk)
        {
            NetPlace p = disk.Place;
            NetShape shape = Shape(disk.Address, p.Root);
            if (shape == null) throw new Refusal(Codes.Refused, "Serwer nie pozwala zajrzeć na dysk " + disk.Shown + ", więc nie wiadomo, co można z niego zabrać.");
            lock (once) if (places == null) places = HomePlaces.Read(account);
            NetRules rules = new NetRules(p, p.Address.Length > p.Share.Length ? Shape(p.Share, p.Share + "\\") : null, shape, Path.GetFileName(places.Profile));
            // On a share of this computer lies what is known by an ordinary path: its programs, and what was marked there.
            string shared = DiskList.OwnFolder(NetPlace.Of(p.Share, NetLetters.Address), DiskList.Own());
            Action<string, Action<NetPlace>> tell = delegate(string path, Action<NetPlace> what)
            {
                NetPlace at = NetLetters.PlaceOf(path);
                if (at == null && shared != null) at = NetLetters.PlaceOf(NetPlace.ThroughShare(path, p.Share, shared));
                if (at != null) what(at);
            };
            foreach (MovePlace m in places.Programs) { MovePlace x = m; tell(x.Path, delegate(NetPlace at) { rules.Program(at, x.Name); }); }
            foreach (MovePlace m in places.Services) { MovePlace x = m; tell(x.Path, delegate(NetPlace at) { rules.Service(at, x.Name); }); }
            foreach (MovePlace m in places.Running) { MovePlace x = m; tell(x.Path, delegate(NetPlace at) { rules.Running(at, x.Name); }); }
            foreach (string x in places.Synced) tell(x, rules.Synced);
            foreach (string k in places.Known) { string x = k; tell(x, delegate(NetPlace at) { rules.Whole(at, x); }); }
            foreach (string k in keep) { string x = k; tell(x, delegate(NetPlace at) { rules.Keep(SameShare(at, p), x); }); }
            return rules;
        }

        const int NameMs = 5000;
        readonly Dictionary<string, bool> names = new Dictionary<string, bool>(StringComparer.OrdinalIgnoreCase);

        /// <summary>
        /// One server has several names, and `\\nas\dane` may be marked while the letter leads to `\\192.168.1.5\dane`. The folder that
        /// is shared says whether they are one; a server that does not answer to that name is another.
        /// </summary>
        NetPlace SameShare(NetPlace at, NetPlace disk)
        {
            if (at.Share.Length == 0 || disk.Share.Length == 0 || string.Equals(at.Share, disk.Share, StringComparison.OrdinalIgnoreCase)) return at;
            if (!string.Equals(Path.GetFileName(at.Share), Path.GetFileName(disk.Share), StringComparison.OrdinalIgnoreCase)) return at;
            string pair = at.Share + "|" + disk.Share;
            bool same;
            lock (names) if (!names.TryGetValue(pair, out same))
            {
                try { NetAsk.Run(NameMs, delegate() { bool one = MarkOf(at.Share) == MarkOf(disk.Share); NetAsk.Say(delegate() { same = one; }); }); }
                catch (Refusal) { }
                NetAsk.Beat();
                names[pair] = same;
            }
            return same ? NetPlace.Of(disk.Share + at.Unc.Substring(at.Share.Length), NetLetters.Address) : at;
        }

        static string MarkOf(string share)
        {
            using (SafeFileHandle h = NetFile.Hold(share + "\\", share)) return NetFile.MarkOf(h, share);
        }
    }
}
