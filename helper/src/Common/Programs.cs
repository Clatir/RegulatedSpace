// The only place in the helper that starts a program (scripts/check-code.mjs), and the whole list of what it can start: two
// programs of its own through Windows' consent, two tools of Windows, which rs-admin starts after it, the one that sets the
// kind of the file of hibernation, which the service starts, and the agent once more, for a picture on trial. The commands are
// fixed.
using System;
using System.ComponentModel;
using System.IO;
using System.Runtime.InteropServices;
using System.Threading;

namespace RegulatedSpace
{
    public static class Programs
    {
        const uint SEE_MASK_NOCLOSEPROCESS = 0x40, SEE_MASK_NOASYNC = 0x100, SEE_MASK_FLAG_NO_UI = 0x400;
        const int ERROR_CANCELLED = 1223;
        const int SW_HIDE = 0;

        [StructLayout(LayoutKind.Sequential, CharSet = CharSet.Unicode)]
        struct SHELLEXECUTEINFO
        {
            public int Size;
            public uint Mask;
            public IntPtr Window;
            public string Verb, File, Parameters, Directory;
            public int Show;
            public IntPtr InstApp, IdList;
            public string Class;
            public IntPtr ClassKey;
            public uint HotKey;
            public IntPtr Icon, Process;
        }

        [DllImport("shell32.dll", SetLastError = true, CharSet = CharSet.Unicode)]
        static extern bool ShellExecuteEx(ref SHELLEXECUTEINFO info);

        /// <summary>rs-setup.exe install | remove, beside the agent in the program's own folder.</summary>
        public static int Setup(bool install, IntPtr window)
        {
            string file = Path.Combine(AppDomain.CurrentDomain.BaseDirectory, Names.SetupExe);
            return Elevated(file, install ? "install" : "remove", window);
        }

        /// <summary>One prepared operation; the summary is what Windows shows in the details of its consent window.</summary>
        public static int Ticket(string id, string summary, IntPtr window)
        {
            if (!Tickets.ValidId(id)) throw new Refusal(Codes.Argument, "Nieprawidłowy numer operacji.");
            if (!Tickets.ValidSummary(summary)) throw new Refusal(Codes.Argument, "Nieprawidłowy opis operacji.");
            return Elevated(Places.AdminExe, "run --ticket " + id + " --summary \"" + summary + "\"", window);
        }

        public const string TrialWord = "display-trial";

        /// <summary>This very program again, on the same account; what it does is told to its input (TrialHolder).</summary>
        public static System.Diagnostics.Process Trial()
        {
            string file = typeof(Programs).Assembly.Location;
            System.Diagnostics.ProcessStartInfo info = new System.Diagnostics.ProcessStartInfo(file, TrialWord);
            info.UseShellExecute = false;
            info.CreateNoWindow = true;
            info.RedirectStandardInput = info.RedirectStandardOutput = true;
            info.WorkingDirectory = Path.GetDirectoryName(file);
            return System.Diagnostics.Process.Start(info);
        }

        /// <summary>What the two below give back when the tool is still at work after `most` seconds; it is left to finish.</summary>
        public const int StillWorking = -1;

        public static int CleanComponents(int most) { return Tool("Dism.exe", "/Online /Cleanup-Image /StartComponentCleanup /NoRestart /Quiet", most, null); }

        /// <summary>Disk Cleanup with a selection saved under this number; `done` says that what it was started for is gone.</summary>
        public static int DiskCleanup(int selection, int most, Func<bool> done) { return Tool("cleanmgr.exe", "/sagerun:" + selection.ToString(System.Globalization.CultureInfo.InvariantCulture), most, done); }

        /// <summary>„size 40”, „type full” or „type reduced” (HibernationState.Steps): Windows has no other documented way to them.</summary>
        public static int HibernationFile(string step, int most)
        {
            int percent;
            if (step.StartsWith("size ", StringComparison.Ordinal) && int.TryParse(step.Substring(5), System.Globalization.NumberStyles.None, System.Globalization.CultureInfo.InvariantCulture, out percent) && percent <= 100)
                return Tool("powercfg.exe", "/hibernate /size " + percent.ToString(System.Globalization.CultureInfo.InvariantCulture), most, null);
            if (step == "type full" || step == "type reduced") return Tool("powercfg.exe", "/hibernate /" + step, most, null);
            throw new ArgumentException(step);
        }

        const int QuietSeconds = 30, SecondsToClose = 10;

        /// <summary>Windows runs one Disk Cleanup at a time: another one ends at once with 0 and does nothing.</summary>
        public static bool DiskCleanupOpen()
        {
            int session;
            using (System.Diagnostics.Process me = System.Diagnostics.Process.GetCurrentProcess()) session = me.SessionId;
            for (int i = 0; ; i++)
            {
                bool any = false;
                foreach (System.Diagnostics.Process p in System.Diagnostics.Process.GetProcessesByName("cleanmgr"))
                    using (p)
                    {
                        if (p.SessionId != session) continue;
                        any = true;
                        // One that has done its work and only waits for a message closes now.
                        Wake(p.Id);
                    }
                if (!any || i == SecondsToClose) return any;
                Thread.Sleep(1000);
            }
        }

        [StructLayout(LayoutKind.Sequential)]
        struct IO_COUNTERS
        {
            public ulong Reads, Writes, Others, ReadBytes, WriteBytes, OtherBytes;
        }

        delegate bool WindowVisitor(IntPtr window, IntPtr data);

        [DllImport("kernel32.dll", SetLastError = true)]
        static extern bool GetProcessIoCounters(IntPtr process, out IO_COUNTERS counters);
        [DllImport("user32.dll")]
        static extern bool EnumWindows(WindowVisitor visit, IntPtr data);
        [DllImport("user32.dll")]
        static extern uint GetWindowThreadProcessId(IntPtr window, out uint process);
        [DllImport("user32.dll", SetLastError = true)]
        static extern bool PostMessage(IntPtr window, uint message, IntPtr w, IntPtr l);

        /// <summary>
        /// Disk Cleanup deletes in seconds and then stays open for as long as no message comes to its window: until the mouse
        /// moves over it, or for ever. WM_NULL asks for nothing and wakes it.
        /// </summary>
        static void Wake(int process)
        {
            EnumWindows(delegate(IntPtr w, IntPtr data)
            {
                uint owner;
                GetWindowThreadProcessId(w, out owner);
                if (owner == (uint)process) PostMessage(w, 0, IntPtr.Zero, IntPtr.Zero);
                return true;
            }, IntPtr.Zero);
        }

        /// <summary>Grows with every file read, written or deleted.</summary>
        static ulong Steps(System.Diagnostics.Process p)
        {
            IO_COUNTERS c;
            return GetProcessIoCounters(p.Handle, out c) ? c.Reads + c.Writes + c.Others : 0;
        }

        /// <summary>
        /// A tool of Windows from its own folder, waited for. It gets an environment of its own: the one inherited here has the
        /// variables of the user's account, and DISM would unpack a program of its own into that account's TEMP and run it.
        /// Never ended from here: it may be in the middle of deleting.
        /// </summary>
        static int Tool(string name, string arguments, int most, Func<bool> done)
        {
            System.Diagnostics.ProcessStartInfo info = new System.Diagnostics.ProcessStartInfo(Places.System32 + "\\" + name, arguments);
            info.UseShellExecute = false;
            info.CreateNoWindow = true;
            info.WorkingDirectory = Places.System32;
            System.Collections.Specialized.StringDictionary env = info.EnvironmentVariables;
            env.Clear();
            env["SystemDrive"] = Places.SystemDrive;
            env["SystemRoot"] = Places.Windows;
            env["windir"] = Places.Windows;
            env["ProgramData"] = Places.ProgramData;
            env["ProgramFiles"] = Places.ProgramFiles;
            env["TEMP"] = Places.Windows + "\\Temp";
            env["TMP"] = Places.Windows + "\\Temp";
            env["PATH"] = Places.System32 + ";" + Places.Windows + ";" + Places.System32 + "\\Wbem";
            env["PATHEXT"] = ".COM;.EXE";
            env["ComSpec"] = Places.System32 + "\\cmd.exe";
            using (System.Diagnostics.Process p = System.Diagnostics.Process.Start(info))
            {
                System.Diagnostics.Stopwatch time = System.Diagnostics.Stopwatch.StartNew();
                ulong steps = 0;
                int quiet = 0;
                while (!p.WaitForExit(1000))
                {
                    if (done != null)
                    {
                        Wake(p.Id);
                        ulong now = Steps(p);
                        quiet = now == steps && done() ? quiet + 1 : 0;
                        steps = now;
                        if (quiet >= QuietSeconds)
                        {
                            Log.Warn(name + ": praca skończona po " + time.ElapsedMilliseconds / 1000 + " s, okno zostało otwarte");
                            return 0;
                        }
                    }
                    if (time.ElapsedMilliseconds < most * 1000L) continue;
                    Log.Warn(name + ": nadal pracuje po " + most + " s, czekanie skończone");
                    return StillWorking;
                }
                Log.Info(name + ": kod " + p.ExitCode + " po " + time.ElapsedMilliseconds / 1000 + " s");
                return p.ExitCode;
            }
        }

        /// <summary>Asks for the consent, waits for the program's end and returns its exit code.</summary>
        static int Elevated(string file, string parameters, IntPtr window)
        {
            if (!File.Exists(file)) throw new Refusal(Codes.Missing, "Brak programu " + Path.GetFileName(file) + ".");
            string trap = AccountTraps.Find();
            if (trap != null)
                throw new Refusal(Codes.Refused, "Zmienna środowiskowa " + trap + " tego konta wstrzykuje obcy kod do programów .NET, także tych z uprawnieniami administratora. Usuń ją (Ustawienia → Zmienne środowiskowe konta) i spróbuj jeszcze raz.");
            int code = 0;
            Exception failure = null;
            // The shell needs a single-threaded apartment; the threads of the agent's commands are not one.
            Thread t = new Thread(delegate()
            {
                try { code = Start(file, parameters, window); }
                catch (Exception e) { failure = e; }
            });
            t.SetApartmentState(ApartmentState.STA);
            t.Start();
            t.Join();
            if (failure is Refusal) throw new Refusal(((Refusal)failure).Code, failure.Message);
            if (failure != null) throw new Refusal(Codes.Failed, "Windows nie uruchomił programu " + Path.GetFileName(file) + ": " + failure.Message);
            return code;
        }

        static int Start(string file, string parameters, IntPtr window)
        {
            SHELLEXECUTEINFO info = new SHELLEXECUTEINFO();
            info.Size = Marshal.SizeOf(typeof(SHELLEXECUTEINFO));
            info.Mask = SEE_MASK_NOCLOSEPROCESS | SEE_MASK_NOASYNC | SEE_MASK_FLAG_NO_UI;
            info.Window = window;
            info.Verb = "runas";
            info.File = file;
            info.Parameters = parameters;
            info.Directory = Places.System32;
            info.Show = SW_HIDE;
            if (!ShellExecuteEx(ref info))
            {
                int e = Marshal.GetLastWin32Error();
                if (e == ERROR_CANCELLED) throw new Refusal(Codes.Consent, "Okno zgody Windowsa zostało odrzucone. Nic nie zostało zmienione.");
                throw new Win32Exception(e);
            }
            if (info.Process == IntPtr.Zero) throw new Win32Exception("Windows nie podał procesu programu.");
            try
            {
                Native.WaitForSingleObject(info.Process, 0xFFFFFFFF);
                uint code;
                if (!Native.GetExitCodeProcess(info.Process, out code)) throw new Win32Exception();
                return (int)code;
            }
            finally { Native.CloseHandle(info.Process); }
        }
    }

    /// <summary>
    /// Variables of the account (HKCU\Environment) that Windows passes on to its elevated programs and with which .NET loads
    /// foreign code before the first line of ours. The service is out of their reach (T1); rs-setup and rs-admin are not. The
    /// agent looks before it asks for the consent, those two again once they run: Windows gives them the variables of the
    /// moment they start, so also one written while the consent window waited.
    /// </summary>
    public static class AccountTraps
    {
        public static bool Trap(string name)
        {
            string n = name.ToUpperInvariant();
            return n.StartsWith("COR_", StringComparison.Ordinal) || n.StartsWith("COMPLUS_", StringComparison.Ordinal) || n.StartsWith("APPDOMAIN_MANAGER_", StringComparison.Ordinal) || n == "DEVPATH" || n == "WINDIR" || n == "SYSTEMROOT" || n == "SYSTEMDRIVE";
        }

        /// <summary>
        /// Asked by a program that already has the rights: such a variable of the account, or one it was itself started with that
        /// is not the computer's (only an administrator sets those). By then the foreign code may have run, and code like that
        /// can also hide from this; it is the last moment to do nothing more and say so.
        /// </summary>
        public static string Inside()
        {
            string found = Find();
            if (found != null) return found;
            foreach (System.Collections.DictionaryEntry v in Environment.GetEnvironmentVariables())
            {
                string name = (string)v.Key;
                // Every program has these three, and Windows itself gives them.
                if (!Trap(name) || Array.IndexOf(new[] { "WINDIR", "SYSTEMROOT", "SYSTEMDRIVE" }, name.ToUpperInvariant()) >= 0) continue;
                if (!string.Equals((string)v.Value, Environment.GetEnvironmentVariable(name, EnvironmentVariableTarget.Machine), StringComparison.Ordinal)) return name;
            }
            return null;
        }

        public static string Find()
        {
            foreach (string key in new[] { "Environment", "Volatile Environment" })
            {
                using (Microsoft.Win32.RegistryKey k = Microsoft.Win32.Registry.CurrentUser.OpenSubKey(key))
                {
                    if (k == null) continue;
                    foreach (string name in RegistryNames.Values(k)) if (Trap(name)) return name;
                }
            }
            return null;
        }
    }
}
