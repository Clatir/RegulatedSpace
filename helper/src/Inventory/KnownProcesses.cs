// What does not change as long as a process lives (its file, whose it is, whether it may be ended), read once for each: a
// sample comes every few seconds and may not itself be what slows the computer down.
using System;
using System.Collections.Generic;
using System.ComponentModel;
using System.Runtime.InteropServices;
using System.Text;

namespace RegulatedSpace
{
    public sealed class KnownProcess
    {
        public long Born;
        /// <summary>
        /// Not the last word: looked at right after its birth, it may yet turn out to be a service or a part Windows cannot do
        /// without, and a file nobody could read may be free the next time.
        /// </summary>
        public bool Early;
        /// <summary>Whether this account has the right to end it; null = the answer did not hang on it.</summary>
        public bool? Allowed;
        /// <summary>This account could not read its file, so nobody here knows whether it is security; stays true where the service has the last word.</summary>
        public bool Unread;
        public string Program, Title, Service;
        public Maker Maker;
        public Guarded Guard;
        public ProcessAnswer Answer;
    }

    public static class KnownProcesses
    {
        const int SystemProcessIdInformation = 88;
        const uint LengthMismatch = 0xC0000004;
        const long EarlyTime = 10 * TimeSpan.TicksPerSecond;

        /// <summary>SYSTEM_PROCESS_ID_INFORMATION: the number of a process and a UNICODE_STRING for the name of its file.</summary>
        [StructLayout(LayoutKind.Sequential)]
        struct ImageOf
        {
            public IntPtr Pid;
            public ushort Length, Room;
            public IntPtr Name;
        }

        [DllImport("ntdll.dll")]
        static extern uint NtQuerySystemInformation(int what, ref ImageOf image, int size, IntPtr needed);

        static readonly object Gate = new object();
        static readonly Dictionary<long, KnownProcess> Known = new Dictionary<long, KnownProcess>();

        /// <summary>What is known of every process of the table; the new ones are looked at, the gone and the uncertain ones forgotten.</summary>
        public static Dictionary<long, KnownProcess> Of(Dictionary<long, ProcessState> all)
        {
            lock (Gate)
            {
                List<long> gone = new List<long>();
                Dictionary<long, KnownProcess> early = new Dictionary<long, KnownProcess>();
                foreach (KeyValuePair<long, KnownProcess> k in Known)
                {
                    ProcessState p;
                    bool there = all.TryGetValue(k.Key, out p) && p.Created == k.Value.Born;
                    if (there && k.Value.Early) early[k.Key] = k.Value;
                    if (!there || k.Value.Early) gone.Add(k.Key);
                }
                foreach (long pid in gone) Known.Remove(pid);
                if (Known.Count < all.Count)
                {
                    // One program is often a dozen processes.
                    Dictionary<string, KnownProcess> files = new Dictionary<string, KnownProcess>(StringComparer.OrdinalIgnoreCase);
                    foreach (KnownProcess k in Known.Values) if (k.Program != null) files[k.Program] = k;
                    List<ServiceNow> services = ServiceTable.All();
                    long window = Window(all);
                    foreach (ProcessState p in all.Values)
                    {
                        if (Known.ContainsKey(p.Pid)) continue;
                        KnownProcess before;
                        early.TryGetValue(p.Pid, out before);
                        KnownProcess k = Look(p, services, files, window, before);
                        Known[p.Pid] = k;
                        if (k.Program != null) files[k.Program] = k;
                    }
                }
                return new Dictionary<long, KnownProcess>(Known);
            }
        }

        /// <summary>One process as it is now, for a command about it.</summary>
        public static KnownProcess Fresh(ProcessState p, Dictionary<long, ProcessState> all)
        {
            return Look(p, ServiceTable.All(), new Dictionary<string, KnownProcess>(), Window(all), null);
        }

        /// <summary>The program that started this one and reads its answers; 0 = it is gone.</summary>
        static long Window(Dictionary<long, ProcessState> all)
        {
            ProcessState me, above;
            return all.TryGetValue(Native.GetCurrentProcessId(), out me) && all.TryGetValue(me.Parent, out above) && above.Created <= me.Created ? above.Pid : 0;
        }

        /// <summary>`before`: the same process, looked at too early.</summary>
        static KnownProcess Look(ProcessState p, List<ServiceNow> services, Dictionary<string, KnownProcess> files, long window, KnownProcess before)
        {
            KnownProcess k = new KnownProcess(), same = null;
            k.Born = p.Created;
            k.Early = DateTime.UtcNow.ToFileTimeUtc() - p.Created < EarlyTime;
            string package = null;
            bool denied, critical = false, shielded = false;
            using (HeldProcess h = p.Pid == 4 ? null : HeldProcess.ToLook(p.Pid, out denied))
            {
                // Its number may belong to another process by now: then nothing is known, and the next sample has the new one.
                if (h != null && h.Born == p.Created)
                {
                    k.Program = h.Program;
                    package = h.Package;
                    critical = h.Critical;
                    shielded = h.Shielded;
                }
            }
            if (k.Program == null && p.Pid != 4) k.Program = ImageName(p.Pid);
            if (k.Program != null) files.TryGetValue(k.Program, out same);
            k.Title = same != null ? same.Title : ProgramFile.Title(k.Program);
            k.Maker = same != null ? same.Maker : ProgramFile.MakerOf(k.Program);

            ProcessFacts f = new ProcessFacts();
            f.Pid = p.Pid;
            f.Name = p.Name;
            f.Program = k.Program;
            f.Windows = Places.Windows;
            f.Session = p.Session;
            f.Ours = p.Pid == Native.GetCurrentProcessId() || p.Pid == window;
            f.Critical = critical;
            f.Shielded = shielded;
            ProcessLook.Whose(f, k.Maker, package);
            k.Guard = f.Guard;
            k.Unread = k.Guard != null && k.Guard.IsUnknown;
            f.Allowed = true;
            f.JudgedAgain = true;
            List<ServiceNow> own = services.FindAll(delegate(ServiceNow s) { return s.Pid == p.Pid; });
            foreach (ServiceNow s in own) f.Services.Add(s.Name);
            if (own.Count == 1 && !own[0].Copy && !string.Equals(p.Name, "svchost.exe", StringComparison.OrdinalIgnoreCase)) k.Service = "service:" + own[0].Key;
            k.Answer = ProcessRules.Judge(f);
            // The right to end it is asked for only where the answer hangs on it, and once: programs that guard themselves count such questions.
            if (k.Answer.Endable == ProcessAnswer.Yes || k.Answer.Code == Codes.Busy)
            {
                k.Allowed = before != null && before.Allowed != null ? before.Allowed : MayEnd(p);
                f.Allowed = k.Allowed.Value;
                k.Answer = ProcessRules.Judge(f);
                // Then it is for the service to read that file, and to say what it is.
                if (!f.Allowed && k.Unread) k.Guard = null;
            }
            // Another program may hold the file only for a moment.
            if (k.Unread) k.Early = true;
            return k;
        }

        static bool MayEnd(ProcessState p)
        {
            bool denied;
            using (HeldProcess h = HeldProcess.ToEnd(p.Pid, out denied)) return h != null || !denied;
        }

        /// <summary>The file of a process this account may not open. Windows tells it by the name of its disk, not by the letter.</summary>
        public static string ImageName(long pid)
        {
            int room = 1024;
            while (true)
            {
                IntPtr b = Marshal.AllocHGlobal(room);
                try
                {
                    ImageOf i = new ImageOf();
                    i.Pid = new IntPtr(pid);
                    i.Room = (ushort)room;
                    i.Name = b;
                    uint status = NtQuerySystemInformation(SystemProcessIdInformation, ref i, Marshal.SizeOf(typeof(ImageOf)), IntPtr.Zero);
                    if (status == LengthMismatch && room < 32768) { room *= 4; continue; }
                    return status != 0 || i.Length == 0 ? null : ProgramFile.Long(WithLetter(Marshal.PtrToStringUni(b, i.Length / 2)));
                }
                finally { Marshal.FreeHGlobal(b); }
            }
        }

        static string WithLetter(string path)
        {
            const string Network = "\\Device\\Mup\\";
            if (path.StartsWith(Network, StringComparison.OrdinalIgnoreCase))
            {
                string there = path.Substring(Network.Length);
                // „;LanmanRedirector\;Z:…\server\share” when it was reached through a letter.
                while (there.StartsWith(";", StringComparison.Ordinal) && there.IndexOf('\\') > 0) there = there.Substring(there.IndexOf('\\') + 1);
                return "\\\\" + there;
            }
            uint letters = Native.GetLogicalDrives();
            for (int i = 0; i < 26; i++)
            {
                if ((letters & (1u << i)) == 0) continue;
                char[] target = new char[1024];
                string letter = (char)('A' + i) + ":";
                if (Native.QueryDosDevice(letter, target, (uint)target.Length) == 0) continue;
                string device = new string(target, 0, Array.IndexOf(target, '\0'));
                if (device.Length > 0 && path.StartsWith(device + "\\", StringComparison.OrdinalIgnoreCase)) return letter + path.Substring(device.Length);
            }
            return null;
        }
    }
}
