// addons.list: what other programs add to Explorer (D18): the menu of the right button, columns, icons on files, previews.
// Only what does not come with Windows; each library once, however many places it is registered in.
using System;
using System.Collections.Generic;
using Microsoft.Win32;

namespace RegulatedSpace
{
    public static class ExplorerAddons
    {
        const string Blocked = "SOFTWARE\\Microsoft\\Windows\\CurrentVersion\\Shell Extensions\\Blocked";
        static readonly string[] Classes = { "*", "AllFilesystemObjects", "Directory", "Directory\\Background", "Drive", "Folder", "LibraryFolder\\Background" };
        static readonly string[] Handlers = { "ContextMenuHandlers", "PropertySheetHandlers", "CopyHookHandlers", "DragDropHandlers", "ColumnHandlers" };

        public static void Fill(JObj r)
        {
            List<object> entries = new List<object>(), gaps = new List<object>();
            Dictionary<string, bool> seen = new Dictionary<string, bool>(StringComparer.OrdinalIgnoreCase);
            foreach (RegistryView view in new[] { RegistryView.Registry64, RegistryView.Registry32 })
            {
                try
                {
                    using (RegistryKey root = RegistryKey.OpenBaseKey(RegistryHive.ClassesRoot, view))
                    using (RegistryKey machine = RegistryKey.OpenBaseKey(RegistryHive.LocalMachine, view))
                    {
                        List<string[]> found = new List<string[]>();
                        foreach (string c in Classes) foreach (string h in Handlers) Named(root, c + "\\shellex\\" + h, found);
                        Named(machine, "SOFTWARE\\Microsoft\\Windows\\CurrentVersion\\Explorer\\ShellIconOverlayIdentifiers", found);
                        using (RegistryKey previews = machine.OpenSubKey("SOFTWARE\\Microsoft\\Windows\\CurrentVersion\\PreviewHandlers"))
                            if (previews != null) foreach (string id in previews.GetValueNames()) found.Add(new[] { id, previews.GetValue(id) as string });
                        foreach (string[] f in found) Add(root, machine, f[0], f[1], seen, entries);
                    }
                }
                catch (System.Security.SecurityException) { gaps.Add("Windows nie pozwala odczytać części dodatków Eksploratora."); }
                catch (UnauthorizedAccessException) { gaps.Add("Windows nie pozwala odczytać części dodatków Eksploratora."); }
            }
            r.Set("entries", entries).Set("gaps", gaps);
        }

        /// <summary>A handler is registered as a name with the id inside, or the other way round.</summary>
        static void Named(RegistryKey root, string path, List<string[]> found)
        {
            using (RegistryKey k = root.OpenSubKey(path))
            {
                if (k == null) return;
                foreach (string name in k.GetSubKeyNames())
                {
                    using (RegistryKey h = k.OpenSubKey(name))
                    {
                        string id = h == null ? null : h.GetValue(null) as string;
                        Guid g;
                        if (Guid.TryParse(id, out g)) found.Add(new[] { g.ToString("B"), name.Trim() });
                        else if (Guid.TryParse(name, out g)) found.Add(new[] { g.ToString("B"), id });
                    }
                }
            }
        }

        static void Add(RegistryKey root, RegistryKey machine, string id, string name, Dictionary<string, bool> seen, List<object> entries)
        {
            string library, shown;
            using (RegistryKey c = root.OpenSubKey("CLSID\\" + id))
            {
                if (c == null) return;
                shown = ProgramFile.Text(c.GetValue(null) as string);
                using (RegistryKey s = c.OpenSubKey("InprocServer32") ?? c.OpenSubKey("LocalServer32"))
                {
                    library = s == null ? null : ProgramFile.Of(s.GetValue(null) as string);
                    if (library != null && library.EndsWith("\\mscoree.dll", StringComparison.OrdinalIgnoreCase) && Net(s, ref library, ref shown)) return;
                }
            }
            if (library == null || ServiceList.InWindows(library)) return;
            string title = ProgramFile.Title(library), version = Version(library);
            // Parts of Windows lie in Program Files too; their version says where they were built.
            if (version != null && version.IndexOf("WinBuild", StringComparison.OrdinalIgnoreCase) >= 0) return;
            // The same add-on for 64-bit and 32-bit programs is one add-on.
            string same = library.Substring(0, library.LastIndexOf('\\') + 1) + (title ?? library);
            if (seen.ContainsKey(same)) return;
            seen[same] = true;
            bool blocked = Has(machine, id);
            using (RegistryKey user = RegistryKey.OpenBaseKey(RegistryHive.CurrentUser, RegistryView.Registry64)) blocked |= Has(user, id);
            entries.Add(new JObj().Set("id", "eksplorator:" + id).Set("where", "eksplorator").Set("profile", null).Set("name", title ?? shown ?? name ?? id)
                .Set("version", version).Set("enabled", !blocked).Set("program", library.IndexOf('\\') > 0 ? library : null));
        }

        /// <summary>
        /// An add-on of .NET is registered with .NET's own loader; the library behind it stands beside. True = a part of Windows,
        /// signed with a key of Microsoft's.
        /// </summary>
        static bool Net(RegistryKey s, ref string library, ref string shown)
        {
            string assembly = s.GetValue("Assembly") as string ?? "";
            foreach (string key in new[] { "b77a5c561934e089", "31bf3856ad364e35", "b03f5f7f11d50a3a" }) if (assembly.IndexOf(key, StringComparison.OrdinalIgnoreCase) >= 0) return true;
            Uri file;
            if (Uri.TryCreate(s.GetValue("CodeBase") as string, UriKind.Absolute, out file) && file.IsFile) library = file.LocalPath;
            // Its place is not written down: the name is all there is.
            else library = (assembly.Length > 0 ? assembly.Split(',')[0] : "Dodatek .NET") + ".dll";
            shown = shown ?? (assembly.Length > 0 ? assembly.Split(',')[0] : null);
            return false;
        }

        static string Version(string file)
        {
            try
            {
                string v = System.Diagnostics.FileVersionInfo.GetVersionInfo(file).FileVersion;
                return string.IsNullOrWhiteSpace(v) ? null : v.Trim();
            }
            catch (System.IO.IOException) { return null; }
        }

        static bool Has(RegistryKey hive, string id)
        {
            using (RegistryKey k = hive.OpenSubKey(Blocked)) return k != null && Array.Exists(k.GetValueNames(), delegate(string v) { return string.Equals(v, id, StringComparison.OrdinalIgnoreCase); });
        }
    }
}
