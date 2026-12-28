// The places the helper never touches (spec 10: „odmawia zawsze”): the root of a disk, Windows, the files it starts from,
// the program itself, and every folder one of these lies in, because moving `ProgramData` would move them too.
using System;
using System.Collections.Generic;

namespace RegulatedSpace
{
    public static class Protected
    {
        /// <summary>Names in the root of any disk, each with everything below it.</summary>
        static readonly string[] InRoot =
        {
            "Boot", "EFI", "Recovery", "System Volume Information", "$WinREAgent", "bootmgr", "bootmgr.efi", "BOOTNXT", "BOOTSECT.BAK",
            "pagefile.sys", "hiberfil.sys", "swapfile.sys",
            "$Extend", "$MFT", "$MFTMirr", "$LogFile", "$Volume", "$AttrDef", "$Bitmap", "$Boot", "$BadClus", "$Secure", "$UpCase"
        };

        /// <summary>The program's own folders: the helper's, and those of the window in the profile of its account.</summary>
        static List<string> Own(string owner)
        {
            List<string> own = new List<string>();
            own.Add(Places.Programs);
            own.Add(Places.Data);
            string profile = owner == null ? null : Places.Profile(owner);
            if (profile != null)
            {
                foreach (string name in new[] { "RegulatedSpace", "regulated-space", "regulated-space-updater" })
                {
                    own.Add(profile + "\\AppData\\Local\\Programs\\" + name);
                    own.Add(profile + "\\AppData\\Local\\" + name);
                    own.Add(profile + "\\AppData\\Roaming\\" + name);
                }
            }
            return own;
        }

        static bool Same(string a, string b) { return string.Equals(a, b, StringComparison.OrdinalIgnoreCase); }

        /// <summary>`path` is `top` or lies below it.</summary>
        public static bool Within(string path, string top)
        {
            string t = top.TrimEnd('\\');
            return Same(path, t) || path.StartsWith(t + "\\", StringComparison.OrdinalIgnoreCase);
        }

        /// <summary>null = nothing against this full path („C:\folder\file”); otherwise a sentence for the window.</summary>
        public static string Reason(string path, string owner)
        {
            if (path.Length <= 3) return "To cały dysk. Program nigdy nie rusza korzenia dysku.";
            string first = path.Substring(3).Split('\\')[0];
            foreach (string n in InRoot) if (Same(first, n)) return "To plik systemu albo rozruchu Windowsa („" + n + "”). Program nigdy go nie rusza.";
            if (Within(path, Places.Windows) && !WindowsPlaces.Allowed(path, Places.Windows, Places.ProgramData)) return "To folder Windowsa. Program nigdy go nie rusza.";
            foreach (string o in Own(owner))
            {
                if (Within(path, o)) return "To plik programu RegulatedSpace.";
                if (Within(o, path)) return "W tym folderze leżą pliki programu RegulatedSpace albo Windowsa.";
            }
            return null;
        }
    }
}
