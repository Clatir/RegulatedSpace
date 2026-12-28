// addon.open: the browser's own page of its add-ons. The address and the program come from the closed list below; from the
// window comes only the name of a profile, and it has to be a folder that is there (AddonPage).
using System;

namespace RegulatedSpace
{
    public sealed class BrowserPage
    {
        const int MostName = 100;

        /// <summary>The file, as `App Paths` of the registry knows it.</summary>
        public string Program, Address;
        /// <summary>Where the folders of its profiles lie: below %LOCALAPPDATA%, for Firefox below %APPDATA%.</summary>
        public string Profiles;
        public bool Roaming;
        /// <summary>false = the browser starts, but takes no address of its own pages from outside: the user has to write it.</summary>
        public bool OpensPage;
        bool byPath;

        static BrowserPage Of(string where)
        {
            BrowserPage p = new BrowserPage();
            switch (where)
            {
                case "chrome":
                    p.Program = "chrome.exe";
                    p.Address = "chrome://extensions";
                    p.Profiles = "Google\\Chrome\\User Data";
                    return p;
                case "edge":
                    p.Program = "msedge.exe";
                    p.Address = "edge://extensions";
                    p.Profiles = "Microsoft\\Edge\\User Data";
                    return p;
                case "firefox":
                    p.Program = "firefox.exe";
                    p.Address = "about:addons";
                    p.Profiles = "Mozilla\\Firefox\\Profiles";
                    p.Roaming = p.byPath = p.OpensPage = true;
                    return p;
                default:
                    return null;
            }
        }

        /// <summary>null = not one of the three browsers.</summary>
        public static BrowserPage Find(string where) { return where == null ? null : Of(where); }

        /// <summary>Nothing that ends the quotes, leads out of the folder or means something else to Windows.</summary>
        public static bool ValidProfile(string name)
        {
            if (string.IsNullOrEmpty(name) || name.Length > MostName || name.Trim(' ', '.').Length != name.Length) return false;
            foreach (char c in name) if (char.IsControl(c) || "\\/:*?\"<>|%".IndexOf(c) >= 0) return false;
            return true;
        }

        /// <summary>`home`: the folder the profiles lie in.</summary>
        public string Arguments(string home, string profile)
        {
            return (byPath ? "-profile \"" + home + "\\" + profile + "\" " : "--profile-directory=\"" + profile + "\" ") + Address;
        }
    }
}
