// app.list, app.close, app.kill: whether the owner of files to be cleaned is open right now, and closing it when the user says
// so. Only the names of the closed list below; whom this account may not end, Windows does not let it end.
using System;
using System.Collections.Generic;
using System.ComponentModel;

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

        static readonly object Gate = new object();
        /// <summary>What the window has been shown: number → the time the process was born. A number is used again after a process ends.</summary>
        static readonly Dictionary<long, long> Told = new Dictionary<long, long>();

        static bool Among(string[] list, string name) { return Array.Exists(list, delegate(string o) { return string.Equals(o, name, StringComparison.OrdinalIgnoreCase); }); }

        static string Bare(string name) { return name.EndsWith(".exe", StringComparison.OrdinalIgnoreCase) ? name.Substring(0, name.Length - 4) : name; }

        static uint Session(long pid)
        {
            uint s;
            return Native.ProcessIdToSessionId((uint)pid, out s) ? s : uint.MaxValue;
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
            Dictionary<long, List<IntPtr>> windows = ProgramWindows.All();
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
                    string title = windows.TryGetValue(p.Pid, out own) ? ProgramWindows.Title(own) : null;
                    bool guarded = ofWindows || Guarded.Find(null, ProcessTable.PathOf(p.Pid) ?? p.Name, null, Maker.Nobody) != null;
                    Told[p.Pid] = p.Created;
                    apps.Add(new JObj().Set("pid", p.Pid).Set("born", HeldProcess.Text(p.Created)).Set("name", name).Set("title", title).Set("windows", own == null ? 0 : own.Count).Set("guarded", guarded));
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
            if (HeldProcess.Text(told) != born || !ProcessTable.Read().TryGetValue(pid, out p) || p.Created != told) throw new Refusal(Codes.Missing, "Ten program jest już zamknięty.");
            if (!Among(Owners, Bare(p.Name)) || Session(pid) != Session(Native.GetCurrentProcessId()) || Guarded.Find(null, ProcessTable.PathOf(pid) ?? p.Name, null, Maker.Nobody) != null)
                throw new Refusal(Codes.Refused, "Tego programu RegulatedSpace nie zamyka.");
            return p;
        }

        public static void Close(long pid, string born)
        {
            Need(pid, born);
            ProgramWindows.AskToClose(pid);
        }

        public static void Kill(long pid, string born)
        {
            ProcessState root = Need(pid, born);
            // The ones below would outlive it and go on holding the files.
            foreach (ProcessState p in ProcessTable.Read().Values)
            {
                bool first = p.Pid == pid;
                if (!first && (p.Parent != pid || p.Created < root.Created || !string.Equals(p.Name, root.Name, StringComparison.OrdinalIgnoreCase))) continue;
                bool denied;
                using (HeldProcess h = HeldProcess.ToEnd(p.Pid, out denied))
                {
                    if (h == null && first && denied) throw new Refusal(Codes.Failed, "Windows nie pozwolił zamknąć tego programu.");
                    // The number may have passed to another process between the table and now.
                    if (h == null || h.Born != p.Created) continue;
                    try { h.End(0); }
                    catch (Win32Exception e) { if (first) throw new Refusal(Codes.Failed, "Windows nie zamknął tego programu: " + e.Message); }
                }
            }
        }
    }
}
