// The disks the program can scan: internal ones and the network letters of this account (D11). Only a process on the user's
// ordinary account sees the latter.
using System;
using System.Collections.Generic;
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
            uint mask = Native.GetLogicalDrives();
            for (int i = 0; i < 26; i++)
            {
                if ((mask & (1u << i)) == 0) continue;
                Asked a = new Asked();
                a.Letter = ((char)('A' + i)).ToString();
                int type = Native.GetDriveType(a.Letter + ":\\");
                if (type != Native.DRIVE_FIXED && type != Native.DRIVE_REMOTE) continue;
                a.Network = type == Native.DRIVE_REMOTE;
                a.Thread = new Thread(delegate() { Ask(a); });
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
                    else silent.Add(Silent(a.Letter + ":\\", network ? "Dysk sieciowy nie odpowiada." : "Dysk nie odpowiada albo jest zablokowany."));
                }
            r.Set("volumes", volumes);
            // Beside the contract: a disk left out has to be seen somewhere.
            r.Set("silent", silent);
        }

        static void Ask(Asked a)
        {
            try
            {
                if (!a.Network && (!Volumes.RealDisk(Volumes.Device(a.Letter)) || Volumes.Pluggable(a.Letter))) { a.NotOurs = true; return; }
                VolumeFacts v = Volumes.Read(a.Letter + ":\\");
                if (v != null) a.Row = Row(a.Letter, v, a.Network, a.Network && v.Label.Length == 0 ? Remote(a.Letter) : v.Label);
            }
            catch (Exception e) { Log.Warn("dysk " + a.Letter + ": " + e.Message); }
        }

        static JObj Silent(string path, string why) { return new JObj().Set("path", path).Set("detail", why); }

        static string Remote(string letter)
        {
            StringBuilder sb = new StringBuilder(1024);
            int size = sb.Capacity;
            return Native.WNetGetConnection(letter + ":", sb, ref size) == 0 ? sb.ToString() : "";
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
