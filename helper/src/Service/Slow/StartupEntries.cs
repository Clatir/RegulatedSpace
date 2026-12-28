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
        /// <summary>For recognising a protected program: the file, or its name when the file is not there.</summary>
        public string Program;
        public string Command, Publisher;
        /// <summary>What the delayed start opens; null = it cannot be delayed, `NoDelay` says why.</summary>
        public string Start, NoDelay;
        public string Arguments = "", Folder;
        public bool Machine;
        /// <summary>The app of the Store; null = an ordinary program.</summary>
        public string Family;
        /// <summary>The switch as it is now (Before), and as it is when off (After).</summary>
        public ChangePart Switch;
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

        static Refusal None() { return new Refusal(Codes.Missing, "Nie ma już takiego wpisu w autostarcie."); }
        static Refusal Bad() { return new Refusal(Codes.Argument, "Nieprawidłowy identyfikator wpisu autostartu."); }

        /// <summary>`asClient` runs its work with the client's rights; everything of the user's is read only inside it.</summary>
        public static StartupEntry Find(string id, Action<Action<ClientAccount>> asClient)
        {
            int cut = id == null ? -1 : id.IndexOf(':');
            if (cut < 0 || cut == id.Length - 1 || id.Length > 17000) throw Bad();
            string source = id.Substring(0, cut), name = id.Substring(cut + 1);
            // The register keeps names with any characters, but its calls end a name at the first zero.
            if (name.IndexOf('\0') >= 0) throw Bad();
            StartupEntry e = new StartupEntry();
            if (source == "store") asClient(delegate(ClientAccount who) { Store(e, name, who); });
            else
            {
                StartupPlaceOf place = null;
                foreach (StartupPlaceOf p in StartupPlaceOf.All) if (p.Source == source) place = p;
                if (place == null) throw Bad();
                e.Machine = place.Root == RawKey.Machine;
                if (place.Key != null) Run(e, place, name, asClient);
                else Shortcut(e, place, name, asClient);
            }
            return e;
        }

        static void SwitchOf(StartupEntry e, StartupPlaceOf place, string name, string account)
        {
            ChangePart p = new ChangePart();
            p.Kind = ChangePart.Value;
            p.Place = place.Root;
            p.Key = StartupPlaceOf.Switches + place.Approved;
            p.Name = name;
            p.Before = RawKey.Get(p.Place, account, p.Key, name);
            // As Task Manager writes it: 3 and the time it was switched off.
            byte[] off = new byte[12];
            off[0] = 3;
            BitConverter.GetBytes(DateTime.UtcNow.ToFileTimeUtc()).CopyTo(off, 4);
            p.After = RawKey.Join(RawKey.Binary, off);
            e.Switch = p;
            int type;
            byte[] now = p.Before == null ? new byte[0] : RawKey.Split(p.Before, out type);
            if (now.Length > 0 && (now[0] & 1) != 0) throw new Refusal(Codes.Refused, "Ten program jest już wyłączony z autostartu. Włączysz go w Menedżerze zadań, w części „Aplikacje startowe”.");
        }

        /// <summary>Windows does not run an empty value.</summary>
        static bool Runs(string command) { return command != null && command.Trim().Length > 0; }

        static string There(string text) { return ProgramFile.Of("\"" + text + "\""); }

        static void Describe(StartupEntry e, string program, string otherwise)
        {
            e.Publisher = ProgramFile.Publisher(program);
            e.Name = ProgramFile.Title(program) ?? otherwise;
        }

        static void Run(StartupEntry e, StartupPlaceOf place, string name, Action<Action<ClientAccount>> asClient)
        {
            string raw = null, program = null;
            bool expand = false;
            Action<string> find = delegate(string full)
            {
                if (CommandLine.Split(full, There, out program, out e.Arguments)) Describe(e, program, name);
                else e.Name = name;
            };
            // What lies in the computer's part is read and looked for as Windows itself: the client could turn its own
            // letter C: into another folder and so hide a protected program from this check.
            if (e.Machine)
            {
                raw = RawKey.AsText(RawKey.Get(place.Root, null, place.Key, name), out expand);
                if (!Runs(raw)) throw None();
                SwitchOf(e, place, name, null);
            }
            asClient(delegate(ClientAccount who)
            {
                if (!e.Machine) raw = RawKey.AsText(RawKey.Get(place.Root, who.Sid, place.Key, name), out expand);
                if (!Runs(raw)) throw None();
                e.Command = expand ? who.Expand(raw) : raw;
                if (e.Machine) return;
                SwitchOf(e, place, name, who.Sid);
                find(who.Expand(raw));
            });
            if (e.Machine) find(e.Command);
            e.Program = program ?? CommandLine.Named(e.Command);
            e.Start = program;
            if (program == null) e.NoDelay = NoFile;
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

        static void Shortcut(StartupEntry e, StartupPlaceOf place, string name, Action<Action<ClientAccount>> asClient)
        {
            if (!PlainName(name) || string.Equals(name, "desktop.ini", StringComparison.OrdinalIgnoreCase)) throw Bad();
            string program = null, target = null, folder = null, why = null;
            Action find = delegate()
            {
                program = There(target);
                e.Command = e.Arguments.Length == 0 ? target : target + " " + e.Arguments;
                Describe(e, program, Path.GetFileNameWithoutExtension(name));
            };
            if (e.Machine)
            {
                bool expand;
                folder = Environment.ExpandEnvironmentVariables(RawKey.AsText(RawKey.Get(RawKey.Machine, null, StartupPlaceOf.Folders, "Common Startup"), out expand) ?? "%ProgramData%\\Microsoft\\Windows\\Start Menu\\Programs\\Startup");
                SwitchOf(e, place, name, null);
            }
            asClient(delegate(ClientAccount who)
            {
                bool expand;
                if (!e.Machine) folder = who.Expand(RawKey.AsText(RawKey.Get(RawKey.User, who.Sid, StartupPlaceOf.Folders, "Startup"), out expand) ?? "%USERPROFILE%\\AppData\\Roaming\\Microsoft\\Windows\\Start Menu\\Programs\\Startup");
                string file = folder.TrimEnd('\\') + "\\" + name;
                byte[] content = Content(file);
                target = file;
                if (name.EndsWith(".lnk", StringComparison.OrdinalIgnoreCase))
                {
                    ShellLink link = ShellLink.Read(content);
                    if (link != null && link.Target != null) target = who.Expand(link.Target);
                    else why = "Ten skrót nie prowadzi do pliku programu, więc nie da się go opóźnić. Możesz go wyłączyć.";
                    if (link != null)
                    {
                        e.Arguments = link.Arguments;
                        string start = who.Expand(link.Folder);
                        // A task with a folder that is not there does not start at all; a network is not asked.
                        if (start != null && OnDisk(start) && Directory.Exists(start)) e.Folder = start;
                        if (link.Elevated) why = "Ten skrót uruchamia program jako administrator, a opóźniony start tego nie potrafi. Możesz go wyłączyć.";
                    }
                }
                if (e.Machine) return;
                SwitchOf(e, place, name, who.Sid);
                find();
            });
            if (e.Machine) find();
            e.Program = program ?? target;
            if (why == null && program == null) why = NoFile;
            // Other files Windows opens with the program chosen for them; how the scheduler does it is not known.
            if (why == null && !Starts(program)) why = "Ten plik otwiera inny program, więc nie da się go opóźnić. Możesz go wyłączyć.";
            e.Start = why == null ? program : null;
            e.NoDelay = why;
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
                status = NtFile.Open(root, path.Substring(3), Native.FILE_READ_DATA | Native.FILE_READ_ATTRIBUTES, NtFile.FILE_OPEN, NtFile.FILE_NON_DIRECTORY_FILE | NtFile.FILE_OPEN_NO_RECALL, Native.SHARE_ALL, null, out h);
                if (status == NtFile.STATUS_REPARSE_POINT_ENCOUNTERED) throw new Refusal(Codes.Refused, "„" + path + "” prowadzi przez dowiązanie do innego miejsca, więc program go nie rusza.");
                if (status == NtFile.STATUS_OBJECT_NAME_NOT_FOUND || status == NtFile.STATUS_OBJECT_PATH_NOT_FOUND) throw None();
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

        static void Store(StartupEntry e, string name, ClientAccount who)
        {
            int cut = name.IndexOf('\\');
            if (cut < 0 || name.IndexOf('\\', cut + 1) >= 0 || cut == name.Length - 1) throw Bad();
            e.Family = name.Substring(0, cut);
            if (!FamilyName(e.Family)) throw Bad();
            e.Command = e.Family + "!" + name.Substring(cut + 1);
            e.NoDelay = "Aplikacji ze Sklepu nie da się opóźnić: Windows uruchamia ją sam. Możesz ją wyłączyć.";
            bool there = false;
            SafeRegistryHandle packages = RawKey.Open(RawKey.Classes, who.Sid, Model + "Repository\\Packages", RawKey.Read, false);
            if (packages == null) throw None();
            using (RegistryKey all = RegistryKey.FromHandle(packages, RegistryView.Registry64))
            {
                foreach (string full in all.GetSubKeyNames())
                {
                    // Name_Version_Architecture_Resource_Publisher → Name_Publisher
                    string[] part = full.Split('_');
                    if (part.Length != 5 || !string.Equals(part[0] + "_" + part[4], e.Family, StringComparison.OrdinalIgnoreCase)) continue;
                    there = true;
                    bool expand;
                    string shown = RawKey.AsText(RawKey.Get(RawKey.Classes, who.Sid, Model + "Repository\\Packages\\" + full, "DisplayName"), out expand);
                    // `@{…ms-resource…}` would load the package's own files; the name of the package does as well.
                    e.Name = shown == null || shown.Trim().Length == 0 || shown[0] == '@' ? part[0] : shown.Trim();
                }
            }
            if (!there) throw None();
            ChangePart p = new ChangePart();
            p.Kind = ChangePart.Value;
            p.Place = RawKey.Classes;
            p.Key = Model + "SystemAppData\\" + name;
            p.Name = "State";
            p.Before = RawKey.Get(p.Place, who.Sid, p.Key, p.Name);
            p.After = RawKey.OfNumber(1);
            e.Switch = p;
            // StartupTaskState: 0 off, 1 off by the user, 2 on, 3 off by policy, 4 on by policy.
            int? state = RawKey.AsNumber(p.Before);
            if (state == null) throw None();
            if (state == 3 || state == 4) throw new Refusal(Codes.Refused, "O starcie tej aplikacji decydują zasady tego komputera (administrator albo organizacja).");
            if (state != 2) throw new Refusal(Codes.Refused, "Ta aplikacja jest już wyłączona z autostartu. Włączysz ją w Menedżerze zadań, w części „Aplikacje startowe”.");
        }
    }
}
