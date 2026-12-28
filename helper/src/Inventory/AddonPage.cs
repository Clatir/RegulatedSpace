// addon.open: starts a browser at the page of its add-ons. Which programs, addresses and folders: BrowserPage.
using System;
using System.IO;
using Microsoft.Win32;

namespace RegulatedSpace
{
    public static class AddonPage
    {
        const string AppPaths = "SOFTWARE\\Microsoft\\Windows\\CurrentVersion\\App Paths\\";

        public static void Open(JObj r, string where, string profile)
        {
            BrowserPage page = BrowserPage.Find(where);
            if (page == null) throw new Refusal(Codes.Argument, "Tej przeglądarki RegulatedSpace nie zna.");
            if (!BrowserPage.ValidProfile(profile)) throw new Refusal(Codes.Argument, "Nieprawidłowa nazwa profilu przeglądarki.");
            string home = Environment.GetFolderPath(page.Roaming ? Environment.SpecialFolder.ApplicationData : Environment.SpecialFolder.LocalApplicationData) + "\\" + page.Profiles;
            if (!Directory.Exists(home + "\\" + profile)) throw new Refusal(Codes.Missing, "Nie ma już tego profilu przeglądarki.");
            string program = Program(page.Program);
            if (program == null) throw new Refusal(Codes.Missing, "Nie ma tej przeglądarki na komputerze.");
            UserPrograms.Browser(program, page.Arguments(home, profile));
            r.Set("page", page.OpensPage).Set("address", page.Address);
        }

        /// <summary>The browser of the whole computer first: the entry of the account may be written by any program of the user's.</summary>
        static string Program(string name)
        {
            foreach (RegistryHive hive in new[] { RegistryHive.LocalMachine, RegistryHive.CurrentUser })
                using (RegistryKey root = RegistryKey.OpenBaseKey(hive, RegistryView.Registry64))
                using (RegistryKey k = root.OpenSubKey(AppPaths + name))
                {
                    string file = k == null ? null : ProgramFile.Of(k.GetValue(null) as string);
                    if (file != null && string.Equals(Path.GetFileName(file), name, StringComparison.OrdinalIgnoreCase)) return file;
                }
            return null;
        }
    }
}
