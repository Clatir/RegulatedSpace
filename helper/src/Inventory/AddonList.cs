// addons.list: the add-ons of Explorer as this account has them.
using System;
using System.Collections.Generic;
using Microsoft.Win32;

namespace RegulatedSpace
{
    public static class AddonList
    {
        public static void Fill(JObj r)
        {
            AddonSource own = new AddonSource();
            own.Classes = delegate(RegistryView view) { return RegistryKey.OpenBaseKey(RegistryHive.ClassesRoot, view); };
            own.User = delegate() { return RegistryKey.OpenBaseKey(RegistryHive.CurrentUser, RegistryView.Registry64); };
            own.Expand = Environment.ExpandEnvironmentVariables;
            own.Text = ProgramFile.Text;
            int missing;
            List<object> entries = new List<object>(), gaps = new List<object>();
            foreach (ExplorerAddon a in ExplorerAddons.Read(own, out missing))
                entries.Add(new JObj().Set("id", a.Id).Set("where", "eksplorator").Set("profile", null).Set("name", a.Name).Set("version", a.Version)
                    .Set("enabled", !a.Off).Set("program", a.Path).Set("changeable", a.Never == null ? "tak" : "nie").Set("why", a.Never == null ? null : a.Never.Message).Set("changeId", null)
                    .Set("protected", a.Guard == null || a.Guard.Never == null ? null : a.Guard.ToJson()));
            for (int i = 0; i < missing; i++) gaps.Add("Windows nie pozwala odczytać części dodatków Eksploratora.");
            r.Set("entries", entries).Set("gaps", gaps);
        }
    }
}
