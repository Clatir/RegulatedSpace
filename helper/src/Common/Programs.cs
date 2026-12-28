// The only place in the helper that starts a program (scripts/check-code.mjs), and the whole list of what it can start: two
// programs of its own through Windows' consent, and two tools of Windows, which rs-admin starts after it. The commands are fixed.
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

        public static int CleanComponents() { return Tool("Dism.exe", "/Online /Cleanup-Image /StartComponentCleanup /NoRestart /Quiet", null); }

        /// <summary>Disk Cleanup with a selection saved under this number. `done` says that its work is over: it may stay open after it.</summary>
        public static int DiskCleanup(int selection, Func<bool> done) { return Tool("cleanmgr.exe", "/sagerun:" + selection.ToString(System.Globalization.CultureInfo.InvariantCulture), done); }

        const int ToolStopped = -1, SecondsAfterWork = 30, MostSeconds = 60 * 60;

        /// <summary>
        /// A tool of Windows from its own folder, waited for. It gets an environment of its own: the one inherited here has the
        /// variables of the user's account, and DISM would unpack a program of its own into that account's TEMP and run it.
        /// </summary>
        static int Tool(string name, string arguments, Func<bool> done)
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
                if (done == null) p.WaitForExit();
                else
                    for (int all = 0, after = 0; !p.WaitForExit(1000); all++)
                    {
                        if (done()) after++;
                        if (after < SecondsAfterWork && all < MostSeconds) continue;
                        Log.Warn(name + ": zatrzymany po " + all + " s, " + (after > 0 ? "praca skończona" : "praca niedokończona"));
                        // Only what was started here.
                        try { p.Kill(); }
                        catch (InvalidOperationException) { }
                        p.WaitForExit();
                        return after > 0 ? 0 : ToolStopped;
                    }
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
    /// foreign code before the first line of ours. The service is out of their reach (T1); rs-setup and rs-admin are not.
    /// </summary>
    public static class AccountTraps
    {
        public static bool Trap(string name)
        {
            string n = name.ToUpperInvariant();
            return n.StartsWith("COR_", StringComparison.Ordinal) || n.StartsWith("COMPLUS_", StringComparison.Ordinal) || n.StartsWith("APPDOMAIN_MANAGER_", StringComparison.Ordinal) || n == "DEVPATH" || n == "WINDIR" || n == "SYSTEMROOT" || n == "SYSTEMDRIVE";
        }

        public static string Find()
        {
            foreach (string key in new[] { "Environment", "Volatile Environment" })
            {
                using (Microsoft.Win32.RegistryKey k = Microsoft.Win32.Registry.CurrentUser.OpenSubKey(key))
                {
                    if (k == null) continue;
                    foreach (string name in k.GetValueNames()) if (Trap(name)) return name;
                }
            }
            return null;
        }
    }
}
