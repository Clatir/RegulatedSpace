// programs.list: what is installed (D26–D31), from the places Windows' own list reads, the Store's register and the
// libraries of games. The size is never taken from here: the scan counts it.
using System;
using System.Collections.Generic;
using System.Globalization;
using System.IO;
using System.Text.RegularExpressions;
using System.Xml;
using Microsoft.Win32;

namespace RegulatedSpace
{
    public sealed class Installed
    {
        public string Id, Name, Publisher, Version, Source = "windows", Folder, Essential;
        /// <summary>`Folder` as the list of programs names it, when that leads there through a link; null = it is the same.</summary>
        public string Through;
        /// <summary>The program's own command for removing it; for the Store the full name of the package.</summary>
        public string Uninstall;
        /// <summary>Its warning (D22) is said before the uninstaller starts; null = an ordinary program.</summary>
        public Guarded Guard;
        public long InstalledAt = -1, ClaimedBytes = -1, LastPlayed = -1;
        public List<string> Executables = new List<string>();

        public JObj ToJson()
        {
            return new JObj().Set("id", Id).Set("name", Name).Set("publisher", Publisher).Set("version", Version).Set("source", Source)
                .Set("installedAt", InstalledAt < 0 ? null : (object)InstalledAt).Set("folder", Folder).Set("executables", Executables)
                .Set("claimedBytes", ClaimedBytes < 0 ? null : (object)ClaimedBytes).Set("canUninstall", Uninstall != null).Set("quiet", Uninstall != null && Uninstaller.Quiet(this)).Set("essential", Essential)
                .Set("protected", Guard == null ? null : Guard.ToJson());
        }
    }

    public static class ProgramList
    {
        const string UninstallKey = "SOFTWARE\\Microsoft\\Windows\\CurrentVersion\\Uninstall";
        const string Repository = "Software\\Classes\\Local Settings\\Software\\Microsoft\\Windows\\CurrentVersion\\AppModel\\Repository";
        const int MaxExecutables = 300;

        static readonly Regex Driver = new Regex("\\b(driver|drivers|sterownik|sterowniki|chipset|firmware|treiber)\\b", RegexOptions.IgnoreCase | RegexOptions.CultureInvariant);
        static readonly Regex Part = new Regex("(redistributable|\\bruntime\\b|\\.NET\\b|webview2|directx|\\bSDK\\b|\\bframework\\b|vulkan|openal|physx|visual c\\+\\+|java \\d|update (helper|health))", RegexOptions.IgnoreCase | RegexOptions.CultureInvariant);

        public static void Fill(JObj r)
        {
            List<object> entries = new List<object>(), gaps = new List<object>(), hidden = new List<object>();
            List<Installed> parts = new List<Installed>();
            bool blind;
            foreach (Installed p in Read(gaps, parts, out blind)) entries.Add(p.ToJson());
            foreach (Installed p in parts) hidden.Add(new JObj().Set("name", p.Name).Set("publisher", p.Publisher).Set("folder", p.Folder));
            r.Set("entries", entries).Set("gaps", gaps).Set("hidden", hidden).Set("blind", blind);
        }

        public static List<Installed> Read(List<object> gaps)
        {
            bool blind;
            return Read(gaps, new List<Installed>(), out blind);
        }

        /// <summary>`hidden`: installed, but Windows' own list has no row for it. `blind`: something installed with its data in shared folders could not be read; apps of the Store keep theirs apart.</summary>
        static List<Installed> Read(List<object> gaps, List<Installed> hidden, out bool blind)
        {
            List<Installed> all = new List<Installed>();
            RealPlace places = new RealPlace();
            FromUninstall("hklm64", RegistryHive.LocalMachine, RegistryView.Registry64, places, all, hidden);
            FromUninstall("hklm32", RegistryHive.LocalMachine, RegistryView.Registry32, places, all, hidden);
            FromUninstall("hkcu", RegistryHive.CurrentUser, RegistryView.Registry64, places, all, hidden);
            FromStore(all, gaps);
            int before = gaps.Count;
            Games.Add(all, gaps);
            blind = gaps.Count > before;
            Dictionary<string, bool> background = Background();
            foreach (Installed p in hidden) Real(p, places);
            foreach (Installed p in all)
            {
                Real(p, places);
                if (p.Folder != null) Fold(p);
                p.Guard = GuardOf(p);
                if (p.Essential == null) p.Essential = Kind(p, background);
            }
            return all;
        }

        /// <summary>
        /// A program moved to another disk leaves a link behind, and its entry keeps the old path. The folder is then the one where
        /// it really lies: the scan has its size there. Windows writes the traces of use down with either path.
        /// </summary>
        static void Real(Installed p, RealPlace places)
        {
            foreach (string file in p.Executables.ToArray())
            {
                // A name of a package is no path.
                if (file.Length < 4 || file[1] != ':') continue;
                string real = places.Of(file);
                if (real != null && !p.Executables.Exists(delegate(string e) { return Same(e, real); })) p.Executables.Add(real);
            }
            if (p.Folder == null) return;
            string folder = places.Of(p.Folder);
            if (folder != null && Same(folder, p.Folder)) return;
            p.Through = p.Folder;
            p.Folder = folder == null || Shared(folder) ? null : folder;
        }

        static bool Same(string a, string b) { return string.Equals(a, b, StringComparison.OrdinalIgnoreCase); }

        static Guarded GuardOf(Installed p)
        {
            // Known by either place: where it lies, or where its entry says when a link leads away from there.
            return GuardOf(p, p.Folder) ?? (p.Through == null ? null : GuardOf(p, p.Through));
        }

        static Guarded GuardOf(Installed p, string folder)
        {
            string inside = folder == null ? null : folder + "\\";
            return Guarded.Find(null, p.Executables.Count > 0 ? p.Executables[0] : inside, inside, new Maker(p.Publisher, null));
        }

        /// <summary>What works without being opened is never „unused”, whatever its traces say (D31).</summary>
        static string Kind(Installed p, Dictionary<string, bool> background)
        {
            if (p.Guard != null) return p.Guard.Id == Guarded.Security || p.Guard.Id == "vanguard" ? "zabezpieczenia" : "w-tle";
            if (Driver.IsMatch(p.Name)) return "sterownik";
            if (Part.IsMatch(p.Name)) return "skladnik";
            if (p.Folder != null)
                foreach (string file in background.Keys)
                    if (file.StartsWith(p.Folder + "\\", StringComparison.OrdinalIgnoreCase) || (p.Through != null && file.StartsWith(p.Through + "\\", StringComparison.OrdinalIgnoreCase))) return "w-tle";
            return null;
        }

        /// <summary>The files of the services that start by themselves.</summary>
        static Dictionary<string, bool> Background()
        {
            Dictionary<string, bool> r = new Dictionary<string, bool>(StringComparer.OrdinalIgnoreCase);
            using (RegistryKey root = Registry.LocalMachine.OpenSubKey("SYSTEM\\CurrentControlSet\\Services"))
            {
                foreach (string key in RegistryNames.Keys(root))
                {
                    try
                    {
                        using (RegistryKey k = root.OpenSubKey(key))
                        {
                            object start = k == null ? null : k.GetValue("Start");
                            if (!(start is int) || (int)start > 2) continue;
                            string code = ServiceList.CodeOf(k);
                            if (code != null) r[code] = true;
                        }
                    }
                    catch (System.Security.SecurityException) { }
                    catch (UnauthorizedAccessException) { }
                }
            }
            return r;
        }

        static string Text(RegistryKey k, string name)
        {
            string s = k.GetValue(name) as string;
            return string.IsNullOrWhiteSpace(s) ? null : s.Trim();
        }

        static void FromUninstall(string id, RegistryHive hive, RegistryView view, RealPlace places, List<Installed> all, List<Installed> parts)
        {
            using (RegistryKey root = RegistryKey.OpenBaseKey(hive, view))
            using (RegistryKey list = root.OpenSubKey(UninstallKey))
            {
                if (list == null) return;
                foreach (string key in RegistryNames.Keys(list))
                {
                    using (RegistryKey k = list.OpenSubKey(key))
                    {
                        if (k == null) continue;
                        string name = Text(k, "DisplayName");
                        object hidden = k.GetValue("SystemComponent"), claimed = k.GetValue("EstimatedSize");
                        // The same rules as Windows' own list: parts and updates of other programs have no row.
                        if (name == null || Text(k, "ParentKeyName") != null || Text(k, "ReleaseType") != null) continue;
                        if (hidden is int && (int)hidden == 1)
                        {
                            Installed part = new Installed();
                            part.Name = name;
                            part.Publisher = Text(k, "Publisher");
                            part.Folder = FolderOf(Text(k, "InstallLocation"), places);
                            parts.Add(part);
                            continue;
                        }
                        Installed p = new Installed();
                        p.Id = id + ":" + key;
                        p.Name = name;
                        p.Publisher = Text(k, "Publisher");
                        p.Version = Text(k, "DisplayVersion");
                        p.Uninstall = Text(k, "UninstallString");
                        p.Source = SourceOf(key, p.Publisher);
                        if (claimed is int && (int)claimed > 0) p.ClaimedBytes = (long)(uint)(int)claimed * 1024;
                        DateTime day;
                        if (DateTime.TryParseExact(Text(k, "InstallDate"), "yyyyMMdd", CultureInfo.InvariantCulture, DateTimeStyles.AssumeLocal, out day)) p.InstalledAt = Ms(day);
                        string icon = IconFile(Text(k, "DisplayIcon"), places);
                        p.Folder = FolderOf(Text(k, "InstallLocation"), places) ?? FolderOf(Parent(icon), places) ?? FolderOf(Parent(OwnUninstaller(p.Uninstall, places)), places);
                        if (icon != null && icon.EndsWith(".exe", StringComparison.OrdinalIgnoreCase) && !ServiceList.InWindows(icon)) p.Executables.Add(icon);
                        // The 32-bit view shows some keys of the 64-bit one again.
                        if (all.Exists(delegate(Installed o) { return o.Name == p.Name && o.Version == p.Version && o.Uninstall == p.Uninstall; })) continue;
                        all.Add(p);
                    }
                }
            }
        }

        static string SourceOf(string key, string publisher)
        {
            if (key.StartsWith("Steam App ", StringComparison.OrdinalIgnoreCase)) return "steam";
            if (key.StartsWith("Uplay Install ", StringComparison.OrdinalIgnoreCase)) return "ubisoft";
            if (key.StartsWith("Riot Game ", StringComparison.OrdinalIgnoreCase)) return "riot";
            if (publisher != null && publisher.StartsWith("Electronic Arts", StringComparison.OrdinalIgnoreCase)) return "ea";
            return "windows";
        }

        /// <summary>`"C:\x\y.exe",0` → the file, when it is there.</summary>
        static string IconFile(string raw, RealPlace places)
        {
            if (raw == null) return null;
            int comma = raw.LastIndexOf(',');
            int number;
            if (comma > 0 && int.TryParse(raw.Substring(comma + 1).Trim(), out number)) raw = raw.Substring(0, comma);
            return ProgramFile.Of(raw.Trim().Trim('"').Length == 0 ? null : "\"" + raw.Trim().Trim('"') + "\"", places);
        }

        /// <summary>The uninstaller when it lies with the program: Windows' own and those kept in a shared cache say nothing of its folder.</summary>
        static string OwnUninstaller(string command, RealPlace places)
        {
            string f = ProgramFile.Of(command, places);
            return f == null || ServiceList.InWindows(f) || f.IndexOf("\\Package Cache\\", StringComparison.OrdinalIgnoreCase) >= 0 || f.IndexOf("\\InstallShield", StringComparison.OrdinalIgnoreCase) >= 0 ? null : f;
        }

        static string Parent(string file) { return file == null ? null : Path.GetDirectoryName(file); }

        /// <summary>A folder of one program: never a root, Windows or a folder in which programs of many makers lie.</summary>
        public static string FolderOf(string raw) { return FolderOf(raw, new RealPlace()); }

        static string FolderOf(string raw, RealPlace places)
        {
            if (raw == null) return null;
            try
            {
                string f = Path.GetFullPath(Environment.ExpandEnvironmentVariables(raw.Trim().Trim('"'))).TrimEnd('\\');
                // A link may lead to a network: whether something is there is not asked then.
                return Shared(f) || places.Of(f) == null || !Directory.Exists(f) ? null : f;
            }
            catch (ArgumentException) { return null; }
            catch (NotSupportedException) { return null; }
            catch (IOException) { return null; }
            catch (UnauthorizedAccessException) { return null; }
        }

        /// <summary>A root, Windows, or a folder in which programs of many makers or things of the person lie.</summary>
        static bool Shared(string f)
        {
            if (f.Length < 4 || f[1] != ':' || ServiceList.InWindows(f + "\\")) return true;
            List<string> shelves = new List<string>();
            // Downloads have no name in .NET. An installer that lies there is an entry's icon often enough.
            shelves.Add(UserUsage.KnownFolder(new Guid("374DE290-123F-4565-9164-39C4925E467B")) ?? "");
            foreach (Environment.SpecialFolder s in new[] { Environment.SpecialFolder.ProgramFiles, Environment.SpecialFolder.ProgramFilesX86, Environment.SpecialFolder.CommonProgramFiles, Environment.SpecialFolder.CommonProgramFilesX86,
                Environment.SpecialFolder.CommonApplicationData, Environment.SpecialFolder.LocalApplicationData, Environment.SpecialFolder.ApplicationData, Environment.SpecialFolder.UserProfile, Environment.SpecialFolder.MyDocuments, Environment.SpecialFolder.DesktopDirectory,
                Environment.SpecialFolder.MyPictures, Environment.SpecialFolder.MyMusic, Environment.SpecialFolder.MyVideos }) shelves.Add(Environment.GetFolderPath(s).TrimEnd('\\'));
            foreach (string shared in shelves)
            {
                // The folder itself or one above it.
                if (shared.Length > 0 && (shared + "\\").StartsWith(f + "\\", StringComparison.OrdinalIgnoreCase)) return true;
            }
            return string.Equals(Path.GetFileName(f), "Programs", StringComparison.OrdinalIgnoreCase);
        }

        /// <summary>The programs in the folder and the day it was put there, when the entry did not say.</summary>
        static void Fold(Installed p)
        {
            Dictionary<string, bool> seen = new Dictionary<string, bool>(StringComparer.OrdinalIgnoreCase);
            foreach (string e in p.Executables) seen[e] = true;
            Queue<KeyValuePair<string, int>> todo = new Queue<KeyValuePair<string, int>>();
            todo.Enqueue(new KeyValuePair<string, int>(p.Folder, 0));
            DateTime newest = DateTime.MinValue;
            try { newest = Directory.GetCreationTimeUtc(p.Folder); }
            catch (IOException) { }
            catch (UnauthorizedAccessException) { }
            while (todo.Count > 0 && p.Executables.Count < MaxExecutables)
            {
                KeyValuePair<string, int> at = todo.Dequeue();
                try
                {
                    foreach (string f in Directory.GetFiles(at.Key, "*.exe"))
                    {
                        // Removing a program is not using it.
                        if (Regex.IsMatch(Path.GetFileName(f), "^(unins|uninst|setup|install)", RegexOptions.IgnoreCase | RegexOptions.CultureInvariant)) continue;
                        if (at.Value == 0)
                        {
                            DateTime made = File.GetCreationTimeUtc(f);
                            if (made > newest) newest = made;
                        }
                        foreach (string name in new[] { f, p.Through == null ? f : p.Through + f.Substring(p.Folder.Length) })
                        {
                            if (seen.ContainsKey(name) || p.Executables.Count >= MaxExecutables) continue;
                            seen[name] = true;
                            p.Executables.Add(name);
                        }
                    }
                    if (at.Value < 3)
                        foreach (string d in Directory.GetDirectories(at.Key))
                            if ((File.GetAttributes(d) & FileAttributes.ReparsePoint) == 0) todo.Enqueue(new KeyValuePair<string, int>(d, at.Value + 1));
                }
                catch (IOException) { }
                catch (UnauthorizedAccessException) { }
            }
            // An installation over an old folder brings new files: the newest of the two dates never makes a program older than it is.
            if (p.InstalledAt < 0 && newest.Year > 2000) p.InstalledAt = Ms(newest);
        }

        public static long Ms(DateTime t) { return (t.ToUniversalTime().Ticks - 621355968000000000) / 10000; }

        // ---- the Store

        static void FromStore(List<Installed> all, List<object> gaps)
        {
            using (RegistryKey packages = Registry.CurrentUser.OpenSubKey(Repository + "\\Packages"))
            {
                if (packages == null) return;
                foreach (string full in RegistryNames.Keys(packages))
                {
                    string[] part = full.Split('_');
                    if (part.Length != 5) continue;
                    using (RegistryKey k = packages.OpenSubKey(full))
                    {
                        string root = k == null ? null : k.GetValue("PackageRootFolder") as string;
                        // Parts of Windows itself live in its folder and cannot be removed.
                        if (string.IsNullOrEmpty(root) || ServiceList.InWindows(root)) continue;
                        Installed p = new Installed();
                        string family = part[0] + "_" + part[4];
                        p.Id = "store:" + family;
                        p.Source = "store";
                        p.Version = part[1];
                        p.Folder = root.TrimEnd('\\');
                        p.Uninstall = full;
                        p.InstalledAt = StoreDate(family, full);
                        // An update leaves the old version in the register for a while: no folder, nothing installed there.
                        if (Gone(p.Folder)) continue;
                        try { if (!Manifest(p, family, root)) continue; }
                        catch (FileNotFoundException) { gaps.Add("Aplikacja ze Sklepu „" + part[0] + "” nie ma swojego opisu."); continue; }
                        catch (XmlException) { gaps.Add("Aplikacja ze Sklepu „" + part[0] + "” ma nieczytelny opis."); continue; }
                        catch (IOException) { gaps.Add("Aplikacji ze Sklepu „" + part[0] + "” nie da się odczytać."); continue; }
                        catch (UnauthorizedAccessException) { gaps.Add("Aplikacji ze Sklepu „" + part[0] + "” nie da się odczytać."); continue; }
                        p.Name = StoreText(k.GetValue("DisplayName") as string, full, part[0]) ?? StoreText(p.Name, full, part[0]) ?? part[0];
                        p.Publisher = StoreText(p.Publisher, full, part[0]);
                        all.Add(p);
                    }
                }
            }
        }

        /// <summary>Windows says it is not there; a folder it does not let us look at is there.</summary>
        static bool Gone(string folder)
        {
            try { File.GetAttributes(folder); return false; }
            catch (FileNotFoundException) { return true; }
            catch (DirectoryNotFoundException) { return true; }
            catch (IOException) { return false; }
            catch (UnauthorizedAccessException) { return false; }
        }

        /// <summary>A text of a package: a name inside the package's own resources (`ms-resource:Name`) is asked for with the package.</summary>
        static string StoreText(string raw, string full, string name)
        {
            const string Scheme = "ms-resource:";
            if (raw == null || !raw.StartsWith(Scheme, StringComparison.OrdinalIgnoreCase)) return ProgramFile.Text(raw);
            string rest = raw.Substring(Scheme.Length);
            if (rest.StartsWith("//", StringComparison.Ordinal)) rest = rest.Substring(2);
            else if (rest.StartsWith("/", StringComparison.Ordinal)) rest = name + rest;
            else rest = name + (rest.IndexOf('/') >= 0 ? "/" : "/resources/") + rest;
            return ProgramFile.Text("@{" + full + "?ms-resource://" + rest + "}");
        }

        static long StoreDate(string family, string full)
        {
            using (RegistryKey k = Registry.CurrentUser.OpenSubKey(Repository + "\\Families\\" + family + "\\" + full))
            {
                object at = k == null ? null : k.GetValue("InstallTime");
                return at is long && (long)at > 0 ? Ms(DateTime.FromFileTimeUtc((long)at)) : -1;
            }
        }

        /// <summary>False for a package that only serves others.</summary>
        static bool Manifest(Installed p, string family, string root)
        {
            XmlReaderSettings safe = new XmlReaderSettings();
            safe.DtdProcessing = DtdProcessing.Prohibit;
            safe.XmlResolver = null;
            bool framework = false, apps = false;
            using (XmlReader x = XmlReader.Create(Path.Combine(root, "AppxManifest.xml"), safe))
            {
                string inside = null;
                while (x.Read())
                {
                    if (x.NodeType == XmlNodeType.Element)
                    {
                        inside = x.LocalName;
                        if (inside != "Application") continue;
                        apps = true;
                        string app = x.GetAttribute("Id"), exe = x.GetAttribute("Executable");
                        // What Windows writes down is the app's name in the Start menu, not its file.
                        if (app != null) p.Executables.Add(family + "!" + app);
                        if (exe != null) p.Executables.Add(Path.Combine(root, exe));
                    }
                    else if (x.NodeType == XmlNodeType.EndElement) inside = null;
                    else if (x.NodeType == XmlNodeType.Text)
                    {
                        string t = x.Value.Trim();
                        if (inside == "Framework" || inside == "ResourcePackage") framework |= t == "true";
                        else if (inside == "PublisherDisplayName" && p.Publisher == null) p.Publisher = t;
                        else if (inside == "DisplayName" && p.Name == null) p.Name = t;
                    }
                }
            }
            if (File.Exists(Path.Combine(root, "MicrosoftGame.config"))) p.Source = "xbox";
            return apps && !framework;
        }
    }
}
