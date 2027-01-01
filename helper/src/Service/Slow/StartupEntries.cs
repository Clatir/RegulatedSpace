// One entry of the autostart, found again by its identifier: the client says only which one (`run-user:Name`), and what it
// starts and how it is switched on is read here. The identifiers and the places are those of the agent's list
// (Inventory/StartupList.cs); tests/unit/startup-places.test.ts holds the two together.
using System;
using System.IO;
using Microsoft.Win32;
using Microsoft.Win32.SafeHandles;

namespace RegulatedSpace
{
    public sealed class StartupEntry
    {
        public string Name;
        /// <summary>The file, or its name when the file is not there.</summary>
        public string Program;
        /// <summary>null = an ordinary program, whichever way its command is read.</summary>
        public Guarded Guard;
        /// <summary>What the delayed start opens; null = it cannot be delayed, `NoDelay` says why.</summary>
        public string Start, NoDelay;
        public string Arguments = "", Folder;
        /// <summary>The command as it is written there, to know later whether it is still the same.</summary>
        public string Written;
        public bool Machine;
        /// <summary>The app of the Store; null = an ordinary program.</summary>
        public string Family;
        /// <summary>The place of the entry (null = the Store) and its name there.</summary>
        internal StartupPlaceOf Place;
        internal string Key;
    }

    public sealed class StartupPlaceOf
    {
        public readonly string Source, Root, Key, Approved;

        StartupPlaceOf(string source, string root, string key, string approved)
        {
            Source = source;
            Root = root;
            Key = key;
            Approved = approved;
        }

        const string Current = "Software\\Microsoft\\Windows\\CurrentVersion\\";
        public const string Switches = Current + "Explorer\\StartupApproved\\";
        public const string Folders = Current + "Explorer\\User Shell Folders";

        /// <summary>Key = null: a folder of shortcuts.</summary>
        public static readonly StartupPlaceOf[] All =
        {
            new StartupPlaceOf("run-user", RawKey.User, Current + "Run", "Run"),
            new StartupPlaceOf("run-machine", RawKey.Machine, Current + "Run", "Run"),
            new StartupPlaceOf("run-machine-32", RawKey.Machine, "Software\\WOW6432Node\\Microsoft\\Windows\\CurrentVersion\\Run", "Run32"),
            new StartupPlaceOf("folder-user", RawKey.User, null, "StartupFolder"),
            new StartupPlaceOf("folder-common", RawKey.Machine, null, "StartupFolder")
        };
    }

    public static class StartupEntries
    {
        const string Model = "Local Settings\\Software\\Microsoft\\Windows\\CurrentVersion\\AppModel\\";
        const int MaxShortcut = 256 * 1024;
        const string NoFile = "Nie ma pliku, który ten wpis uruchamia, więc nie da się go opóźnić.";
        const string OfAccount = "Polecenie tego wpisu zależy od ustawień konta Windowsa, a wpis jest wspólny dla wszystkich kont, więc nie da się go opóźnić. Możesz go wyłączyć.";

        static Refusal None() { return new Refusal(Codes.Missing, "Nie ma już takiego wpisu w autostarcie."); }
        static Refusal Bad() { return new Refusal(Codes.Argument, "Nieprawidłowy identyfikator wpisu autostartu."); }

        /// <summary>What the id says, with nothing read yet; Place = null: an app of the Store.</summary>
        static StartupEntry Named(string id)
        {
            int cut = id == null ? -1 : id.IndexOf(':');
            if (cut < 0 || cut == id.Length - 1 || id.Length > 17000) throw Bad();
            string source = id.Substring(0, cut), name = id.Substring(cut + 1);
            // The register keeps names with any characters, but its calls end a name at the first zero.
            if (name.IndexOf('\0') >= 0) throw Bad();
            StartupEntry e = new StartupEntry();
            e.Key = name;
            foreach (StartupPlaceOf p in StartupPlaceOf.All) if (p.Source == source) e.Place = p;
            if (e.Place == null && source != "store") throw Bad();
            e.Machine = e.Place != null && e.Place.Root == RawKey.Machine;
            return e;
        }

        /// <summary>`asClient` runs its work with the client's rights; everything of the user's is read only inside it.</summary>
        public static StartupEntry Find(string id, Action<Action<ClientAccount>> asClient)
        {
            StartupEntry e = Named(id);
            if (e.Place == null) asClient(delegate(ClientAccount who) { Store(e, who); });
            else if (e.Place.Key != null) Run(e, asClient);
            else Shortcut(e, asClient);
            return e;
        }

        /// <summary>StartupEntry.Written as it is now, without a look at the program: its file may be on a network or held by somebody.</summary>
        public static string Written(string id, Action<Action<ClientAccount>> asClient)
        {
            StartupEntry e = Named(id);
            string text = null;
            Action<ClientAccount> read = delegate(ClientAccount who) { text = e.Place.Key != null ? Command(e, who) : TextOf(ShellLink.Read(Content(FolderOf(who) + "\\" + e.Key))); };
            if (e.Machine) read(null);
            else asClient(read);
            return text;
        }

        /// <summary>The value of the registry; `who`: null = of the computer.</summary>
        static string Command(StartupEntry e, ClientAccount who)
        {
            bool expand;
            string raw = RawKey.AsText(RawKey.Get(e.Place.Root, who == null ? null : who.Sid, e.Place.Key, e.Key), out expand);
            if (!Runs(raw)) throw None();
            return raw;
        }

        static string TextOf(ShellLink link) { return link == null ? null : link.Target + "\n" + link.Arguments + "\n" + link.Folder; }

        /// <summary>The Startup folder; `who`: null = the common one.</summary>
        static string FolderOf(ClientAccount who)
        {
            bool expand;
            string raw = RawKey.AsText(RawKey.Get(who == null ? RawKey.Machine : RawKey.User, who == null ? null : who.Sid, StartupPlaceOf.Folders, who == null ? "Common Startup" : "Startup"), out expand);
            const string usual = "\\Microsoft\\Windows\\Start Menu\\Programs\\Startup";
            return (who == null ? ClientAccount.OfComputer(raw ?? "%ProgramData%" + usual) : who.Expand(raw ?? "%USERPROFILE%\\AppData\\Roaming" + usual)).TrimEnd('\\');
        }

        /// <summary>As Task Manager writes it: an odd first byte is „off”. null = no value, which is „on”.</summary>
        public static bool IsOff(string raw)
        {
            int type;
            byte[] now = raw == null ? new byte[0] : RawKey.Split(raw, out type);
            return now.Length > 0 && (now[0] & 1) != 0;
        }

        /// <summary>The switch of the entry as it is now (Before), and as it is when off (After). Refuses for one that is off already.</summary>
        public static ChangePart SwitchOf(StartupEntry e, Action<Action<ClientAccount>> asClient)
        {
            ChangePart p = new ChangePart();
            p.Kind = ChangePart.Value;
            if (e.Machine) Ordinary(e, p, null);
            else asClient(delegate(ClientAccount who) { if (e.Place == null) OfStore(e, p, who); else Ordinary(e, p, who.Sid); });
            return p;
        }

        static void Ordinary(StartupEntry e, ChangePart p, string account)
        {
            p.Place = e.Place.Root;
            p.Key = StartupPlaceOf.Switches + e.Place.Approved;
            p.Name = e.Key;
            p.Before = RawKey.Get(p.Place, account, p.Key, p.Name);
            // As Task Manager writes it: 3 and the time it was switched off.
            byte[] off = new byte[12];
            off[0] = 3;
            BitConverter.GetBytes(DateTime.UtcNow.ToFileTimeUtc()).CopyTo(off, 4);
            p.After = RawKey.Join(RawKey.Binary, off);
            if (IsOff(p.Before)) throw new Refusal(Codes.Refused, "Ten program jest już wyłączony z autostartu. Włączysz go w Menedżerze zadań, w części „Aplikacje startowe”.");
        }

        /// <summary>Windows does not run an empty value.</summary>
        static bool Runs(string command) { return command != null && command.Trim().Length > 0; }

        /// <summary>For what is read as Windows itself; with the rights of the account (null) every place it knows may be looked at.</summary>
        static RealPlace Sure(StartupEntry e) { return e.Machine ? new RealPlace(true) : null; }

        static string There(string text, RealPlace places) { return ProgramFile.Of("\"" + text + "\"", places); }

        /// <summary>What a command starts and whether that is protected, with the disks and the rights of whoever runs this.</summary>
        static Guarded Judge(string command, RealPlace places, out string program, out string arguments)
        {
            CommandLine.Split(command, delegate(string text) { return There(text, places); }, out program, out arguments);
            return ProgramFile.Guard(program, CommandLine.Named(command), command, places);
        }

        static void Take(StartupEntry e, string command)
        {
            string program;
            e.Guard = Judge(command, Sure(e), out program, out e.Arguments);
            e.Name = ProgramFile.Title(program) ?? e.Key;
            e.Program = program ?? CommandLine.Named(command);
            e.Start = program;
            if (program == null) e.NoDelay = NoFile;
        }

        /// <summary>
        /// What lies in the computer's part is read as Windows itself, with the variables of the computer: the client could turn
        /// its own letter C: or its own variable into something else and so hide a protected program from this check. But at the
        /// logon Windows reads the same command with the variables of the account, so that is judged too.
        /// </summary>
        static void Run(StartupEntry e, Action<Action<ClientAccount>> asClient)
        {
            string raw = null, common = null;
            if (e.Machine)
            {
                raw = Command(e, null);
                common = ClientAccount.OfComputer(raw);
                Take(e, common);
            }
            asClient(delegate(ClientAccount who)
            {
                if (!e.Machine) raw = Command(e, who);
                string own = who.Expand(raw), program, arguments;
                if (!e.Machine) Take(e, own);
                else if (own != common)
                {
                    e.Guard = Guarded.Stricter(e.Guard, Judge(own, null, out program, out arguments));
                    e.NoDelay = OfAccount;
                }
            });
            e.Written = raw;
        }

        static bool OnDisk(string path) { return path.Length > 2 && path[1] == ':' && path[2] == '\\'; }

        static bool Starts(string file)
        {
            foreach (string end in new[] { ".exe", ".com", ".bat", ".cmd" }) if (file.EndsWith(end, StringComparison.OrdinalIgnoreCase)) return true;
            return false;
        }

        static bool PlainName(string name)
        {
            foreach (char c in name) if (c < ' ' || "\\/:*?\"<>|".IndexOf(c) >= 0) return false;
            return name.Trim(' ', '.').Length > 0;
        }

        static void Shortcut(StartupEntry e, Action<Action<ClientAccount>> asClient)
        {
            if (!PlainName(e.Key) || string.Equals(e.Key, "desktop.ini", StringComparison.OrdinalIgnoreCase)) throw Bad();
            ShellLink link = null;
            if (e.Machine) link = Follow(e, FolderOf(null), ClientAccount.OfComputer);
            asClient(delegate(ClientAccount who)
            {
                if (!e.Machine) Follow(e, FolderOf(who), who.Expand);
                else if (link != null && Differs(link, who))
                {
                    string own = who.Expand(link.Target);
                    if (own != null) e.Guard = Guarded.Stricter(e.Guard, JudgeFile(own, null, link.Arguments));
                    e.NoDelay = OfAccount;
                }
            });
        }

        static bool Differs(ShellLink link, ClientAccount who)
        {
            foreach (string s in new[] { link.Target, link.Arguments, link.Folder }) if (who.Expand(s) != ClientAccount.OfComputer(s)) return true;
            return false;
        }

        static Guarded JudgeFile(string target, RealPlace places, string arguments)
        {
            return ProgramFile.Guard(There(target, places), target, arguments.Length == 0 ? target : target + " " + arguments, places);
        }

        /// <summary>The file in the Startup folder and what it leads to; the answer: the shortcut, null = another file.</summary>
        static ShellLink Follow(StartupEntry e, string folder, Func<string, string> expand)
        {
            string file = folder + "\\" + e.Key, target = file, why = null;
            byte[] content = Content(file);
            RealPlace places = Sure(e);
            ShellLink link = null;
            if (e.Key.EndsWith(".lnk", StringComparison.OrdinalIgnoreCase))
            {
                link = ShellLink.Read(content);
                e.Written = TextOf(link);
                if (link != null && link.Target != null) target = expand(link.Target);
                else why = "Ten skrót nie prowadzi do pliku programu, więc nie da się go opóźnić. Możesz go wyłączyć.";
                if (link != null)
                {
                    e.Arguments = link.Arguments;
                    string start = expand(link.Folder);
                    // A task with a folder that is not there does not start at all; a network is not asked.
                    if (start != null && OnDisk(start) && (places == null || places.Of(start) != null) && Directory.Exists(start)) e.Folder = start;
                    if (link.Installer) why = "Ten skrót otwiera program przez Instalatora Windows, więc nie da się go opóźnić. Możesz go wyłączyć.";
                    if (link.Elevated) why = "Ten skrót uruchamia program jako administrator, a opóźniony start tego nie potrafi. Możesz go wyłączyć.";
                }
            }
            string program = There(target, places);
            e.Guard = JudgeFile(target, places, e.Arguments);
            e.Name = ProgramFile.Title(program) ?? Path.GetFileNameWithoutExtension(e.Key);
            e.Program = program ?? target;
            if (why == null && program == null) why = NoFile;
            // Other files Windows opens with the program chosen for them; how the scheduler does it is not known.
            if (why == null && !Starts(program)) why = "Ten plik otwiera inny program, więc nie da się go opóźnić. Możesz go wyłączyć.";
            e.Start = why == null ? program : null;
            e.NoDelay = why;
            return link;
        }

        /// <summary>The beginning of a file in the Startup folder, opened without following any link on the way to it.</summary>
        static byte[] Content(string path)
        {
            if (path.Length < 4 || !OnDisk(path)) throw new Refusal(Codes.Refused, "Folder Autostart leży poza dyskami tego komputera („" + path + "”). Program go nie rusza.");
            string device = Volumes.Device(path.Substring(0, 1).ToUpperInvariant());
            if (!Volumes.RealDisk(device)) throw new Refusal(Codes.Refused, "Folder Autostart leży poza dyskami tego komputera („" + path + "”). Program go nie rusza.");
            SafeFileHandle root, h;
            int status = NtFile.Open(null, device + "\\", Native.FILE_READ_ATTRIBUTES | Native.FILE_TRAVERSE, NtFile.FILE_OPEN, NtFile.FILE_DIRECTORY_FILE, Native.SHARE_ALL, null, out root);
            if (status < 0) throw NtFile.Error(status, path);
            using (root)
            {
                status = NtFile.Open(root, path.Substring(3), Native.FILE_READ_DATA | Native.FILE_READ_ATTRIBUTES, NtFile.FILE_OPEN, NtFile.FILE_NON_DIRECTORY_FILE | NtFile.FILE_OPEN_NO_RECALL | NtFile.FILE_COMPLETE_IF_OPLOCKED, Native.SHARE_ALL, null, out h);
                if (status == NtFile.STATUS_REPARSE_POINT_ENCOUNTERED) throw new Refusal(Codes.Refused, "„" + path + "” prowadzi przez dowiązanie do innego miejsca, więc program go nie rusza.");
                if (status == NtFile.STATUS_OBJECT_NAME_NOT_FOUND || status == NtFile.STATUS_OBJECT_PATH_NOT_FOUND) throw None();
                if (status == NtFile.STATUS_SHARING_VIOLATION) throw new Refusal(Codes.Busy, "Plik „" + path + "” jest teraz zajęty przez inny program. Spróbuj za chwilę.");
                if (status < 0) throw new Refusal(Codes.Failed, NtFile.Error(status, path).Message);
                using (h)
                using (FileStream f = new FileStream(h, FileAccess.Read, 4096, false))
                {
                    byte[] b = new byte[(int)Math.Min(f.Length, MaxShortcut)];
                    int have = 0, n;
                    while (have < b.Length && (n = f.Read(b, have, b.Length - have)) > 0) have += n;
                    return b;
                }
            }
        }

        static bool FamilyName(string s)
        {
            if (s.Length == 0) return false;
            foreach (char c in s) if (!((c >= 'a' && c <= 'z') || (c >= 'A' && c <= 'Z') || (c >= '0' && c <= '9') || c == '.' || c == '-' || c == '_')) return false;
            return true;
        }

        static void Store(StartupEntry e, ClientAccount who)
        {
            string name = e.Key;
            int cut = name.IndexOf('\\');
            if (cut < 0 || name.IndexOf('\\', cut + 1) >= 0 || cut == name.Length - 1) throw Bad();
            e.Family = name.Substring(0, cut);
            if (!FamilyName(e.Family)) throw Bad();
            e.Guard = Guarded.Find(null, null, e.Family + "!" + name.Substring(cut + 1), Maker.Nobody);
            e.NoDelay = "Aplikacji ze Sklepu nie da się opóźnić: Windows uruchamia ją sam. Możesz ją wyłączyć.";
            bool there = false;
            SafeRegistryHandle packages = RawKey.Open(RawKey.Classes, who.Sid, Model + "Repository\\Packages", RawKey.Read, false);
            if (packages == null) throw None();
            using (RegistryKey all = RegistryKey.FromHandle(packages, RegistryView.Registry64))
            {
                foreach (string full in RegistryNames.Keys(all))
                {
                    // Name_Version_Architecture_Resource_Publisher → Name_Publisher
                    string[] part = full.Split('_');
                    if (part.Length != 5 || !string.Equals(part[0] + "_" + part[4], e.Family, StringComparison.OrdinalIgnoreCase)) continue;
                    there = true;
                    bool expand;
                    string shown = RawKey.AsText(RawKey.Get(RawKey.Classes, who.Sid, Model + "Repository\\Packages\\" + full, "DisplayName"), out expand);
                    // `@{…ms-resource…}` and `ms-resource:…` would load the package's own files; the name of the package does as well.
                    bool told = shown != null && shown.Trim().Length > 0 && shown[0] != '@' && !shown.StartsWith("ms-resource:", StringComparison.OrdinalIgnoreCase);
                    // As in the list (StartupList.cs): an older version and a part with the pictures have no name.
                    if (told || e.Name == null) e.Name = told ? shown.Trim() : part[0];
                }
            }
            if (!there) throw None();
        }

        static void OfStore(StartupEntry e, ChangePart p, ClientAccount who)
        {
            p.Place = RawKey.Classes;
            p.Key = Model + "SystemAppData\\" + e.Key;
            p.Name = "State";
            p.Before = RawKey.Get(p.Place, who.Sid, p.Key, p.Name);
            p.After = RawKey.OfNumber(1);
            // StartupTaskState: 0 off, 1 off by the user, 2 on, 3 off by policy, 4 on by policy.
            int? state = RawKey.AsNumber(p.Before);
            if (state == null) throw None();
            if (state == 3 || state == 4) throw new Refusal(Codes.Refused, "O starcie tej aplikacji decydują zasady tego komputera (administrator albo organizacja).");
            if (state != 2) throw new Refusal(Codes.Refused, "Ta aplikacja jest już wyłączona z autostartu. Włączysz ją w Menedżerze zadań, w części „Aplikacje startowe”.");
        }
    }
}
