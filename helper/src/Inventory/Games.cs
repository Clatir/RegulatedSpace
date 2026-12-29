// The libraries of games: what they installed and, where they say so, when a game was last played. Only their own files are
// read, no account and no server is asked.
using System;
using System.Collections.Generic;
using System.IO;
using System.Text;
using Microsoft.Win32;

namespace RegulatedSpace
{
    public static class Games
    {
        public static void Add(List<Installed> all, List<object> gaps)
        {
            try { Steam(all); }
            catch (IOException) { gaps.Add("Biblioteki Steam nie da się teraz odczytać."); }
            catch (UnauthorizedAccessException) { gaps.Add("Biblioteki Steam nie da się teraz odczytać."); }
            try { Epic(all, gaps); }
            catch (IOException) { gaps.Add("Biblioteki Epic Games nie da się teraz odczytać."); }
            catch (UnauthorizedAccessException) { gaps.Add("Biblioteki Epic Games nie da się teraz odczytać."); }
            Gog(all);
        }

        // ---- Steam

        static Dictionary<string, object> Vdf(string file) { return File.Exists(file) ? VdfFile.Parse(File.ReadAllText(file, Encoding.UTF8)) : new Dictionary<string, object>(); }

        static Dictionary<string, object> In(Dictionary<string, object> o, params string[] path)
        {
            foreach (string p in path)
            {
                object v;
                if (o == null || !o.TryGetValue(p, out v)) return null;
                o = v as Dictionary<string, object>;
            }
            return o;
        }

        static string Str(Dictionary<string, object> o, string key)
        {
            object v;
            return o != null && o.TryGetValue(key, out v) ? v as string : null;
        }

        static long Seconds(string s)
        {
            long v;
            return long.TryParse(s, System.Globalization.NumberStyles.None, System.Globalization.CultureInfo.InvariantCulture, out v) && v > 86400 * 365 ? v * 1000 : -1;
        }

        static void Steam(List<Installed> all)
        {
            string home;
            using (RegistryKey k = Registry.CurrentUser.OpenSubKey("Software\\Valve\\Steam")) home = k == null ? null : k.GetValue("SteamPath") as string;
            if (string.IsNullOrEmpty(home)) return;
            home = home.Replace('/', '\\').TrimEnd('\\');
            Dictionary<string, long> played = Played(home);
            List<string> libraries = new List<string>();
            libraries.Add(home);
            Dictionary<string, object> listed = In(Vdf(home + "\\steamapps\\libraryfolders.vdf"), "libraryfolders");
            if (listed != null)
            {
                foreach (object o in listed.Values)
                {
                    string path = Str(o as Dictionary<string, object>, "path");
                    if (path != null && !libraries.Exists(delegate(string l) { return string.Equals(l, path.TrimEnd('\\'), StringComparison.OrdinalIgnoreCase); })) libraries.Add(path.TrimEnd('\\'));
                }
            }
            foreach (string library in libraries)
            {
                if (!Directory.Exists(library + "\\steamapps")) continue;
                foreach (string file in Directory.GetFiles(library + "\\steamapps", "appmanifest_*.acf"))
                {
                    Dictionary<string, object> state = In(Vdf(file), "AppState");
                    string app = Str(state, "appid"), dir = Str(state, "installdir");
                    if (app == null || dir == null) continue;
                    Installed p = all.Find(delegate(Installed x) { return x.Id.EndsWith(":Steam App " + app, StringComparison.OrdinalIgnoreCase); });
                    if (p == null)
                    {
                        p = new Installed();
                        p.Id = "steam:" + app;
                        p.Source = "steam";
                        all.Add(p);
                    }
                    p.Name = Str(state, "name") ?? p.Name ?? "Gra Steam " + app;
                    p.Folder = ProgramList.FolderOf(library + "\\steamapps\\common\\" + dir) ?? p.Folder;
                    if (p.Uninstall == null) p.Uninstall = "\"" + home + "\\steam.exe\" steam://uninstall/" + app;
                    long last;
                    p.LastPlayed = Math.Max(Seconds(Str(state, "LastPlayed")), played.TryGetValue(app, out last) ? last : -1);
                }
            }
        }

        /// <summary>From the settings of every Steam account of this computer: the latest day of each game.</summary>
        static Dictionary<string, long> Played(string home)
        {
            Dictionary<string, long> r = new Dictionary<string, long>();
            if (!Directory.Exists(home + "\\userdata")) return r;
            foreach (string account in Directory.GetDirectories(home + "\\userdata"))
            {
                Dictionary<string, object> apps = In(Vdf(account + "\\config\\localconfig.vdf"), "UserLocalConfigStore", "Software", "Valve", "Steam", "apps");
                if (apps == null) continue;
                foreach (KeyValuePair<string, object> a in apps)
                {
                    long at = Seconds(Str(a.Value as Dictionary<string, object>, "LastPlayed")), known;
                    if (at > 0 && (!r.TryGetValue(a.Key, out known) || known < at)) r[a.Key] = at;
                }
            }
            return r;
        }

        // ---- Epic Games

        static void Epic(List<Installed> all, List<object> gaps)
        {
            string dir = Environment.GetFolderPath(Environment.SpecialFolder.CommonApplicationData) + "\\Epic\\EpicGamesLauncher\\Data\\Manifests";
            if (!Directory.Exists(dir)) return;
            foreach (string file in Directory.GetFiles(dir, "*.item"))
            {
                try
                {
                    Dictionary<string, object> m = Json.ParseObject(File.ReadAllText(file, Encoding.UTF8));
                    string name = Json.Str(m, "DisplayName"), app = Json.Str(m, "AppName");
                    if (name == null || app == null) continue;
                    Installed p = new Installed();
                    p.Id = "epic:" + app;
                    p.Source = "epic";
                    p.Name = name;
                    p.Version = Json.Str(m, "AppVersionString");
                    p.Folder = ProgramList.FolderOf(Json.Str(m, "InstallLocation"));
                    // The launcher has no command for it; removing goes through its window.
                    all.Add(p);
                }
                catch (FormatException) { gaps.Add("Jedna z gier Epic Games ma nieczytelny opis."); }
            }
        }

        // ---- GOG

        static void Gog(List<Installed> all)
        {
            using (RegistryKey root = RegistryKey.OpenBaseKey(RegistryHive.LocalMachine, RegistryView.Registry32))
            using (RegistryKey games = root.OpenSubKey("SOFTWARE\\GOG.com\\Games"))
            {
                if (games == null) return;
                foreach (string id in RegistryNames.Keys(games))
                {
                    // GOG's games are on Windows' list too: here it only learns whose they are.
                    foreach (Installed p in all) if (p.Id.EndsWith(":" + id + "_is1", StringComparison.OrdinalIgnoreCase)) p.Source = "gog";
                }
            }
        }
    }
}
