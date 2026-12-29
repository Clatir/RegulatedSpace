// The network disks of this account during one command, and the rules for each of them (NetRules): what this computer knows
// about programs, services and clouds, laid over what the server shares.
using System;
using System.Collections.Generic;
using System.IO;
using Microsoft.Win32.SafeHandles;
using RegulatedSpace.Walk;

namespace RegulatedSpace.Files
{
    /// <summary>One network disk during one command. Everything here asks the server, so only inside NetAsk.</summary>
    sealed class NetDisk
    {
        sealed class Reader : IFolderReader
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

            public FolderPlace PlaceOf(SafeFileHandle folder)
            {
                NetAsk.Beat();
                FolderPlace place = inner.PlaceOf(folder);
                NetAsk.Beat();
                return place;
            }
        }

        /// <summary>The root of the disk.</summary>
        public readonly NetPlace Place;
        readonly Func<NetDisk, NetRules> rulesOf;
        readonly Dictionary<string, string> above = new Dictionary<string, string>();
        NetRules rules;
        Reader reader;
        string fs;
        readonly object once = new object();
        bool? trusted;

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
            reader = new Reader(fs);
        }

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
            if (held.In(from) != false || !ServerLinks.Plain(facts)) return false;
            return ServerLinks.Honest(reader, path + "\\", List(path, path), held) ?? Trusted();
        }

        /// <summary>
        /// `rules` = refuse for something in it, as when it is to be taken away. `from` = the folder it lies in, `proven` = that one
        /// has told the truth about where it lies itself.
        /// </summary>
        public NetContent Count(FolderEntry top, string path, IList<FolderEntry> way, FolderPlace from, bool proven, bool rules)
        {
            Ask();
            return NetContent.Count(reader, fs, top, path, way, from, delegate() { return proven || Trusted(); }, rules ? QuarantineRules.InsideReason : (Func<string, bool, uint, uint, string>)null);
        }

        /// <summary>A repository or a folder in step with others above the thing; asked once for each folder. null = there is none.</summary>
        public string AboveReason(string folder)
        {
            for (; ; )
            {
                string why;
                if (!above.TryGetValue(folder, out why)) above[folder] = why = NetRules.AboveReason(List(folder, folder).ConvertAll<string>(delegate(FolderEntry e) { return e.Name; }));
                if (why != null || folder.Length <= Shown.Length) return why;
                folder = folder.Substring(0, folder.LastIndexOf('\\'));
            }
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
            string shared = p.Share.Length > 0 && DiskList.Own().Is(p.Share) == true ? NetLetters.FolderOf(p.Share.Substring(p.Share.LastIndexOf('\\') + 1)) : null;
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
            foreach (string k in keep) { string x = k; tell(x, delegate(NetPlace at) { rules.Keep(at, x); }); }
            return rules;
        }
    }
}
