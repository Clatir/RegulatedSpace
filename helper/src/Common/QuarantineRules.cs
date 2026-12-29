// What must never go to the quarantine (docs/kontrakty.md 6, the guard of paths 1–6). Decided from the full name read back
// from the open file and from facts about this computer. Without any call of Windows: tests/unit/quarantine-rules.test.ts.
using System;
using System.Collections.Generic;

namespace RegulatedSpace
{
    /// <summary>A place on the disk and what it belongs to, in words for the window.</summary>
    public sealed class QuarantinePlace
    {
        public readonly string Path, Name;

        public QuarantinePlace(string path, string name)
        {
            Path = path;
            Name = name;
        }
    }

    /// <summary>What the service knows about the computer when it decides. Every path is full, without a backslash at the end.</summary>
    public sealed class QuarantineFacts
    {
        public string Windows, ProgramData, Users;
        /// <summary>The folder of the account the helper works for; null = not known, and then every folder in `Users` is somebody else's.</summary>
        public string Profile;
        public readonly List<string> ProgramFiles = new List<string>();
        public readonly List<string> OtherProfiles = new List<string>();
        /// <summary>The folders of RegulatedSpace itself.</summary>
        public readonly List<string> Own = new List<string>();
        /// <summary>The folders a cloud keeps in step.</summary>
        public readonly List<string> Synced = new List<string>();
        /// <summary>The folders of installed programs.</summary>
        public readonly List<QuarantinePlace> Programs = new List<QuarantinePlace>();
        /// <summary>The files of services and drivers, and of the programs that run now.</summary>
        public readonly List<QuarantinePlace> Services = new List<QuarantinePlace>();
        /// <summary>
        /// The programs of scheduled tasks. One that runs with every right would run whatever takes a name that is free. Their
        /// scripts and the folders they start in often lie among other files, so with those only themselves are kept.
        /// </summary>
        public readonly List<QuarantinePlace> Tasks = new List<QuarantinePlace>(), Scripts = new List<QuarantinePlace>(), Starts = new List<QuarantinePlace>();
        public readonly List<QuarantinePlace> Running = new List<QuarantinePlace>();
    }

    public static class QuarantineRules
    {
        public const string FolderName = "$RegulatedSpace.Quarantine";
        /// <summary>
        /// The one the agent keeps on a share. That can be a whole disk of this very computer, where the service would take a
        /// folder with the name of its own for one that somebody else has planted.
        /// </summary>
        public const string NetFolderName = FolderName + ".siec";
        public const string OursWhy = "To kwarantanna programu RegulatedSpace.";

        /// <summary>Any quarantine of this program, also one set aside.</summary>
        public static bool Ours(string name) { return name.StartsWith(FolderName, StringComparison.OrdinalIgnoreCase); }

        /// <summary>Names in the root of any disk, with everything below them. Whatever starts with „$” belongs to the system too.</summary>
        static readonly string[] System_ =
        {
            "Windows", "Windows.old", "Boot", "EFI", "Recovery", "System Volume Information", "Config.Msi", "Documents and Settings", "MSOCache", "PerfLogs", "OneDriveTemp",
            "WindowsApps", "WpSystem", "WUDownloadCache", "bootmgr", "bootmgr.efi", "BOOTNXT", "BOOTSECT.BAK", "bootTel.dat", "pagefile.sys", "hiberfil.sys", "swapfile.sys", "DumpStack.log", "DumpStack.log.tmp"
        };

        /// <summary>Folders in the root of any disk that only what is inside may leave.</summary>
        static readonly string[] WholeInRoot = { "Program Files", "Program Files (x86)", "ProgramData", "Users", "inetpub" };

        /// <summary>The same in every folder for programs: shared by many of them or by Windows.</summary>
        static readonly string[] WholeInPrograms =
        {
            "Common Files", "Windows NT", "dotnet", "WindowsPowerShell", "Internet Explorer", "Windows Security", "Windows Photo Viewer", "Reference Assemblies", "Uninstall Information"
        };

        static readonly string[] WholeInProgramData = { "ssh", "Packages" };

        /// <summary>And in the folder all accounts share.</summary>
        static readonly string[] WholeInPublic = { "Desktop", "Documents", "Downloads", "Music", "Pictures", "Videos", "Libraries", "AccountPictures" };

        /// <summary>The same in the folder of the account: Windows and programs expect them to be there.</summary>
        static readonly string[] WholeInProfile =
        {
            "AppData", "AppData\\Local", "AppData\\LocalLow", "AppData\\Roaming", "AppData\\Local\\Microsoft", "AppData\\Local\\Microsoft\\Windows", "AppData\\Local\\Packages", "AppData\\Local\\Programs", "AppData\\Local\\Temp",
            "AppData\\Roaming\\Microsoft", "AppData\\Roaming\\Microsoft\\Windows", "Desktop", "Documents", "Downloads", "Pictures", "Music", "Videos", "Favorites", "Contacts", "Links", "Saved Games", "Searches", "3D Objects"
        };

        /// <summary>In the folder of the account: without them Windows and browsers cannot read the passwords they keep.</summary>
        static readonly string[] Secrets =
        {
            "AppData\\Roaming\\Microsoft\\Protect", "AppData\\Roaming\\Microsoft\\Crypto", "AppData\\Roaming\\Microsoft\\Credentials", "AppData\\Roaming\\Microsoft\\Vault", "AppData\\Roaming\\Microsoft\\SystemCertificates",
            "AppData\\Local\\Microsoft\\Credentials", "AppData\\Local\\Microsoft\\Vault"
        };

        /// <summary>Names clouds give to the folder they keep in step; „OneDrive - Company” by its beginning.</summary>
        static readonly string[] CloudNames = { "OneDrive", "Dropbox", "Google Drive", "iCloudDrive", "iCloud Drive", "Nextcloud", "ownCloud", "MEGA", "MEGAsync", "Proton Drive", "pCloud Drive", "Creative Cloud Files", "SynologyDrive", "Box" };

        /// <summary>The folder Google Drive makes, at a place the user chose. Nobody else uses these names.</summary>
        static readonly string[] GoogleNames = { "My Drive", "Mój dysk" };

        /// <summary>Folders inside an installed program whose content it makes again.</summary>
        static readonly string[] MadeAgain = { "cache", "caches", "shadercache", "logs", "log", "temp", "tmp", "crashdumps" };

        /// <summary>A file or folder of this name inside another one makes that one a repository.</summary>
        public static readonly string[] Repository = { ".git", ".hg", ".svn" };
        /// <summary>All of these together make the folder they lie in one.</summary>
        public static readonly string[] BareMarks = { "HEAD", "objects", "refs" };
        /// <summary>And these make it a folder some program keeps in step with other computers.</summary>
        public static readonly string[] SyncMarks = { ".dropbox", ".dropbox.cache", ".stfolder", ".owncloudsync.log", ".nextcloudsync.log", ".tmp.driveupload", ".tmp.drivedownload", ".sync" };

        public const string RepositoryWhy = "To repozytorium albo folder w repozytorium kodu. Program nigdy ich nie rusza.";
        public const string SyncedWhy = "To folder synchronizowany z chmurą albo innym komputerem. Usunięcie stąd usunęłoby pliki także tam.";
        /// <summary>The place follows.</summary>
        public const string KeepWhy = "To miejsce jest oznaczone „nie ruszać” albo należy do kodu: ";
        public const string CloudWhy = "To plik z chmury. Przeniesienie usunęłoby go z chmury albo pobrało na dysk.";

        static bool Same(string a, string b) { return string.Equals(a, b, StringComparison.OrdinalIgnoreCase); }

        static bool Listed(string name, string[] list)
        {
            foreach (string s in list) if (Same(name, s)) return true;
            return false;
        }

        /// <summary>`path` is `top` or lies below it.</summary>
        public static bool Within(string path, string top)
        {
            return Same(path, top) || path.StartsWith(top.TrimEnd('\\') + "\\", StringComparison.OrdinalIgnoreCase);
        }

        /// <summary>One takes the other with it: the same place, below it or above it.</summary>
        static bool Touches(string path, string place)
        {
            return Within(path, place) || Within(place, path);
        }

        static string Folder(string file)
        {
            int cut = file.LastIndexOf('\\');
            return cut < 3 ? file.Substring(0, Math.Min(3, file.Length)) : file.Substring(0, cut);
        }

        static IEnumerable<string> Whole(string drive, QuarantineFacts f)
        {
            foreach (string s in WholeInRoot) yield return drive + "\\" + s;
            foreach (string s in f.ProgramFiles)
            {
                yield return s;
                foreach (string w in WholeInPrograms) yield return s + "\\" + w;
            }
            yield return f.ProgramData;
            foreach (string s in WholeInProgramData) yield return f.ProgramData + "\\" + s;
            yield return f.Users;
            yield return f.Users + "\\Public";
            foreach (string s in WholeInPublic) yield return f.Users + "\\Public\\" + s;
            if (f.Profile == null) yield break;
            yield return f.Profile;
            foreach (string s in WholeInProfile) yield return f.Profile + "\\" + s;
        }

        /// <summary>
        /// A place too wide to belong to one program: a careless installer writes „C:\” or the desktop as its folder, and that
        /// must not turn everything there into a part of it.
        /// </summary>
        static bool Wide(string place, QuarantineFacts f)
        {
            if (place.Length <= 3) return true;
            foreach (string w in Whole(place.Substring(0, 2), f)) if (Within(w, place)) return true;
            return false;
        }

        /// <summary>
        /// The places where this program never puts and never takes anything, so also not back from the quarantine; null =
        /// nothing against it, otherwise a sentence for the window.
        /// </summary>
        public static string SystemReason(string path, QuarantineFacts f)
        {
            if (path == null || path.Length <= 3) return "To cały dysk. Program nigdy nie rusza korzenia dysku.";
            string[] parts = path.Substring(3).Split('\\');
            // The places of the cleaning catalog, the only ones that belong to Windows and may go.
            bool cleaned = WindowsPlaces.Allowed(path, f.Windows, f.ProgramData);
            if (!cleaned && (parts[0].StartsWith("$", StringComparison.Ordinal) || Listed(parts[0], System_))) return "To plik systemu albo rozruchu Windowsa („" + parts[0] + "”). Program nigdy go nie rusza.";
            if (!cleaned && Touches(path, f.Windows)) return "To folder Windowsa. Program nigdy go nie rusza.";
            foreach (string p in parts) if (Ours(p)) return OursWhy;
            foreach (string o in f.Own) if (Touches(path, o)) return "W tym miejscu leżą pliki programu RegulatedSpace.";
            foreach (string w in Whole(path.Substring(0, 2), f)) if (Within(w, path)) return "Folder „" + path + "” jest potrzebny Windowsowi i programom w całości. Wybierz coś w środku.";
            if (!cleaned && Within(path, f.ProgramData + "\\Microsoft") || Within(path, f.ProgramData + "\\Package Cache")) return "To dane Windowsa i instalatorów w ProgramData. Program nigdy ich nie rusza.";
            foreach (string p in f.ProgramFiles) if (Within(path, p + "\\WindowsApps") || Within(path, p + "\\ModifiableWindowsApps")) return "To aplikacje ze Sklepu Windows. Odinstaluj je w ustawieniach Windowsa.";
            if (OtherAccount(path, f)) return "To folder innego konta Windowsa.";
            if (f.Profile != null)
            {
                foreach (string s in Secrets) if (Touches(path, f.Profile + "\\" + s)) return "To klucze i hasła Twojego konta Windowsa. Bez nich Windows i programy nie odczytają zapisanych haseł.";
                if (Within(path, f.Profile + "\\AppData\\Local\\Microsoft\\WindowsApps")) return "To aplikacje ze Sklepu Windows. Odinstaluj je w ustawieniach Windowsa.";
                if (Same(Folder(path), f.Profile + "\\AppData\\Local\\Packages")) return "To dane zainstalowanej aplikacji ze Sklepu. Znikną razem z nią, gdy ją odinstalujesz.";
                if (Same(Folder(path), f.Profile) && parts[parts.Length - 1].StartsWith("ntuser.", StringComparison.OrdinalIgnoreCase)) return "To ustawienia Twojego konta Windowsa. Bez nich się nie zalogujesz.";
            }
            return null;
        }

        /// <summary>It is or was in the folder of somebody else, or holds one.</summary>
        public static bool OtherAccount(string path, QuarantineFacts f)
        {
            foreach (string o in f.OtherProfiles) if (Touches(path, o)) return true;
            return Within(path, f.Users) && !Same(path, f.Users) && (f.Profile == null || !Within(path, f.Profile)) && !Within(path, f.Users + "\\Public");
        }

        /// <summary>
        /// The places nothing is taken from, whoever uses it. A thing that comes back does not ask here: the folder of a cloud
        /// may have grown around its place meanwhile, and that is no reason to keep it.
        /// </summary>
        public static string PlaceReason(string path, QuarantineFacts f)
        {
            string why = SystemReason(path, f);
            if (why != null) return why;
            string[] parts = path.Substring(3).Split('\\');
            Guarded guarded = Guarded.Find(null, path + "\\", null, Maker.Nobody);
            if (guarded != null) return "To folder programu z listy chronionej. " + guarded.Warning;
            foreach (string s in f.Synced) if (Touches(path, s)) return SyncedWhy;
            foreach (string p in parts) if (Listed(p, GoogleNames)) return SyncedWhy;
            // Where these programs put their folder when nobody told them otherwise.
            string home = parts[0];
            if (f.Profile != null)
                foreach (string top in new[] { f.Profile, f.Profile + "\\Documents" })
                    if (Within(path, top) && !Same(path, top)) home = path.Substring(top.Length + 1).Split('\\')[0];
            return Listed(home, CloudNames) || home.StartsWith("OneDrive - ", StringComparison.OrdinalIgnoreCase) ? SyncedWhy : null;
        }

        /// <summary>All the rules for taking this away. `keep` = the places the user marked, and repositories the window knows of.</summary>
        public static string Reason(string path, bool directory, QuarantineFacts f, IList<string> keep)
        {
            string why = PlaceReason(path, f);
            if (why != null) return why;
            foreach (string k in keep) if (Touches(path, k)) return KeepWhy + k;
            foreach (QuarantinePlace p in f.Programs)
            {
                if (Within(p.Path, path)) return "W tym miejscu jest zainstalowany program „" + p.Name + "”. Odinstaluj go zamiast usuwać jego folder.";
                if (Within(path, p.Path) && !Wide(p.Path, f) && !Remade(path, p.Path)) return "To część zainstalowanego programu „" + p.Name + "”. Bez niej przestałby działać.";
            }
            why = Started(path, f, f.Services, "Stąd działa usługa albo sterownik", "To część programu z usługą albo sterownikiem");
            if (why != null) return why;
            why = Task(path, directory, f);
            if (why != null) return why + " Wyłącz to zadanie na ekranie „Zadania”, jeśli go nie potrzebujesz.";
            foreach (QuarantinePlace r in f.Running) if (Within(r.Path, path)) return "Stąd działa teraz program „" + r.Name + "”. Zamknij go i spróbuj jeszcze raz.";
            return null;
        }

        static string Task(string path, bool directory, QuarantineFacts f)
        {
            const string from = "Stąd działa zaplanowane zadanie";
            string why = Started(path, f, f.Tasks, from, "To część programu z zaplanowanym zadaniem");
            if (why != null) return why;
            foreach (QuarantinePlace s in f.Scripts) if (Within(s.Path, path)) return from + " „" + s.Name + "”.";
            // A script is often named only by its name, from this folder: any file right in it may be the one.
            foreach (QuarantinePlace s in f.Starts)
                if (!Wide(s.Path, f) && (Within(s.Path, path) || (!directory && Same(Folder(path), s.Path)))) return "W tym folderze zaczyna zaplanowane zadanie „" + s.Name + "”.";
            return null;
        }

        /// <summary>The files Windows starts by itself, and what lies with them.</summary>
        static string Started(string path, QuarantineFacts f, List<QuarantinePlace> files, string from, string part)
        {
            foreach (QuarantinePlace s in files)
            {
                if (Within(s.Path, path)) return from + " „" + s.Name + "”.";
                string folder = Folder(s.Path);
                if (Within(path, folder) && !Wide(folder, f) && !Remade(path, folder)) return part + " „" + s.Name + "”.";
            }
            return null;
        }

        /// <summary>
        /// Below the program's folder, right there or one level deeper, is one of the names of things it makes again. Further down
        /// a part of the program may have such a name.
        /// </summary>
        static bool Remade(string path, string program)
        {
            if (path.Length <= program.Length) return false;
            string[] below = path.Substring(program.Length).TrimStart('\\').Split('\\');
            return Listed(below[0], MadeAgain) || (below.Length > 1 && Listed(below[1], MadeAgain));
        }

        // ------------------------------------------------------------ what lies inside

        const uint Surrogate = 0x20000000;

        /// <summary>The thing itself lies in a cloud, or a cloud decides whether it lies here (attributes and tag from the file table).</summary>
        public static bool Cloud(uint attributes, uint tag)
        {
            const uint offline = 0x1000, recallOnOpen = 0x40000, pinned = 0x80000, unpinned = 0x100000, recallOnRead = 0x400000;
            return (tag & 0xFFFF0FFF) == 0x9000001A || (attributes & (offline | recallOnOpen | pinned | unpinned | recallOnRead)) != 0;
        }

        /// <summary>A repository without a working folder has no „.git”: its folder itself is one. `names` = all that lies right in it.</summary>
        public static bool Bare(IEnumerable<string> names)
        {
            int found = 0;
            foreach (string n in names) if (Listed(n, BareMarks)) found++;
            return found == BareMarks.Length;
        }

        /// <summary>A link to another place: it moves and goes as itself and is never entered.</summary>
        public static bool Link(uint tag) { return (tag & Surrogate) != 0; }

        /// <summary>Whether one thing inside may leave with its folder; null = yes.</summary>
        public static string InsideReason(string name, bool directory, uint attributes, uint tag)
        {
            foreach (char c in name)
                if (c < 32 || c == '\\' || c == '/' || c == ':' || c == '*' || c == '?' || c == '"' || c == '<' || c == '>' || c == '|')
                    return "W środku jest plik o nazwie, której Windows nie umie otworzyć, więc nie dałoby się go potem usunąć.";
            if (Ours(name)) return OursWhy;
            if (Listed(name, Repository)) return RepositoryWhy;
            if (Listed(name, SyncMarks) || (directory && Listed(name, GoogleNames))) return SyncedWhy;
            if (Cloud(attributes, tag)) return CloudWhy;
            if (tag == 0 || Link(tag)) return null;
            // Compressed by Windows; the start of a Store application; a socket, a pipe and devices of Linux in Windows.
            bool known = tag == 0x80000017 || tag == 0x8000001B || (tag >= 0x80000023 && tag <= 0x80000026);
            return known && !directory ? null : "W środku jest rzecz rodzaju, którego program nie zna, więc jej nie rusza.";
        }

        // ------------------------------------------------------------ coming back

        /// <summary>„raport.txt” → „raport (przywrócone).txt”, then „raport (przywrócone 2).txt”; at most 255 characters, as NTFS allows.</summary>
        public static string NextName(string name, bool directory, int attempt)
        {
            if (attempt == 0) return name;
            int dot = directory ? -1 : name.LastIndexOf('.');
            string end = dot > 0 ? name.Substring(dot) : "";
            string start = dot > 0 ? name.Substring(0, dot) : name;
            string mark = " (przywrócone" + (attempt == 1 ? "" : " " + attempt.ToString(System.Globalization.CultureInfo.InvariantCulture)) + ")";
            int room = 255 - mark.Length - end.Length;
            if (room < 1) { start = name; end = ""; room = 255 - mark.Length; }
            if (start.Length > room) start = start.Substring(0, char.IsHighSurrogate(start[room - 1]) ? room - 1 : room);
            return start + mark + end;
        }
    }
}
