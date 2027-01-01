// programs.uninstall (D28): starts the uninstaller of a program from the entry the agent has just read itself, never from what
// the window sends, waits for all the programs it opens and says whether they ended and whether the entry is gone. The register is not touched (D29).
using System;
using System.Collections.Generic;
using System.IO;
using System.Text.RegularExpressions;
using System.Threading;

namespace RegulatedSpace
{
    public static class Uninstaller
    {
        const int StepMs = 400, QuietMs = 2500;
        /// <summary>How often the entry is looked for while its uninstaller works.</summary>
        const int LookMs = 2000;
        /// <summary>The longest wait for a person, in ms of the computer being awake: a laptop closed over its question is not an hour gone.</summary>
        const long Longest = 60 * 60 * 1000;
        static readonly Regex Msi = new Regex("^\"?(?:.*\\\\)?msiexec(?:\\.exe)?\"?\\s+/[ix]\\s*(\\{[0-9a-f-]{36}\\})", RegexOptions.IgnoreCase | RegexOptions.CultureInvariant);
        static readonly Regex NoWindow = new Regex("(?:^|\\s)(?:/s|/silent|/verysilent|/quiet|/passive|/uninstall|/q[nb]?[-!+]*|--?s|--?silent|--?quiet|--?(?:force-)?uninstall\\S*)(?=\\s|$)", RegexOptions.IgnoreCase | RegexOptions.CultureInvariant);
        static int busy;
        static readonly object Gate = new object();
        /// <summary>The program whose uninstaller is waited for now, and whether the person has given that waiting up.</summary>
        static string current;
        static bool givenUp;

        /// <summary>May take the program away without a question of its own: the window has to ask instead.</summary>
        public static bool Quiet(Installed p)
        {
            return p.Id.StartsWith("store:", StringComparison.Ordinal) || (!Msi.IsMatch(p.Uninstall) && NoWindow.IsMatch(p.Uninstall));
        }

        /// <summary>„Nie czekaj dalej”: only the waiting ends. The uninstaller and whatever it has opened are left alone.</summary>
        public static void StopWaiting(string id)
        {
            lock (Gate) if (current != null && current == id) givenUp = true;
        }

        static bool GivenUp { get { lock (Gate) return givenUp; } }

        static void Now(string id)
        {
            lock (Gate)
            {
                current = id;
                givenUp = false;
            }
        }

        /// <summary>
        /// `waited`: false = its uninstaller still works after `longest`, or the person did not want to wait for it any more, so
        /// nothing else may be opened next to it. `started`: its uninstaller has just been opened.
        /// </summary>
        public static void Run(JObj r, string id, long longest, Action started)
        {
            if (Interlocked.Exchange(ref busy, 1) == 1) throw new Refusal(Codes.Busy, "Trwa odinstalowanie innego programu. Zakończ je i spróbuj ponownie.");
            try
            {
                Now(id);
                // Read here from Windows itself: what the window says of a program is never started.
                Installed p = ProgramList.Entries().Find(delegate(Installed x) { return string.Equals(x.Id, id, StringComparison.Ordinal); });
                if (p == null) throw new Refusal(Codes.Missing, "Tego programu już nie ma na liście zainstalowanych.");
                if (p.Uninstall == null) throw new Refusal(Codes.Missing, "Ten program nie podaje, jak go odinstalować. Zrób to w jego własnym oknie.");
                DateTime from = DateTime.UtcNow;
                bool launcher = p.Uninstall.IndexOf("steam://", StringComparison.OrdinalIgnoreCase) >= 0;
                Dictionary<long, ProcessState> before = ProcessTable.Read();
                long pid = Start(p);
                started();
                // Steam goes on running afterwards, and asks in its own window.
                bool waited = launcher || pid <= 0 || Wait(p, pid, from, before, Math.Max(0, Math.Min(Longest, longest)));
                r.Set("gone", !ProgramList.There(id)).Set("launcher", launcher).Set("waited", waited);
            }
            finally
            {
                Now(null);
                Interlocked.Exchange(ref busy, 0);
            }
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
        /// process opened by one of the tree belongs to it, also one that asked for more rights. Once the entry is gone, what it
        /// opened elsewhere is waited for no longer: a browser with a page of farewell stays open for hours. False = it still works.
        /// </summary>
        static bool Wait(Installed p, long pid, DateTime from, Dictionary<long, ProcessState> before, long longest)
        {
            string[] home = OwnFolders(p), own = WithTemp(home);
            // A folder in which programs of many makers lie says nothing of one that nobody saw being opened.
            home = Array.FindAll(home, delegate(string f) { return ProgramList.FolderOf(f) != null; });
            // A number is used again by Windows: none of the tree is older than the uninstallation.
            ProcessTree tree = new ProcessTree(pid, OfLibrary(p) && Foreign(ProcessTable.PathOf(pid), own), from.AddSeconds(-2).ToFileTimeUtc(), before,
                delegate(long n) { return Foreign(ProcessTable.PathOf(n), own); }, delegate(ProcessState s) { return Ours(s.Pid, home); });
            long begun = Awake(), quiet = begun, looked = begun;
            bool gone = false;
            while (true)
            {
                Dictionary<long, ProcessState> all = ProcessTable.Read();
                tree.Look(all);
                long now = Awake();
                if (!gone && now - looked >= LookMs)
                {
                    gone = !ProgramList.There(p.Id);
                    looked = now;
                }
                bool alive = tree.Alive(all, gone);
                if (alive) quiet = now;
                else if (now - quiet >= QuietMs) return true;
                if (alive && (GivenUp || now - begun >= longest)) return false;
                Thread.Sleep(StepMs);
            }
        }

        /// <summary>A game of these is removed by the window of its library, which then stays open for the next game.</summary>
        static bool OfLibrary(Installed p) { return p.Source == "ubisoft" || p.Source == "riot"; }

        /// <summary>Where the program and its uninstaller lie; the second is often kept in a cache far from the first.</summary>
        static string[] OwnFolders(Installed p)
        {
            List<string> r = new List<string>();
            string file = p.Id.StartsWith("store:", StringComparison.Ordinal) || OfLibrary(p) ? null : ProgramFile.Of(p.Uninstall);
            foreach (string f in new[] { p.Folder, p.Through, file == null || ServiceList.InWindows(file) ? null : Path.GetDirectoryName(file) })
                if (!string.IsNullOrEmpty(f)) r.Add(f.TrimEnd('\\') + "\\");
            return r.ToArray();
        }

        static string Temp() { return ProgramFile.Long(Path.GetTempPath()).TrimEnd('\\') + "\\"; }

        /// <summary>
        /// An uninstaller copies itself to the temporary folder of the account, which may have been moved to a folder of any name. A wrong
        /// one could only make the wait longer.
        /// </summary>
        static string[] WithTemp(string[] home)
        {
            List<string> r = new List<string>(home);
            r.Add(Temp());
            return r.ToArray();
        }

        static bool In(string path, string[] folders)
        {
            foreach (string f in folders) if (path.StartsWith(f, StringComparison.OrdinalIgnoreCase)) return true;
            return false;
        }

        /// <summary>
        /// A process nobody saw being opened while the uninstaller worked. Another installer may have been opened meanwhile, and it
        /// unpacks itself to the same temporary folder: there only one that is told the folder of this program is of its uninstaller.
        /// </summary>
        static bool Ours(long pid, string[] home)
        {
            string path = ProcessTable.PathOf(pid) ?? KnownProcesses.ImageName(pid);
            if (path == null) return false;
            if (In(path, home)) return true;
            if (path.IndexOf("\\Temp\\", StringComparison.OrdinalIgnoreCase) < 0 && !In(path, new[] { Temp() })) return false;
            string command = ProgramFile.LongIn(ProcessTable.CommandOf(pid));
            // Another account's, when the consent was given with the password of an administrator. Counted as the uninstaller: two of them
            // at once do more harm than a longer wait, which the person can end.
            if (command == null) return true;
            foreach (string f in home) if (ProcessTree.Names(command, f.TrimEnd('\\'))) return true;
            return false;
        }

        /// <summary>
        /// Surely neither the uninstaller nor a tool of Windows it works with. One whose file Windows does not tell, or that lies in
        /// any temporary folder (an administrator has another one), is counted as the uninstaller.
        /// </summary>
        public static bool Foreign(string path, string[] own)
        {
            if (path == null) return false;
            path = ProgramFile.Long(path);
            if (path.IndexOf("\\Temp\\", StringComparison.OrdinalIgnoreCase) >= 0) return false;
            if (In(path, own)) return false;
            return !ServiceList.InWindows(path) || string.Equals(path, Places.Windows + "\\explorer.exe", StringComparison.OrdinalIgnoreCase);
        }

        /// <summary>ms since the start of Windows without the time it slept, whatever happens to the clock.</summary>
        static long Awake()
        {
            ulong time;
            Native.QueryUnbiasedInterruptTime(out time);
            return (long)(time / 10000);
        }
    }
}
