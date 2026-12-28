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
        /// <summary>A server that is away can hold a question for a minute: then the letter is reported as not answering.</summary>
        const int NetworkMs = 8000;

        public static void Fill(JObj r)
        {
            List<object> volumes = new List<object>(), silent = new List<object>();
            List<Thread> asked = new List<Thread>();
            Dictionary<string, JObj> answers = new Dictionary<string, JObj>();
            List<string> network = new List<string>();
            uint mask = Native.GetLogicalDrives();
            for (int i = 0; i < 26; i++)
            {
                if ((mask & (1u << i)) == 0) continue;
                string letter = ((char)('A' + i)).ToString();
                int type = Native.GetDriveType(letter + ":\\");
                if (type == Native.DRIVE_FIXED)
                {
                    if (!Volumes.RealDisk(Volumes.Device(letter)) || Volumes.Pluggable(letter)) continue;
                    VolumeFacts v = Volumes.Read(letter + ":\\");
                    if (v == null) silent.Add(Silent(letter + ":\\", "Dysk nie odpowiada albo jest zablokowany."));
                    else volumes.Add(Row(letter, v, false, v.Label));
                }
                else if (type == Native.DRIVE_REMOTE)
                {
                    network.Add(letter);
                    Thread t = new Thread(delegate()
                    {
                        VolumeFacts v = Volumes.Read(letter + ":\\");
                        if (v == null) return;
                        JObj row = Row(letter, v, true, v.Label.Length > 0 ? v.Label : Remote(letter));
                        lock (answers) answers[letter] = row;
                    });
                    t.IsBackground = true;
                    t.Start();
                    asked.Add(t);
                }
            }
            DateTime until = DateTime.UtcNow.AddMilliseconds(NetworkMs);
            foreach (Thread t in asked) t.Join((int)Math.Max(0, (until - DateTime.UtcNow).TotalMilliseconds));
            foreach (string letter in network)
            {
                JObj row;
                lock (answers) answers.TryGetValue(letter, out row);
                if (row != null) volumes.Add(row);
                else silent.Add(Silent(letter + ":\\", "Dysk sieciowy nie odpowiada."));
            }
            r.Set("volumes", volumes);
            // Beside the contract: a disk left out has to be seen somewhere.
            r.Set("silent", silent);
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
            return new JObj().Set("letter", letter).Set("path", letter + ":\\").Set("label", label).Set("fs", v.Fs).Set("serial", v.Serial)
                .Set("clusterBytes", v.ClusterBytes).Set("totalBytes", v.TotalBytes).Set("kind", network ? "network" : "internal")
                .Set("system", string.Equals(letter + ":", Places.SystemDrive, StringComparison.OrdinalIgnoreCase))
                .Set("usedBytes", v.UsedBytes).Set("freeBytes", v.FreeBytes).Set("method", !network && v.Fs == "NTFS" ? "mft" : "walk");
        }
    }
}
