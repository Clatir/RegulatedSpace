// What the letters of this account are connected to. Windows keeps that itself, so the server is not asked and nobody waits.
using System;
using System.Collections.Generic;
using System.Text;
using Microsoft.Win32;

namespace RegulatedSpace
{
    public static class NetLetters
    {
        /// <summary>null = the path is not on a network disk.</summary>
        public static NetPlace PlaceOf(string path) { return NetPlace.Of(path, Address); }

        /// <summary>„N” → `\\server\folder`; "" = a network disk of which Windows does not say more; null = not a network disk.</summary>
        public static string Address(string letter)
        {
            if (Native.GetDriveType(letter + ":\\") != Native.DRIVE_REMOTE) return null;
            StringBuilder sb = new StringBuilder(1024);
            int size = sb.Capacity;
            if (Native.WNetGetConnection(letter + ":", sb, ref size) == 0 && sb.Length > 2) return sb.ToString().TrimEnd('\\');
            // `subst N: \\server\folder` is no connection of its own.
            const string unc = "\\??\\UNC\\";
            string device = Volumes.Device(letter);
            return device != null && device.StartsWith(unc, StringComparison.OrdinalIgnoreCase) ? "\\\\" + device.Substring(unc.Length).TrimEnd('\\') : "";
        }

        /// <summary>The folder of this computer that is shared under this name; null = Windows does not say.</summary>
        public static string FolderOf(string name)
        {
            // The shares Windows makes for administrators are not on its list.
            if (name.Length == 2 && name[1] == '$') return name.Substring(0, 1).ToUpperInvariant() + ":\\";
            try
            {
                using (RegistryKey machine = RegistryKey.OpenBaseKey(RegistryHive.LocalMachine, RegistryView.Registry64))
                using (RegistryKey shares = machine.OpenSubKey("SYSTEM\\CurrentControlSet\\Services\\LanmanServer\\Shares"))
                {
                    string[] facts = shares == null ? null : shares.GetValue(name) as string[];
                    if (facts != null) foreach (string f in facts) if (f.StartsWith("Path=", StringComparison.OrdinalIgnoreCase) && f.Length > 7) return f.Substring(5);
                }
            }
            catch (System.Security.SecurityException e) { Log.Warn("udziały tego komputera: " + e.Message); }
            catch (UnauthorizedAccessException e) { Log.Warn("udziały tego komputera: " + e.Message); }
            catch (System.IO.IOException e) { Log.Warn("udziały tego komputera: " + e.Message); }
            return null;
        }

        /// <summary>Every network letter of this account, by its root.</summary>
        public static List<NetPlace> All()
        {
            List<NetPlace> all = new List<NetPlace>();
            uint mask = Native.GetLogicalDrives();
            for (int i = 0; i < 26; i++)
            {
                NetPlace p = (mask & (1u << i)) == 0 ? null : PlaceOf((char)('A' + i) + ":\\");
                if (p != null) all.Add(p);
            }
            return all;
        }
    }
}
