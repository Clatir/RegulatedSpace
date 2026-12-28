// The service in the eyes of Windows' service manager: its state, its process and starting it. Creating and removing it is
// rs-setup's alone (helper/src/Setup).
using System;
using System.ComponentModel;
using System.Diagnostics;
using System.Runtime.InteropServices;
using System.Text;
using System.Threading;

namespace RegulatedSpace
{
    public sealed class ServiceHandle : SafeHandle
    {
        ServiceHandle() : base(IntPtr.Zero, true) { }
        public override bool IsInvalid { get { return handle == IntPtr.Zero; } }
        protected override bool ReleaseHandle() { return ServiceControl.CloseServiceHandle(handle); }
    }

    [StructLayout(LayoutKind.Sequential)]
    public struct SERVICE_STATUS_PROCESS
    {
        public uint Type, State, Controls, Win32ExitCode, SpecificExitCode, CheckPoint, WaitHint, ProcessId, Flags;
    }

    public class ServiceState
    {
        public bool Exists, Allowed;
        public SERVICE_STATUS_PROCESS Status;
        /// <summary>The command line from the service's settings and whether it is switched off; null = not readable.</summary>
        public string Command;
        public bool Disabled;
    }

    public static class ServiceControl
    {
        public const uint STOPPED = 1, START_PENDING = 2, STOP_PENDING = 3, RUNNING = 4;
        public const uint SC_MANAGER_CONNECT = 1, SC_MANAGER_CREATE_SERVICE = 2;
        public const uint QUERY_CONFIG = 1, CHANGE_CONFIG = 2, QUERY_STATUS = 4, START = 0x10, STOP = 0x20;
        const int ERROR_ACCESS_DENIED = 5, ERROR_DOES_NOT_EXIST = 1060, ERROR_ALREADY_RUNNING = 1056, ERROR_SERVICE_SPECIFIC = 1066, ERROR_CANNOT_ACCEPT_CTRL = 1061;

        [DllImport("advapi32.dll", SetLastError = true, CharSet = CharSet.Unicode)] public static extern ServiceHandle OpenSCManager(string machine, string database, uint access);
        [DllImport("advapi32.dll", SetLastError = true, CharSet = CharSet.Unicode)] public static extern ServiceHandle OpenService(ServiceHandle manager, string name, uint access);
        [DllImport("advapi32.dll", SetLastError = true)] public static extern bool CloseServiceHandle(IntPtr handle);
        [DllImport("advapi32.dll", SetLastError = true)] static extern bool QueryServiceStatusEx(ServiceHandle service, int level, out SERVICE_STATUS_PROCESS status, int size, out int needed);
        [DllImport("advapi32.dll", SetLastError = true, CharSet = CharSet.Unicode)] static extern bool QueryServiceConfig(ServiceHandle service, IntPtr config, int size, out int needed);
        [DllImport("advapi32.dll", SetLastError = true, CharSet = CharSet.Unicode)] static extern bool StartService(ServiceHandle service, int count, IntPtr args);

        public static SERVICE_STATUS_PROCESS Status(ServiceHandle service)
        {
            SERVICE_STATUS_PROCESS s;
            int needed;
            if (!QueryServiceStatusEx(service, 0, out s, Marshal.SizeOf(typeof(SERVICE_STATUS_PROCESS)), out needed)) throw new Win32Exception();
            return s;
        }

        /// <summary>What an ordinary account can learn about the service.</summary>
        public static ServiceState Look()
        {
            ServiceState r = new ServiceState();
            using (ServiceHandle manager = OpenSCManager(null, null, SC_MANAGER_CONNECT))
            {
                if (manager.IsInvalid) throw new Win32Exception();
                using (ServiceHandle service = OpenService(manager, Names.Service, QUERY_STATUS | QUERY_CONFIG | START))
                {
                    if (service.IsInvalid)
                    {
                        int e = Marshal.GetLastWin32Error();
                        if (e == ERROR_DOES_NOT_EXIST) return r;
                        if (e != ERROR_ACCESS_DENIED) throw new Win32Exception(e);
                        r.Exists = true;
                        return r;
                    }
                    r.Exists = r.Allowed = true;
                    r.Status = Status(service);
                    int needed;
                    QueryServiceConfig(service, IntPtr.Zero, 0, out needed);
                    if (needed <= 0) return r;
                    IntPtr b = Marshal.AllocHGlobal(needed);
                    try
                    {
                        if (!QueryServiceConfig(service, b, needed, out needed)) return r;
                        // QUERY_SERVICE_CONFIG: type, start, error control, the pointer to the command line.
                        r.Disabled = Marshal.ReadInt32(b, 4) == 4;
                        r.Command = Marshal.PtrToStringUni(Marshal.ReadIntPtr(b, IntPtr.Size == 8 ? 16 : 12));
                    }
                    finally { Marshal.FreeHGlobal(b); }
                }
            }
            return r;
        }

        /// <summary>Starts the service unless it runs, waits until it answers and returns its process; throws a Refusal with a sentence.</summary>
        public static uint EnsureRunning(int timeoutMs)
        {
            Stopwatch time = Stopwatch.StartNew();
            using (ServiceHandle manager = OpenSCManager(null, null, SC_MANAGER_CONNECT))
            {
                if (manager.IsInvalid) throw new Refusal(Codes.Failed, "Windows nie udostępnia listy usług: " + new Win32Exception().Message);
                using (ServiceHandle service = OpenService(manager, Names.Service, QUERY_STATUS | START))
                {
                    if (service.IsInvalid)
                    {
                        int e = Marshal.GetLastWin32Error();
                        if (e == ERROR_DOES_NOT_EXIST) throw new Refusal(Codes.Missing, "Pomocnik nie jest zainstalowany.");
                        if (e == ERROR_ACCESS_DENIED) throw new Refusal(Codes.Refused, "Pomocnika zainstalowało inne konto Windowsa i działa tylko dla niego.");
                        throw new Refusal(Codes.Failed, "Usługa pomocnika jest niedostępna: " + new Win32Exception(e).Message);
                    }
                    bool started = false;
                    while (true)
                    {
                        SERVICE_STATUS_PROCESS s = Status(service);
                        if (s.State == RUNNING && s.ProcessId != 0) return s.ProcessId;
                        if (s.State == STOPPED)
                        {
                            if (started) throw new Refusal(Codes.Failed, WhyStopped(s));
                            if (StartService(service, 0, IntPtr.Zero)) started = true;
                            else
                            {
                                int e = Marshal.GetLastWin32Error();
                                // The end of the previous run and a start by another agent are only a matter of waiting.
                                if (e != ERROR_ALREADY_RUNNING && e != ERROR_CANNOT_ACCEPT_CTRL) throw new Refusal(Codes.Failed, "Usługa pomocnika nie wystartowała: " + new Win32Exception(e).Message);
                            }
                        }
                        if (time.ElapsedMilliseconds > timeoutMs) throw new Refusal(Codes.Failed, "Usługa pomocnika nie wystartowała na czas.");
                        Thread.Sleep(50);
                    }
                }
            }
        }

        static string WhyStopped(SERVICE_STATUS_PROCESS s)
        {
            if (s.Win32ExitCode == ERROR_SERVICE_SPECIFIC) return ExitCode.Text((int)s.SpecificExitCode);
            return "Usługa pomocnika zatrzymała się zaraz po starcie: " + new Win32Exception((int)s.Win32ExitCode).Message;
        }
    }
}
