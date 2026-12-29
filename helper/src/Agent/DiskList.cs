// The disks the program can scan: internal ones and the network letters of this account (D11). Only a process on the user's
// ordinary account sees the latter.
using System;
using System.Collections.Generic;
using System.Runtime.InteropServices;
using System.Text;
using System.Threading;

namespace RegulatedSpace
{
    public static class DiskList
    {
        /// <summary>A server that is away can hold a question for a minute, a failing disk for as long: then the letter is
        /// reported as not answering and the others are still there. A disk that slept needs some ten seconds to turn.</summary>
        const int NetworkMs = 8000, DiskMs = 20000;

        sealed class Asked
        {
            public string Letter;
            public bool Network;
            public Thread Thread;
            /// <summary>Set by the thread: the row, null = no answer.</summary>
            public JObj Row;
            /// <summary>A stick, a card or a letter that only stands for a folder.</summary>
            public bool NotOurs;
        }

        public static void Fill(JObj r)
        {
            List<Asked> asked = new List<Asked>();
            OwnServer own = Own();
            uint mask = Native.GetLogicalDrives();
            for (int i = 0; i < 26; i++)
            {
                if ((mask & (1u << i)) == 0) continue;
                Asked a = new Asked();
                a.Letter = ((char)('A' + i)).ToString();
                int type = Native.GetDriveType(a.Letter + ":\\");
                if (type != Native.DRIVE_FIXED && type != Native.DRIVE_REMOTE) continue;
                a.Network = type == Native.DRIVE_REMOTE;
                a.Thread = new Thread(delegate() { Ask(a, own); });
                a.Thread.IsBackground = true;
                a.Thread.Start();
                asked.Add(a);
            }
            DateTime from = DateTime.UtcNow;
            List<object> volumes = new List<object>(), silent = new List<object>();
            // The disks of this computer first.
            foreach (bool network in new[] { false, true })
                foreach (Asked a in asked)
                {
                    if (a.Network != network) continue;
                    bool ended = a.Thread.Join((int)Math.Max(0, (from.AddMilliseconds(network ? NetworkMs : DiskMs) - DateTime.UtcNow).TotalMilliseconds));
                    if (ended && a.NotOurs) continue;
                    if (ended && a.Row != null) volumes.Add(a.Row);
                    else silent.Add(Address(Silent(a.Letter + ":\\", network ? "Dysk sieciowy nie odpowiada." : "Dysk nie odpowiada albo jest zablokowany."), a, own));
                }
            r.Set("volumes", volumes);
            // Beside the contract: a disk left out has to be seen somewhere.
            r.Set("silent", silent);
        }

        static void Ask(Asked a, OwnServer own)
        {
            try
            {
                if (!a.Network && (!Volumes.RealDisk(Volumes.Device(a.Letter)) || Volumes.Pluggable(a.Letter))) { a.NotOurs = true; return; }
                VolumeFacts v = Volumes.Read(a.Letter + ":\\");
                if (v != null) a.Row = Address(Row(a.Letter, v, a.Network, a.Network && v.Label.Length == 0 ? Share(a.Letter) : v.Label), a, own);
            }
            catch (Exception e) { Log.Warn("dysk " + a.Letter + ": " + e.Message); }
        }

        static JObj Silent(string path, string why) { return new JObj().Set("path", path).Set("detail", why); }

        /// <summary>DnsHostname, DnsDomain, DnsFullyQualified of COMPUTER_NAME_FORMAT.</summary>
        const int HostName = 1, DomainName = 2, FullName = 3;

        [DllImport("kernel32.dll", SetLastError = true, CharSet = CharSet.Unicode)]
        static extern bool GetComputerNameEx(int which, StringBuilder name, ref uint size);
        [DllImport("iphlpapi.dll")]
        static extern int GetUnicastIpAddressTable(ushort family, out IntPtr table);
        [DllImport("iphlpapi.dll")]
        static extern void FreeMibTable(IntPtr table);

        static string Name(int which)
        {
            StringBuilder sb = new StringBuilder(1024);
            uint size = (uint)sb.Capacity;
            return GetComputerNameEx(which, sb, ref size) ? sb.ToString() : "";
        }

        public static OwnServer Own()
        {
            return new OwnServer(new[] { Environment.MachineName, Name(HostName), Name(FullName) }, Name(DomainName), Addresses());
        }

        /// <summary>The folder of this computer that this network place shows; null = it is of another computer, or nobody knows.</summary>
        public static string OwnFolder(NetPlace p, OwnServer own)
        {
            if (p == null || p.Share.Length == 0 || own.Is(p.Share) != true) return null;
            string folder = NetLetters.FolderOf(p.Share.Substring(p.Share.LastIndexOf('\\') + 1)), below = p.Address.Substring(p.Share.Length);
            return folder == null || below.Length == 0 ? folder : folder.TrimEnd('\\') + below;
        }

        /// <summary>The addresses of the network cards of this computer, from Windows' own table; null = it does not give them.</summary>
        static List<byte[]> Addresses()
        {
            const int row = 80, first = 8, v4 = 2, v6 = 23;
            IntPtr table;
            if (GetUnicastIpAddressTable(0, out table) != 0) return null;
            try
            {
                List<byte[]> all = new List<byte[]>();
                int count = Marshal.ReadInt32(table);
                for (int i = 0; i < count; i++)
                {
                    IntPtr at = IntPtr.Add(table, first + i * row);
                    short family = Marshal.ReadInt16(at);
                    if (family != v4 && family != v6) continue;
                    byte[] b = new byte[family == v4 ? 4 : 16];
                    Marshal.Copy(IntPtr.Add(at, family == v4 ? 4 : 8), b, 0, b.Length);
                    all.Add(b);
                }
                return all;
            }
            finally { FreeMibTable(table); }
        }

        /// <summary>"" = Windows does not say, or the letter has just gone.</summary>
        static string Share(string letter) { return NetLetters.Address(letter) ?? ""; }

        static JObj Address(JObj row, Asked a, OwnServer own)
        {
            if (!a.Network) return row;
            string share = Share(a.Letter);
            return row.Set("share", share.Length == 0 ? null : share).Set("own", own.Is(share)).Set("ownFolder", OwnFolder(NetLetters.PlaceOf(a.Letter + ":\\"), own));
        }

        static JObj Row(string letter, VolumeFacts v, bool network, string label)
        {
            // Two partitions of one drive are read one after the other: at once they would only slow each other down.
            List<object> drives = new List<object>();
            if (!network) foreach (int n in Volumes.Drives(letter)) drives.Add((long)n);
            return new JObj().Set("letter", letter).Set("path", letter + ":\\").Set("label", label).Set("fs", v.Fs).Set("serial", v.Serial)
                .Set("clusterBytes", v.ClusterBytes).Set("totalBytes", v.TotalBytes).Set("kind", network ? "network" : "internal")
                .Set("system", string.Equals(letter + ":", Places.SystemDrive, StringComparison.OrdinalIgnoreCase))
                .Set("usedBytes", v.UsedBytes).Set("freeBytes", v.FreeBytes).Set("method", !network && v.Fs == "NTFS" ? "mft" : "walk").Set("drives", drives);
        }
    }
}
