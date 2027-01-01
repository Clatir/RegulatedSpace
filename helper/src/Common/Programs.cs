// The only place in the helper that starts a program (scripts/check-code.mjs), and the whole list of what it can start: two
// programs of its own through Windows' consent, two tools of Windows, which rs-admin starts after it, the one that sets the
// kind of the file of hibernation, which the service starts, PresentMon, which the service starts with fewer rights than its
// own, and the agent once more, for a picture on trial. The commands are fixed.
using System;
using System.ComponentModel;
using System.IO;
using System.Runtime.InteropServices;
using System.Text;
using System.Threading;
using Microsoft.Win32.SafeHandles;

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

        /// <summary>`begun`: Windows has started it. What ends before that has done nothing.</summary>
        public static int CleanComponents(int most, Action begun) { return Tool("Dism.exe", "/Online /Cleanup-Image /StartComponentCleanup /NoRestart /Quiet", most, null, begun); }

        /// <summary>Disk Cleanup with a selection saved under this number; `done` says that what it was started for is gone.</summary>
        public static int DiskCleanup(int selection, int most, Func<bool> done, Action begun) { return Tool("cleanmgr.exe", "/sagerun:" + selection.ToString(System.Globalization.CultureInfo.InvariantCulture), most, done, begun); }

        /// <summary>„size 40”, „type full” or „type reduced” (HibernationState.Steps): Windows has no other documented way to them.</summary>
        public static int HibernationFile(string step, int most)
        {
            int percent;
            if (step.StartsWith("size ", StringComparison.Ordinal) && int.TryParse(step.Substring(5), System.Globalization.NumberStyles.None, System.Globalization.CultureInfo.InvariantCulture, out percent) && percent <= 100)
                return Tool("powercfg.exe", "/hibernate /size " + percent.ToString(System.Globalization.CultureInfo.InvariantCulture), most, null, null);
            if (step == "type full" || step == "type reduced") return Tool("powercfg.exe", "/hibernate /" + step, most, null, null);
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
        static int Tool(string name, string arguments, int most, Func<bool> done, Action begun)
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
                if (begun != null) begun();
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

        // ------------------------------------------------------------ PresentMon (D55)

        [StructLayout(LayoutKind.Sequential, CharSet = CharSet.Unicode)]
        struct STARTUPINFOEX
        {
            public int Size;
            public string Reserved, Desktop, Title;
            public int X, Y, Width, Height, Columns, Rows, Fill, Flags;
            public short Show, ReservedSize;
            public IntPtr ReservedData, Input, Output, Error, Attributes;
        }

        [StructLayout(LayoutKind.Sequential)]
        struct PROCESS_INFORMATION
        {
            public IntPtr Process, Thread;
            public uint ProcessId, ThreadId;
        }

        /// <summary>JOBOBJECT_EXTENDED_LIMIT_INFORMATION.</summary>
        [StructLayout(LayoutKind.Sequential)]
        struct JOB_LIMITS
        {
            public long ProcessTime, JobTime;
            public uint Flags;
            public UIntPtr LeastWorkingSet, MostWorkingSet;
            public uint MostProcesses;
            public UIntPtr Affinity;
            public uint Priority, Scheduling;
            public IO_COUNTERS Io;
            public UIntPtr ProcessMemory, JobMemory, PeakProcess, PeakJob;
        }

        [DllImport("advapi32.dll", SetLastError = true, CharSet = CharSet.Unicode)]
        static extern bool CreateProcessAsUser(IntPtr token, string file, StringBuilder command, IntPtr process, IntPtr thread, bool inherit, uint flags, IntPtr environment, string folder, ref STARTUPINFOEX start, out PROCESS_INFORMATION made);
        [DllImport("kernel32.dll", SetLastError = true)]
        static extern bool CreatePipe(out SafeFileHandle read, out SafeFileHandle write, ref SECURITY_ATTRIBUTES security, int size);
        [DllImport("kernel32.dll", SetLastError = true)]
        static extern bool SetHandleInformation(SafeFileHandle handle, uint mask, uint flags);
        [DllImport("kernel32.dll", SetLastError = true, CharSet = CharSet.Unicode)]
        static extern IntPtr CreateJobObject(IntPtr security, string name);
        [DllImport("kernel32.dll", SetLastError = true)]
        static extern bool SetInformationJobObject(IntPtr job, int what, ref JOB_LIMITS limits, int size);
        [DllImport("kernel32.dll", SetLastError = true)]
        static extern bool InitializeProcThreadAttributeList(IntPtr list, int count, int flags, ref IntPtr size);
        [DllImport("kernel32.dll", SetLastError = true)]
        static extern bool UpdateProcThreadAttribute(IntPtr list, uint flags, IntPtr what, IntPtr value, IntPtr size, IntPtr previous, IntPtr returned);
        [DllImport("kernel32.dll")]
        static extern void DeleteProcThreadAttributeList(IntPtr list);

        /// <summary>
        /// PresentMon on the account of `token`, without a window, its output in a pipe. It is born in a job that ends with the
        /// service, whatever happens to the service, and gets no handle of it but the pipe. Whoever calls this holds the checked
        /// file (PresentMonFile.Hold). `screen`: follow each frame until it is on the screen.
        /// </summary>
        public static MeasuringProgram Frames(IntPtr token, string session, bool screen)
        {
            const uint EXTENDED_STARTUPINFO = 0x80000, UNICODE_ENVIRONMENT = 0x400, DETACHED = 8, INHERIT = 1;
            const int USE_HANDLES = 0x100, ExtendedLimits = 9, PipeSize = 1024 * 1024;
            const uint ACTIVE_PROCESS = 8, DIE_ON_UNHANDLED = 0x400, KILL_ON_CLOSE = 0x2000;
            IntPtr handleList = new IntPtr(0x20002), jobList = new IntPtr(0x2000D);

            string file = Places.PresentMon;
            // Never the keyboard and the mouse, and nothing about the graphics card that is not needed.
            StringBuilder command = new StringBuilder("\"" + file + "\" --output_stdout --no_console_stats --qpc_time --no_track_input --no_track_gpu --stop_existing_session --session_name " + session + (screen ? "" : " --no_track_display"));
            string environment = "SystemDrive=" + Places.SystemDrive + "\0SystemRoot=" + Places.Windows + "\0TEMP=" + Places.Windows + "\\Temp\0TMP=" + Places.Windows + "\\Temp\0windir=" + Places.Windows + "\0\0";
            SafeFileHandle read = null, write = null;
            IntPtr job = IntPtr.Zero, list = IntPtr.Zero, values = IntPtr.Zero, env = IntPtr.Zero;
            bool ready = false;
            try
            {
                job = CreateJobObject(IntPtr.Zero, null);
                JOB_LIMITS limits = new JOB_LIMITS();
                limits.Flags = KILL_ON_CLOSE | ACTIVE_PROCESS | DIE_ON_UNHANDLED;
                limits.MostProcesses = 1;
                if (job == IntPtr.Zero || !SetInformationJobObject(job, ExtendedLimits, ref limits, Marshal.SizeOf(typeof(JOB_LIMITS)))) throw new Win32Exception();
                SECURITY_ATTRIBUTES inherited = new SECURITY_ATTRIBUTES();
                inherited.Length = Marshal.SizeOf(typeof(SECURITY_ATTRIBUTES));
                inherited.InheritHandle = 1;
                if (!CreatePipe(out read, out write, ref inherited, PipeSize) || !SetHandleInformation(read, INHERIT, 0)) throw new Win32Exception();

                IntPtr size = IntPtr.Zero;
                InitializeProcThreadAttributeList(IntPtr.Zero, 2, 0, ref size);
                list = Marshal.AllocHGlobal(size);
                if (!InitializeProcThreadAttributeList(list, 2, 0, ref size)) { Marshal.FreeHGlobal(list); list = IntPtr.Zero; throw new Win32Exception(); }
                values = Marshal.AllocHGlobal(2 * IntPtr.Size);
                Marshal.WriteIntPtr(values, 0, write.DangerousGetHandle());
                Marshal.WriteIntPtr(values, IntPtr.Size, job);
                if (!UpdateProcThreadAttribute(list, 0, handleList, values, new IntPtr(IntPtr.Size), IntPtr.Zero, IntPtr.Zero) ||
                    !UpdateProcThreadAttribute(list, 0, jobList, new IntPtr(values.ToInt64() + IntPtr.Size), new IntPtr(IntPtr.Size), IntPtr.Zero, IntPtr.Zero)) throw new Win32Exception();

                STARTUPINFOEX start = new STARTUPINFOEX();
                start.Size = Marshal.SizeOf(typeof(STARTUPINFOEX));
                // An empty name: Windows gives the account a desktop of its own, which nobody sees.
                start.Desktop = "";
                start.Flags = USE_HANDLES;
                start.Output = start.Error = write.DangerousGetHandle();
                start.Attributes = list;
                env = Marshal.StringToHGlobalUni(environment);
                PROCESS_INFORMATION made;
                if (!CreateProcessAsUser(token, file, command, IntPtr.Zero, IntPtr.Zero, true, EXTENDED_STARTUPINFO | UNICODE_ENVIRONMENT | DETACHED, env, Places.System32, ref start, out made)) throw new Win32Exception();
                Native.CloseHandle(made.Thread);
                ready = true;
                return new MeasuringProgram(made.Process, made.ProcessId, job, new FileStream(read, FileAccess.Read, 64 * 1024, false));
            }
            finally
            {
                // The pipe ends when the program does only if nobody else holds its other end.
                if (write != null) write.Dispose();
                if (!ready)
                {
                    if (read != null) read.Dispose();
                    if (job != IntPtr.Zero) Native.CloseHandle(job);
                }
                if (list != IntPtr.Zero) { DeleteProcThreadAttributeList(list); Marshal.FreeHGlobal(list); }
                if (values != IntPtr.Zero) Marshal.FreeHGlobal(values);
                if (env != IntPtr.Zero) Marshal.FreeHGlobal(env);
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

    /// <summary>PresentMon at work. Disposed or not, it does not outlive the program that started it.</summary>
    public sealed class MeasuringProgram : IDisposable
    {
        [DllImport("kernel32.dll", SetLastError = true)]
        static extern bool TerminateJobObject(IntPtr job, uint code);

        readonly object gate = new object();
        IntPtr process, job;
        public readonly uint Pid;
        public readonly Stream Output;

        internal MeasuringProgram(IntPtr process, uint pid, IntPtr job, Stream output)
        {
            this.process = process;
            this.job = job;
            Pid = pid;
            Output = output;
        }

        /// <summary>true = it has ended.</summary>
        public bool Wait(int ms) { return Native.WaitForSingleObject(process, (uint)ms) == 0; }

        /// <summary>How it ended, in Windows' own number; „259” = it still runs.</summary>
        public string Code
        {
            get
            {
                uint code;
                lock (gate) return process != IntPtr.Zero && Native.GetExitCodeProcess(process, out code) ? "0x" + code.ToString("x", System.Globalization.CultureInfo.InvariantCulture) : "nieznany";
            }
        }

        public void Kill() { lock (gate) if (job != IntPtr.Zero) TerminateJobObject(job, 1); }

        public void Dispose()
        {
            lock (gate)
            {
                if (process != IntPtr.Zero) Native.CloseHandle(process);
                if (job != IntPtr.Zero) Native.CloseHandle(job);
                process = job = IntPtr.Zero;
            }
            Output.Dispose();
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
