// Stopping a service and starting it again (docs/kontrakty.md 5). What did not work comes back as a sentence, not as an error:
// the change of its start holds all the same. Services that need this one are never stopped with it.
using System;
using System.Collections.Generic;
using System.ComponentModel;
using System.Diagnostics;
using System.Runtime.InteropServices;
using System.Threading;

namespace RegulatedSpace
{
    public static class ServicePower
    {
        public const int WaitMs = 30000;
        public const int NotThere = 1060;
        const uint CONTROL_STOP = 1, PAUSED = 7;
        const int ERROR_ACCESS_DENIED = 5, ERROR_DEPENDENT_SERVICES_RUNNING = 1051, ERROR_INVALID_SERVICE_CONTROL = 1052, ERROR_SERVICE_REQUEST_TIMEOUT = 1053,
            ERROR_SERVICE_ALREADY_RUNNING = 1056, ERROR_SERVICE_CANNOT_ACCEPT_CTRL = 1061, ERROR_SERVICE_NOT_ACTIVE = 1062;

        [DllImport("advapi32.dll", SetLastError = true)]
        static extern bool ControlService(ServiceHandle service, uint control, [Out] uint[] status);
        [DllImport("advapi32.dll", SetLastError = true, CharSet = CharSet.Unicode)]
        static extern bool StartService(ServiceHandle service, int count, IntPtr args);

        static SERVICE_STATUS_PROCESS Status(string key)
        {
            using (ServiceHandle manager = Manager())
            using (ServiceHandle s = ServiceControl.OpenService(manager, key, ServiceControl.QUERY_STATUS))
            {
                if (s.IsInvalid) throw new Win32Exception();
                return ServiceControl.Status(s);
            }
        }

        /// <summary>The process it runs in; 0 = it does not run. A service that is just stopping still does.</summary>
        public static uint Pid(string key)
        {
            SERVICE_STATUS_PROCESS now = Status(key);
            return now.State == ServiceControl.STOPPED ? 0 : now.ProcessId;
        }

        static bool Up(SERVICE_STATUS_PROCESS now) { return now.State == ServiceControl.RUNNING || now.State == PAUSED; }

        /// <summary>It has started and is not stopping.</summary>
        public static bool Runs(string key) { return Up(Status(key)); }

        static ServiceHandle Manager()
        {
            ServiceHandle manager = ServiceControl.OpenSCManager(null, null, ServiceControl.SC_MANAGER_CONNECT);
            if (manager.IsInvalid) throw new Win32Exception();
            return manager;
        }

        /// <summary>null = nothing that runs needs it; otherwise the sentence, so that nobody is asked for a consent in vain.</summary>
        public static string Needed(string key)
        {
            using (ServiceHandle manager = Manager()) return Needed(manager, key);
        }

        static string Needed(ServiceHandle manager, string key)
        {
            List<string> names = ServiceTable.Needing(manager, key);
            if (names.Count == 0) return null;
            return names.Count == 1
                ? "Usługa nadal działa, bo potrzebuje jej usługa " + Words.Listed(names) + ". RegulatedSpace jej nie zatrzymuje."
                : "Usługa nadal działa, bo potrzebują jej usługi " + Words.Listed(names) + ". RegulatedSpace ich nie zatrzymuje.";
        }

        /// <summary>What Stop and Start give back when nobody wants it any more: how it ended is not known then.</summary>
        public const string NotWanted = "";

        /// <summary>
        /// null = it does not run any more; otherwise why it does. `wanted` is asked again before every step, because this may
        /// take half a minute. `asked`: it has taken the order, so it may still stop later.
        /// </summary>
        public static string Stop(string key, Func<bool> wanted, out bool asked)
        {
            asked = false;
            try
            {
                using (ServiceHandle manager = Manager())
                using (ServiceHandle s = ServiceControl.OpenService(manager, key, ServiceControl.QUERY_STATUS | ServiceControl.STOP))
                {
                    if (s.IsInvalid) return WhyRuns(Marshal.GetLastWin32Error());
                    Stopwatch time = Stopwatch.StartNew();
                    while (wanted())
                    {
                        SERVICE_STATUS_PROCESS now = ServiceControl.Status(s);
                        if (now.State == ServiceControl.STOPPED) return null;
                        // One that is just starting may take the order and forget it, as every service in .NET does.
                        if (!asked && Up(now))
                        {
                            string needed = Needed(manager, key);
                            if (needed != null) return needed;
                            if (ControlService(s, CONTROL_STOP, new uint[7])) asked = true;
                            else
                            {
                                int e = Marshal.GetLastWin32Error();
                                if (e == ERROR_SERVICE_NOT_ACTIVE) return null;
                                // It has the order and says nothing: it may still stop.
                                if (e == ERROR_SERVICE_REQUEST_TIMEOUT) asked = true;
                                // Some take no orders for a moment, and one that needs it may start in between.
                                if (e != ERROR_SERVICE_CANNOT_ACCEPT_CTRL && e != ERROR_DEPENDENT_SERVICES_RUNNING) return WhyRuns(e);
                            }
                        }
                        if (time.ElapsedMilliseconds > WaitMs)
                            return asked || now.State == ServiceControl.STOP_PENDING ? "Usługa dostała polecenie zatrzymania, ale po 30 sekundach nadal działa." : "Usługa nadal działa, bo nie przyjmuje teraz polecenia zatrzymania.";
                        Thread.Sleep(100);
                    }
                    return NotWanted;
                }
            }
            catch (Win32Exception e) { return WhyRuns(e.NativeErrorCode); }
        }

        static string WhyRuns(int error)
        {
            switch (error)
            {
                case ERROR_ACCESS_DENIED: return "Usługa nadal działa, bo jej program nie pozwala jej zatrzymać.";
                case ERROR_INVALID_SERVICE_CONTROL: return "Usługa nadal działa, bo jej program nie przyjmuje polecenia zatrzymania.";
                case ERROR_SERVICE_REQUEST_TIMEOUT: return "Usługa nadal działa, bo jej program nie odpowiada.";
                default: return "Usługa nadal działa: " + Sentence(error);
            }
        }

        /// <summary>
        /// null = it runs; otherwise why it does not. `wanted` as in Stop. `told`: the process that has taken the order to stop,
        /// 0 = none; its end is waited for as long as a start is, and then it is left running.
        /// </summary>
        public static string Start(string key, Func<bool> wanted, long told)
        {
            try
            {
                using (ServiceHandle manager = Manager())
                using (ServiceHandle s = ServiceControl.OpenService(manager, key, ServiceControl.QUERY_STATUS | ServiceControl.START))
                {
                    if (s.IsInvalid) return WhyStands(Marshal.GetLastWin32Error());
                    Stopwatch time = Stopwatch.StartNew();
                    bool started = false;
                    while (wanted())
                    {
                        SERVICE_STATUS_PROCESS now = ServiceControl.Status(s);
                        if (Up(now) && now.ProcessId != told) return null;
                        if (now.State == ServiceControl.STOPPED)
                        {
                            // A program that has nothing to do may end by itself right after its start: that is not a failure.
                            if (started) return now.Win32ExitCode == 0 ? null : WhyStands((int)now.Win32ExitCode);
                            if (StartService(s, 0, IntPtr.Zero)) started = true;
                            else
                            {
                                int e = Marshal.GetLastWin32Error();
                                if (e != ERROR_SERVICE_ALREADY_RUNNING && e != ERROR_SERVICE_CANNOT_ACCEPT_CTRL) return WhyStands(e);
                            }
                        }
                        if (time.ElapsedMilliseconds > WaitMs) return Up(now) ? null : "Usługa nie uruchomiła się w 30 sekund.";
                        Thread.Sleep(100);
                    }
                    return NotWanted;
                }
            }
            catch (Win32Exception e) { return WhyStands(e.NativeErrorCode); }
        }

        static string WhyStands(int error) { return "Usługa się nie uruchomiła: " + Sentence(error); }

        static string Sentence(int error) { return new Win32Exception(error).Message.TrimEnd('.', ' ') + "."; }
    }
}
