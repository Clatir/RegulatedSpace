// What must never go to the quarantine from a network disk (docs/kontrakty.md 10). The rules and the words are those of
// QuarantineRules; here is only what a share adds: a shared folder can be a disk with Windows, or a part of one, and then its
// folders are as untouchable as on the computer they belong to. No call of Windows: tests/unit/net-rules.test.ts.
using System;
using System.Collections.Generic;

namespace RegulatedSpace
{
    /// <summary>What a shared folder is on the disk it comes from.</summary>
    public sealed class NetShape
    {
        /// <summary>A disk with Windows, or a folder of one.</summary>
        public bool Windows;
        /// <summary>Where on that disk the shared folder lies: "" = it is the whole disk, „\Users”, „\Users\konto”.</summary>
        public string Above = "";

        /// <summary>`has` = this lies in the shared folder. A share of an administrator („C$”) tells by its name what it is.</summary>
        public static NetShape Of(string share, Func<string, bool> has)
        {
            string name = share.Substring(share.LastIndexOf('\\') + 1);
            NetShape s = new NetShape();
            s.Windows = true;
            if (string.Equals(name, "ADMIN$", StringComparison.OrdinalIgnoreCase) || has("System32\\ntdll.dll")) s.Above = "\\Windows";
            else if (has("Windows\\System32")) s.Above = "";
            else if (has("Public") && has("Default\\AppData")) s.Above = "\\Users";
            else if (has("NTUSER.DAT") && has("AppData")) s.Above = "\\Users\\" + name;
            else if (has("Common Files") && has("Windows NT")) s.Above = "\\Program Files";
            else if (has("Microsoft\\Windows") && has("Package Cache")) s.Above = "\\ProgramData";
            else s.Windows = false;
            return s;
        }
    }

    public sealed class NetRules
    {
        /// <summary>Folders servers keep for themselves beside the files, at any depth: bins, then snapshots, thumbnails and notes. The same list as in src/shared/net.ts.</summary>
        static readonly string[] ServerBins = { "$Recycle.Bin", "#recycle", "@Recycle", ".recycle", ".Trashes", "Network Trash Folder" };
        static readonly string[] ServerData =
        {
            "System Volume Information", "#snapshot", ".snapshot", ".snapshots", "~snapshot", "@Recently-Snapshot", ".zfs", "@eaDir", "@tmp", "@sharebin", "lost+found", "Temporary Items"
        };

        /// <summary>No name can have this character, so nothing lies below.</summary>
        const string Nowhere = "\\?";

        readonly NetPlace disk;
        /// <summary>„N:”</summary>
        readonly string drive;
        /// <summary>Where the root of the disk lies on the disk of the server, with the letter in front: „N:”, „N:\Users”, „N:\projekty”.</summary>
        readonly string start;
        /// <summary>The same for the shared folder itself, when the letter stands for a folder in it; null = not known.</summary>
        readonly string shareStart;
        readonly QuarantineFacts facts = new QuarantineFacts();
        /// <summary>Pairs: the place in the words of the disk it comes from, and as it was given.</summary>
        readonly List<string[]> keep = new List<string[]>(), whole = new List<string[]>();

        /// <summary>
        /// `disk` = any place on it. `ofShare` = the shape of the shared folder, null when it cannot be looked into; `ofRoot` = the
        /// shape of the folder the letter stands for. `account` = the name of the folder this account has on this computer.
        /// </summary>
        public NetRules(NetPlace disk, NetShape ofShare, NetShape ofRoot, string account)
        {
            this.disk = disk;
            drive = (disk.Root[1] == ':' ? disk.Root.Substring(0, 1) : "X") + ":";
            string below = disk.Address.Substring(disk.Share.Length);
            NetShape shape = below.Length > 0 && ofShare != null ? ofShare : ofRoot;
            start = drive + shape.Above + (shape == ofRoot ? "" : below);
            shareStart = below.Length == 0 ? start : shape == ofRoot ? null : drive + shape.Above;
            string top = shape.Windows ? drive : drive + Nowhere;
            facts.Windows = top + "\\Windows";
            facts.ProgramData = top + "\\ProgramData";
            facts.Users = top + "\\Users";
            string mine = shape.Above.StartsWith("\\Users\\", StringComparison.OrdinalIgnoreCase) ? shape.Above.Substring(7) : account;
            if (shape.Windows && !string.IsNullOrEmpty(mine)) facts.Profile = facts.Users + "\\" + mine;
            if (!shape.Windows) return;
            foreach (string p in new[] { "\\Program Files", "\\Program Files (x86)" }) facts.ProgramFiles.Add(top + p);
        }

        // ------------------------------------------------------------ what this computer knows

        static bool Within(string path, string top) { return QuarantineRules.Within(path, top); }

        /// <summary>The place in the words of the disk it comes from; null = it is not on this disk nor around it.</summary>
        string Known(NetPlace p)
        {
            string at = p.Unc, root = disk.Address.Length == 0 ? disk.Root.TrimEnd('\\') : disk.Address;
            at = at.TrimEnd('\\');
            if (Within(at, root)) return start + at.Substring(root.Length);
            // Above the root of this disk: it takes the whole disk with it.
            return shareStart != null && disk.Share.Length > 0 && Within(at, disk.Share) ? shareStart + at.Substring(disk.Share.Length) : null;
        }

        static void Add(List<QuarantinePlace> into, string path, string name)
        {
            if (path != null) into.Add(new QuarantinePlace(path, name));
        }

        public void Program(NetPlace p, string name) { Add(facts.Programs, Known(p), name); }
        public void Service(NetPlace p, string name) { Add(facts.Services, Known(p), name); }
        public void Running(NetPlace p, string name) { Add(facts.Running, Known(p), name); }

        public void Synced(NetPlace p)
        {
            string known = Known(p);
            if (known != null) facts.Synced.Add(known);
        }

        /// <summary>A place of „nie ruszać”, or a repository the window knows of. `shown` = as the person has it.</summary>
        public void Keep(NetPlace p, string shown)
        {
            string known = Known(p);
            if (known != null) keep.Add(new[] { known, shown });
        }

        /// <summary>The desktop or the documents of this account, kept on the server: what is inside may go, the folder itself may not.</summary>
        public void Whole(NetPlace p, string shown)
        {
            string known = Known(p);
            if (known != null) whole.Add(new[] { known, shown });
        }

        // ------------------------------------------------------------ the answers

        /// <summary>The sentence with the path a person sees in place of the one on the disk of the server.</summary>
        string Said(string why)
        {
            return why == null ? null : why.Replace(start + "\\", disk.Root);
        }

        static bool One(string[] names, string name)
        {
            return Array.Exists(names, delegate(string s) { return string.Equals(name, s, StringComparison.OrdinalIgnoreCase); });
        }

        static bool Bin(string name)
        {
            // The number of the user follows.
            return name.StartsWith(".Trash-", StringComparison.OrdinalIgnoreCase) || One(ServerBins, name);
        }

        public static bool OfServer(string name) { return Bin(name) || One(ServerData, name); }

        static string Server(string rest)
        {
            string name = Array.Find(rest.Split('\\'), OfServer);
            return name == null ? null : Bin(name) ? "To Kosz serwera, który udostępnia ten dysk. Opróżnia się go na tamtym komputerze." : "To kopie albo dane serwera, który udostępnia ten dysk. Zarządza nimi on sam.";
        }

        /// <summary>Places where nothing is put and nothing is taken from, so also not back from the quarantine; null = nothing against it.</summary>
        public string SystemReason(string rest)
        {
            if (rest.Length == 0) return "To cały dysk. Program nigdy nie rusza korzenia dysku.";
            return Server(rest) ?? Said(QuarantineRules.SystemReason(start + "\\" + rest, facts)) ?? (start == drive ? null : QuarantineRules.SystemReason(drive + "\\" + rest, Plain()));
        }

        /// <summary>The places nothing is taken from, whoever uses it.</summary>
        public string PlaceReason(string rest)
        {
            return SystemReason(rest) ?? Said(QuarantineRules.PlaceReason(start + "\\" + rest, facts)) ?? (start == drive ? null : QuarantineRules.PlaceReason(drive + "\\" + rest, Plain()));
        }

        /// <summary>All the rules for taking this away.</summary>
        public string Reason(string rest, bool directory)
        {
            string why = PlaceReason(rest);
            if (why != null) return why;
            string path = start + "\\" + rest;
            foreach (string[] k in keep) if (Within(path, k[0]) || Within(k[0], path)) return QuarantineRules.KeepWhy + k[1];
            foreach (string[] w in whole) if (Within(w[0], path)) return "Windows i programy oczekują folderu „" + w[1] + "” w tym miejscu. Wybierz coś w środku.";
            why = Said(QuarantineRules.Reason(path, directory, facts, new string[0]));
            if (why != null) return why;
            // Which of them somebody uses only the registry of that computer knows.
            foreach (string p in facts.ProgramFiles) if (Within(path, p)) return "To folder programów zainstalowanych na tamtym komputerze. Stąd nie wiadomo, które są potrzebne, więc usuń program tam, gdzie jest zainstalowany.";
            return null;
        }

        /// <summary>For a letter that stands for a folder in a share: its own root has the names of a root too.</summary>
        QuarantineFacts Plain()
        {
            QuarantineFacts f = new QuarantineFacts();
            f.Windows = drive + Nowhere + "\\Windows";
            f.ProgramData = drive + Nowhere + "\\ProgramData";
            f.Users = drive + Nowhere + "\\Users";
            return f;
        }

        // ------------------------------------------------------------ what lies above

        /// <summary>
        /// A folder with these names keeps everything below it: a repository, or a folder some program keeps in step with other
        /// computers. null = it does not.
        /// </summary>
        public static string AboveReason(IEnumerable<string> names)
        {
            List<string> all = new List<string>(names);
            foreach (string n in all)
            {
                foreach (string s in QuarantineRules.Repository) if (string.Equals(n, s, StringComparison.OrdinalIgnoreCase)) return QuarantineRules.RepositoryWhy;
                foreach (string s in QuarantineRules.SyncMarks) if (string.Equals(n, s, StringComparison.OrdinalIgnoreCase)) return QuarantineRules.SyncedWhy;
            }
            return QuarantineRules.Bare(all) ? QuarantineRules.RepositoryWhy : null;
        }
    }
}
