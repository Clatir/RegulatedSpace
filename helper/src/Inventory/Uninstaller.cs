// programs.uninstall (D28): starts the uninstaller of a program from the entry the agent has just read itself, never from what
// the window sends, waits for all the programs it opens and says whether the entry is gone. The register is not touched (D29).
using System;
using System.Collections.Generic;
using System.Text.RegularExpressions;
using System.Threading;

namespace RegulatedSpace
{
    public static class Uninstaller
    {
        const int StepMs = 400, QuietMs = 2500;
        static readonly TimeSpan Longest = TimeSpan.FromHours(1);
        static readonly Regex Msi = new Regex("^\"?(?:.*\\\\)?msiexec(?:\\.exe)?\"?\\s+/[ix]\\s*(\\{[0-9a-f-]{36}\\})", RegexOptions.IgnoreCase | RegexOptions.CultureInvariant);
        static readonly Regex NoWindow = new Regex("(?:^|\\s)(?:/s|/silent|/verysilent|/quiet|/passive|/uninstall|/q[nb]?[-!+]*|--?s|--?silent|--?quiet|--?(?:force-)?uninstall\\S*)(?=\\s|$)", RegexOptions.IgnoreCase | RegexOptions.CultureInvariant);
        static int busy;

        /// <summary>May take the program away without a question of its own: the window has to ask instead.</summary>
        public static bool Quiet(Installed p)
        {
            return p.Id.StartsWith("store:", StringComparison.Ordinal) || (!Msi.IsMatch(p.Uninstall) && NoWindow.IsMatch(p.Uninstall));
        }

        public static void Run(JObj r, string id)
        {
            if (Interlocked.Exchange(ref busy, 1) == 1) throw new Refusal(Codes.Busy, "Trwa odinstalowanie innego programu. Zakończ je i spróbuj ponownie.");
            try
            {
                Installed p = Find(id);
                if (p == null) throw new Refusal(Codes.Missing, "Tego programu już nie ma na liście zainstalowanych.");
                if (p.Uninstall == null) throw new Refusal(Codes.Missing, "Ten program nie podaje, jak go odinstalować. Zrób to w jego własnym oknie.");
                DateTime from = DateTime.UtcNow;
                bool launcher = p.Uninstall.IndexOf("steam://", StringComparison.OrdinalIgnoreCase) >= 0;
                long pid = Start(p);
                // Steam goes on running afterwards, and asks in its own window.
                if (!launcher && pid > 0) Wait(pid, from);
                r.Set("gone", Find(id) == null).Set("launcher", launcher);
            }
            finally { Interlocked.Exchange(ref busy, 0); }
        }

        static Installed Find(string id)
        {
            return ProgramList.Read(new List<object>()).Find(delegate(Installed p) { return string.Equals(p.Id, id, StringComparison.Ordinal); });
        }

        static long Start(Installed p)
        {
            if (p.Id.StartsWith("store:", StringComparison.Ordinal)) return UserPrograms.RemovePackage(p.Uninstall);
            // An entry of Windows Installer often says /I, which opens „Change”; Windows' own list turns it into a removal too.
            Match m = Msi.Match(p.Uninstall);
            if (m.Success) return UserPrograms.UninstallMsi(m.Groups[1].Value);
            string file = ProgramFile.Of(p.Uninstall);
            if (file == null) throw new Refusal(Codes.Missing, "Nie ma pliku, który odinstalowuje ten program. Zainstaluj go jeszcze raz i wtedy odinstaluj.");
            return UserPrograms.Uninstall(file, Arguments(p.Uninstall, file));
        }

        /// <summary>What follows the program in its command line.</summary>
        public static string Arguments(string command, string file)
        {
            string c = Environment.ExpandEnvironmentVariables(command.Trim());
            if (c[0] == '"') return c.Substring(c.IndexOf('"', 1) + 1).Trim();
            // Unquoted, with spaces in the path: the same steps as ProgramFile.Of, to the same file.
            for (int at = c.IndexOf(' '); at >= 0; at = c.IndexOf(' ', at + 1))
                if (string.Equals(ProgramFile.Of("\"" + c.Substring(0, at) + "\""), file, StringComparison.OrdinalIgnoreCase)) return c.Substring(at + 1).Trim();
            return "";
        }

        /// <summary>
        /// Uninstallers copy themselves to the temporary folder and end, so waiting for the first process is not enough: every
        /// process opened by one of the tree belongs to it, also one that asked for more rights.
        /// </summary>
        static void Wait(long pid, DateTime from)
        {
            Dictionary<long, long> tree = new Dictionary<long, long>();
            tree[pid] = 0;
            DateTime quiet = DateTime.UtcNow;
            long started = from.AddSeconds(-2).ToFileTimeUtc();
            while (DateTime.UtcNow - from < Longest)
            {
                bool alive = false, more = true;
                Dictionary<long, ProcessState> all = ProcessTable.Read();
                while (more)
                {
                    more = false;
                    foreach (ProcessState s in all.Values)
                    {
                        // A number is used again by Windows: a parent's child is younger than the uninstallation.
                        if (s.Created < started || tree.ContainsKey(s.Pid) || !tree.ContainsKey(s.Parent)) continue;
                        tree[s.Pid] = s.Created;
                        more = true;
                    }
                }
                foreach (KeyValuePair<long, long> t in tree)
                {
                    ProcessState s;
                    if (all.TryGetValue(t.Key, out s) && s.Created >= started) alive = true;
                }
                if (alive) quiet = DateTime.UtcNow;
                else if ((DateTime.UtcNow - quiet).TotalMilliseconds >= QuietMs) return;
                Thread.Sleep(StepMs);
            }
        }
    }
}
