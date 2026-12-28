// What other programs add to Explorer (D18): the menu of the right button, columns, icons on files, previews. Only what does
// not come with Windows; each add-on once, however many places it is registered in. The agent lists them (AddonList), and the
// service reads the same list as its client before it switches one off (D48).
using System;
using System.Collections.Generic;
using System.IO;
using Microsoft.Win32;

namespace RegulatedSpace
{
    public sealed class ExplorerAddon
    {
        /// <summary>The first of its numbers names it on the list.</summary>
        public string Id;
        /// <summary>All the numbers (CLSID) its library is registered under: a menu, a column and a preview have one each.</summary>
        public readonly List<string> Numbers = new List<string>();
        public string Name, Version;
        /// <summary>A path, or only a name when an add-on of .NET does not say where it lies.</summary>
        public string Library;
        public Guarded Guard;
        /// <summary>The numbers Explorer leaves out for all accounts · for this one.</summary>
        public readonly List<string> OffForAll = new List<string>(), OffHere = new List<string>();

        /// <summary>Explorer opens none of it any more.</summary>
        public bool Off { get { return Numbers.TrueForAll(delegate(string n) { return OffForAll.Contains(n) || OffHere.Contains(n); }); } }
        public string Path { get { return Library.IndexOf('\\') > 0 ? Library : null; } }
        /// <summary>null = it may be switched off.</summary>
        public string Never
        {
            get
            {
                if (Guard != null && Guard.Id == Guarded.Security) return "To część zabezpieczeń komputera. Program nigdy ich nie zmienia.";
                return Numbers.TrueForAll(delegate(string n) { return OffForAll.Contains(n); }) ? "Ten dodatek jest już wyłączony dla wszystkich kont na tym komputerze." : null;
            }
        }
    }

    /// <summary>The registry and the words of one account.</summary>
    public sealed class AddonSource
    {
        /// <summary>HKEY_CLASSES_ROOT and HKEY_CURRENT_USER as this account sees them.</summary>
        public Func<RegistryView, RegistryKey> Classes;
        public Func<RegistryKey> User;
        /// <summary>The variables of the account; a name that leads into a library („@…”), null = not read.</summary>
        public Func<string, string> Expand, Text;
    }

    public static class ExplorerAddons
    {
        public const string Prefix = "eksplorator:";
        public const string Blocked = "SOFTWARE\\Microsoft\\Windows\\CurrentVersion\\Shell Extensions\\Blocked";
        static readonly string[] Classes = { "*", "AllFilesystemObjects", "Directory", "Directory\\Background", "Drive", "Folder", "LibraryFolder\\Background" };
        static readonly string[] Handlers = { "ContextMenuHandlers", "PropertySheetHandlers", "CopyHookHandlers", "DragDropHandlers", "ColumnHandlers" };

        /// <summary>`gaps` = how many of the two halves of the registry, of 64-bit and of 32-bit programs, could not be read.</summary>
        public static List<ExplorerAddon> Read(AddonSource from, out int gaps)
        {
            gaps = 0;
            // The same add-on for 64-bit and 32-bit programs is one add-on.
            Dictionary<string, ExplorerAddon> all = new Dictionary<string, ExplorerAddon>(StringComparer.OrdinalIgnoreCase);
            List<ExplorerAddon> inOrder = new List<ExplorerAddon>();
            foreach (RegistryView view in new[] { RegistryView.Registry64, RegistryView.Registry32 })
            {
                try
                {
                    using (RegistryKey root = from.Classes(view))
                    using (RegistryKey machine = RegistryKey.OpenBaseKey(RegistryHive.LocalMachine, view))
                    using (RegistryKey user = from.User())
                    {
                        List<string[]> found = new List<string[]>();
                        foreach (string c in Classes) foreach (string h in Handlers) Named(root, c + "\\shellex\\" + h, found);
                        Named(machine, "SOFTWARE\\Microsoft\\Windows\\CurrentVersion\\Explorer\\ShellIconOverlayIdentifiers", found);
                        using (RegistryKey previews = machine.OpenSubKey("SOFTWARE\\Microsoft\\Windows\\CurrentVersion\\PreviewHandlers"))
                            if (previews != null)
                                foreach (string id in previews.GetValueNames())
                                {
                                    Guid g;
                                    if (Guid.TryParse(id, out g)) found.Add(new[] { g.ToString("B"), previews.GetValue(id) as string });
                                }
                        foreach (string[] f in found) Add(from, root, machine, user, f[0], f[1], all, inOrder);
                    }
                }
                catch (System.Security.SecurityException) { gaps++; }
                catch (UnauthorizedAccessException) { gaps++; }
            }
            return inOrder;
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

        static string Raw(AddonSource from, RegistryKey k, string name)
        {
            string s = k.GetValue(name, null, RegistryValueOptions.DoNotExpandEnvironmentNames) as string;
            return s == null ? null : from.Expand(s);
        }

        static void Add(AddonSource from, RegistryKey root, RegistryKey machine, RegistryKey user, string id, string name, Dictionary<string, ExplorerAddon> all, List<ExplorerAddon> inOrder)
        {
            string library, shown;
            using (RegistryKey c = root.OpenSubKey("CLSID\\" + id))
            {
                if (c == null) return;
                shown = c.GetValue(null) as string;
                if (shown != null) shown = shown.Trim().StartsWith("@", StringComparison.Ordinal) ? from.Text(shown) : shown.Trim();
                using (RegistryKey s = c.OpenSubKey("InprocServer32") ?? c.OpenSubKey("LocalServer32"))
                {
                    library = s == null ? null : ProgramFile.Of(Raw(from, s, null));
                    if (library != null && library.EndsWith("\\mscoree.dll", StringComparison.OrdinalIgnoreCase) && Net(from, s, ref library, ref shown)) return;
                }
            }
            if (library == null || library.StartsWith(Places.Windows + "\\", StringComparison.OrdinalIgnoreCase)) return;
            string title = ProgramFile.Title(library), version = Version(library);
            // Parts of Windows lie in Program Files too; their version says where they were built.
            if (version != null && version.IndexOf("WinBuild", StringComparison.OrdinalIgnoreCase) >= 0) return;
            string same = library.Substring(0, library.LastIndexOf('\\') + 1) + (title ?? library);
            ExplorerAddon a;
            if (!all.TryGetValue(same, out a))
            {
                a = new ExplorerAddon();
                a.Id = Prefix + id;
                a.Name = title ?? (string.IsNullOrEmpty(shown) ? null : shown) ?? name ?? id;
                a.Version = version;
                a.Library = library;
                all[same] = a;
                inOrder.Add(a);
            }
            a.Guard = Guarded.Stricter(a.Guard, Guarded.Find(null, library, null, ProgramFile.Publisher(library)));
            if (!a.Numbers.Contains(id)) a.Numbers.Add(id);
            if (!a.OffForAll.Contains(id) && Has(machine, id)) a.OffForAll.Add(id);
            if (!a.OffHere.Contains(id) && Has(user, id)) a.OffHere.Add(id);
        }

        /// <summary>
        /// An add-on of .NET is registered with .NET's own loader; the library behind it stands beside. True = a part of Windows,
        /// signed with a key of Microsoft's.
        /// </summary>
        static bool Net(AddonSource from, RegistryKey s, ref string library, ref string shown)
        {
            string assembly = s.GetValue("Assembly") as string ?? "";
            foreach (string key in new[] { "b77a5c561934e089", "31bf3856ad364e35", "b03f5f7f11d50a3a" }) if (assembly.IndexOf(key, StringComparison.OrdinalIgnoreCase) >= 0) return true;
            // Its place is not always written down: the name is then all there is.
            library = FileUri.PathOf(Raw(from, s, "CodeBase")) ?? (assembly.Length > 0 ? assembly.Split(',')[0] : "Dodatek .NET") + ".dll";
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
            catch (IOException) { return null; }
            catch (UnauthorizedAccessException) { return null; }
        }

        static bool Has(RegistryKey hive, string id)
        {
            using (RegistryKey k = hive == null ? null : hive.OpenSubKey(Blocked)) return k != null && Array.Exists(k.GetValueNames(), delegate(string v) { return string.Equals(v, id, StringComparison.OrdinalIgnoreCase); });
        }
    }
}
