// app.list, app.close, app.kill: whether the owner of files to be cleaned is open right now, and closing it when the user says
// so. Only the names of the closed list below; whom this account may not end, Windows does not let it end.
using System;
using System.Collections.Generic;
using System.ComponentModel;
using System.Runtime.InteropServices;
using System.Text;

namespace RegulatedSpace
{
    public static class OpenPrograms
    {
        /// <summary>The owners of the catalog (src/shared/catalog, checked by a test). Without „.exe”.</summary>
        static readonly string[] Owners =
        {
            "Adobe Premiere Pro", "AfterFX", "Adobe Media Encoder", "Adobe Audition", "Discord", "EpicGamesLauncher", "Spotify", "chrome", "msedge",
            "brave", "opera", "firefox", "ms-teams", "steam", "steamwebhelper"
        };

        /// <summary>A part of Windows that works in the background: it is only waited for.</summary>
        static readonly string[] OfWindows = { "TiWorker" };

        const uint WM_CLOSE = 0x0010, GW_OWNER = 4, PROCESS_TERMINATE = 1;

        delegate bool WindowVisitor(IntPtr window, IntPtr data);

        [DllImport("user32.dll")]
        static extern bool EnumWindows(WindowVisitor visit, IntPtr data);
        [DllImport("user32.dll")]
        static extern bool IsWindowVisible(IntPtr window);
        [DllImport("user32.dll")]
        static extern IntPtr GetWindow(IntPtr window, uint relation);
        [DllImport("user32.dll")]
        static extern uint GetWindowThreadProcessId(IntPtr window, out uint pid);
        [DllImport("user32.dll", CharSet = CharSet.Unicode)]
        static extern int GetWindowText(IntPtr window, StringBuilder text, int size);
        [DllImport("user32.dll", SetLastError = true)]
        static extern bool PostMessage(IntPtr window, uint message, IntPtr w, IntPtr l);
        [DllImport("kernel32.dll", SetLastError = true)]
        static extern bool TerminateProcess(IntPtr process, uint code);

        static readonly object Gate = new object();
        /// <summary>What the window has been shown: number → the time the process was born. A number is used again after a process ends.</summary>
        static readonly Dictionary<long, long> Told = new Dictionary<long, long>();

        static bool Among(string[] list, string name) { return Array.Exists(list, delegate(string o) { return string.Equals(o, name, StringComparison.OrdinalIgnoreCase); }); }

        static string Bare(string name) { return name.EndsWith(".exe", StringComparison.OrdinalIgnoreCase) ? name.Substring(0, name.Length - 4) : name; }

        static string Text(long time) { return time.ToString(System.Globalization.CultureInfo.InvariantCulture); }

        static uint Session(long pid)
        {
            uint s;
            return Native.ProcessIdToSessionId((uint)pid, out s) ? s : uint.MaxValue;
        }

        /// <summary>The windows a user can see and close, by process.</summary>
        static Dictionary<long, List<IntPtr>> Windows()
        {
            Dictionary<long, List<IntPtr>> r = new Dictionary<long, List<IntPtr>>();
            EnumWindows(delegate(IntPtr w, IntPtr data)
            {
                uint pid;
                if (!IsWindowVisible(w) || GetWindow(w, GW_OWNER) != IntPtr.Zero || GetWindowThreadProcessId(w, out pid) == 0) return true;
                List<IntPtr> list;
                if (!r.TryGetValue(pid, out list)) r[pid] = list = new List<IntPtr>();
                list.Add(w);
                return true;
            }, IntPtr.Zero);
            return r;
        }

        static string Title(List<IntPtr> windows)
        {
            foreach (IntPtr w in windows)
            {
                StringBuilder sb = new StringBuilder(512);
                if (GetWindowText(w, sb, sb.Capacity) > 0) return sb.ToString();
            }
            return null;
        }

        public static void List(JObj r, List<object> names)
        {
            if (names == null) throw new Refusal(Codes.Argument, "Brakuje nazw programów.");
            List<string> wanted = new List<string>();
            foreach (object n in names)
            {
                string name = n as string;
                if (name == null || !(Among(Owners, name) || Among(OfWindows, name))) throw new Refusal(Codes.Argument, "Tego programu nie ma na liście sprawdzanych.");
                wanted.Add(name);
            }
            Dictionary<long, ProcessState> all = ProcessTable.Read();
            Dictionary<long, List<IntPtr>> windows = Windows();
            uint mine = Session(Native.GetCurrentProcessId());
            List<object> apps = new List<object>();
            lock (Gate)
            {
                foreach (ProcessState p in all.Values)
                {
                    string name = Bare(p.Name);
                    if (!wanted.Exists(delegate(string w) { return string.Equals(w, name, StringComparison.OrdinalIgnoreCase); })) continue;
                    bool ofWindows = Among(OfWindows, name);
                    if (!ofWindows && Session(p.Pid) != mine) continue;
                    // A browser is a dozen processes under one: the one above them stands for the program.
                    ProcessState above;
                    if (all.TryGetValue(p.Parent, out above) && above.Created <= p.Created && string.Equals(above.Name, p.Name, StringComparison.OrdinalIgnoreCase)) continue;
                    List<IntPtr> own;
                    string title = windows.TryGetValue(p.Pid, out own) ? Title(own) : null;
                    bool guarded = ofWindows || Guarded.Find(null, ProcessTable.PathOf(p.Pid) ?? p.Name, null, null) != null;
                    Told[p.Pid] = p.Created;
                    // The time of birth as text: a number of this size loses its end in the window.
                    apps.Add(new JObj().Set("pid", p.Pid).Set("born", Text(p.Created)).Set("name", name).Set("title", title).Set("windows", own == null ? 0 : own.Count).Set("guarded", guarded));
                }
            }
            r.Set("apps", apps);
            // Whose bin the cleaning may empty.
            using (System.Security.Principal.WindowsIdentity me = System.Security.Principal.WindowsIdentity.GetCurrent()) r.Set("account", me.User.Value);
        }

        /// <summary>The process the window asks about, still the same one, of this user and allowed to be closed.</summary>
        static ProcessState Need(long pid, string born)
        {
            long told;
            lock (Gate) if (!Told.TryGetValue(pid, out told)) throw new Refusal(Codes.Missing, "Tego programu nie ma na liście otwartych.");
            ProcessState p;
            // Asked by its birth too: another program of the list may have its number by now, and the window meant the first one.
            if (Text(told) != born || !ProcessTable.Read().TryGetValue(pid, out p) || p.Created != told) throw new Refusal(Codes.Missing, "Ten program jest już zamknięty.");
            if (!Among(Owners, Bare(p.Name)) || Session(pid) != Session(Native.GetCurrentProcessId()) || Guarded.Find(null, ProcessTable.PathOf(pid) ?? p.Name, null, null) != null)
                throw new Refusal(Codes.Refused, "Tego programu RegulatedSpace nie zamyka.");
            return p;
        }

        /// <summary>The same as the X of every window it has: the program may ask about unsaved work, or only hide beside the clock.</summary>
        public static void Close(long pid, string born)
        {
            Need(pid, born);
            List<IntPtr> own;
            if (!Windows().TryGetValue(pid, out own)) throw new Refusal(Codes.Missing, "Ten program nie ma teraz okna, więc nie da się go poprosić o zamknięcie.");
            foreach (IntPtr w in own) if (!PostMessage(w, WM_CLOSE, IntPtr.Zero, IntPtr.Zero)) throw new Refusal(Codes.Failed, "Windows nie przekazał prośby o zamknięcie: " + new Win32Exception().Message);
        }

        public static void Kill(long pid, string born)
        {
            ProcessState root = Need(pid, born);
            // The ones below would outlive it and go on holding the files.
            List<ProcessState> all = new List<ProcessState>();
            foreach (ProcessState p in ProcessTable.Read().Values)
                if (p.Pid == pid || p.Parent == pid && p.Created >= root.Created && string.Equals(p.Name, root.Name, StringComparison.OrdinalIgnoreCase)) all.Add(p);
            foreach (ProcessState p in all)
            {
                IntPtr h = Native.OpenProcess(PROCESS_TERMINATE | 0x1000, false, (uint)p.Pid);
                if (h == IntPtr.Zero)
                {
                    if (p.Pid != pid) continue;
                    throw new Refusal(Codes.Failed, "Windows nie pozwolił zamknąć tego programu: " + new Win32Exception().Message);
                }
                try
                {
                    // The number may have passed to another process between the table and now.
                    if (Born(h) != p.Created) continue;
                    if (!TerminateProcess(h, 1) && p.Pid == pid) throw new Refusal(Codes.Failed, "Windows nie zamknął tego programu: " + new Win32Exception().Message);
                }
                finally { Native.CloseHandle(h); }
            }
        }

        [DllImport("kernel32.dll", SetLastError = true)]
        static extern bool GetProcessTimes(IntPtr process, out long created, out long ended, out long kernel, out long user);

        static long Born(IntPtr process)
        {
            long created, a, b, c;
            return GetProcessTimes(process, out created, out a, out b, out c) ? created : 0;
        }
    }
}
