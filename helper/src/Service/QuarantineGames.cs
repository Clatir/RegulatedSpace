// Games that Windows' own list of programs does not have: a launcher keeps a list of its own (the window reads the same ones,
// Inventory\Games.cs). Moved to the quarantine, such a game would stay „installed” there and not start.
using System;
using System.Collections.Generic;
using Microsoft.Win32;

namespace RegulatedSpace
{
    public static class QuarantineGames
    {
        public static void Add(RegistryKey machine32, RegistryKey user, QuarantineFacts f, QuarantineNames names)
        {
            Epic(f, names);
            QuarantineLook.Each(machine32, "SOFTWARE\\GOG.com\\Games", delegate(string id, RegistryKey k) { Note(f, names.Place(QuarantineLook.Text(k, "path")), QuarantineLook.Text(k, "gameName") ?? "Gra GOG " + id); });
            List<string> homes = new List<string>();
            using (RegistryKey k = machine32.OpenSubKey("SOFTWARE\\Valve\\Steam")) homes.Add(names.Place(QuarantineLook.Text(k, "InstallPath")));
            if (user != null) using (RegistryKey k = user.OpenSubKey("Software\\Valve\\Steam")) homes.Add(names.Place(QuarantineLook.Text(k, "SteamPath")));
            HashSet<string> seen = new HashSet<string>(StringComparer.OrdinalIgnoreCase);
            foreach (string home in homes) if (home != null) Steam(home, f, names, seen);
        }

        static void Note(QuarantineFacts f, string place, string name)
        {
            if (place != null) f.Programs.Add(new QuarantinePlace(place, name));
        }

        static void Epic(QuarantineFacts f, QuarantineNames names)
        {
            string folder = f.ProgramData + "\\Epic\\EpicGamesLauncher\\Data\\Manifests";
            foreach (string file in names.Files(folder, "", ".item"))
            {
                string text = names.Read(folder + "\\" + file);
                if (text == null) continue;
                try
                {
                    Dictionary<string, object> game = Json.ParseObject(text);
                    Note(f, names.Place(Json.Str(game, "InstallLocation")), Json.Str(game, "DisplayName") ?? "Gra Epic Games");
                }
                catch (FormatException e) { Log.Warn("opis gry Epic Games: " + e.Message); }
            }
        }

        static void Steam(string home, QuarantineFacts f, QuarantineNames names, HashSet<string> seen)
        {
            Note(f, home, "Steam");
            List<string> libraries = new List<string>();
            libraries.Add(home);
            foreach (string path in QuarantineTexts.Values(names.Read(home + "\\steamapps\\libraryfolders.vdf") ?? "", "path"))
            {
                string library = names.Place(path);
                if (library != null) libraries.Add(library);
            }
            foreach (string library in libraries)
            {
                if (!seen.Add(library)) continue;
                foreach (string file in names.Files(library + "\\steamapps", "appmanifest_", ".acf"))
                {
                    string text = names.Read(library + "\\steamapps\\" + file) ?? "";
                    List<string> folder = QuarantineTexts.Values(text, "installdir"), name = QuarantineTexts.Values(text, "name");
                    if (folder.Count > 0 && folder[0] != "") Note(f, names.Place(library + "\\steamapps\\common\\" + folder[0]), name.Count > 0 ? name[0] : folder[0]);
                }
            }
        }
    }
}
