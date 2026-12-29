// What the letters of this account are connected to. Windows keeps that itself, so the server is not asked and nobody waits.
using System;
using System.Collections.Generic;
using System.Text;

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
            if (Native.WNetGetConnection(letter + ":", sb, ref size) == 0 && sb.Length > 2) return sb.ToString();
            // `subst N: \\server\folder` is no connection of its own.
            const string unc = "\\??\\UNC\\";
            string device = Volumes.Device(letter);
            return device != null && device.StartsWith(unc, StringComparison.OrdinalIgnoreCase) ? "\\\\" + device.Substring(unc.Length) : "";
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
