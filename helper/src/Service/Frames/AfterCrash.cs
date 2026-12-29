// While the frames are measured, Windows is asked to start the service again should it end without a word. PresentMon goes
// with the service (they share a job), but its session of events belongs to Windows and would stay until the next start of the
// computer; the service closes it as soon as it is back, and then ends by itself like always.
using System;
using System.Runtime.InteropServices;

namespace RegulatedSpace
{
    public static class AfterCrash
    {
        const int FAILURE_ACTIONS = 2, NONE = 0, RESTART = 1;
        const int WaitMs = 1000, ForgetSeconds = 60;

        [StructLayout(LayoutKind.Sequential)]
        struct SERVICE_FAILURE_ACTIONS
        {
            public int ResetPeriod;
            public IntPtr RebootMessage, Command;
            public int Count;
            public IntPtr Actions;
        }

        [DllImport("advapi32.dll", SetLastError = true, CharSet = CharSet.Unicode)]
        static extern bool ChangeServiceConfig2(ServiceHandle service, int level, ref SERVICE_FAILURE_ACTIONS info);

        /// <summary>
        /// `again`: a second after the end, however often that happens, but not when it ends over and over within a minute. Otherwise
        /// never, as rs-setup left it.
        /// </summary>
        public static void Start(bool again)
        {
            using (ServiceHandle manager = ServiceControl.OpenSCManager(null, null, ServiceControl.SC_MANAGER_CONNECT))
            using (ServiceHandle s = ServiceControl.OpenService(manager, Names.Service, ServiceControl.CHANGE_CONFIG | ServiceControl.START))
            {
                IntPtr actions = Marshal.AllocHGlobal(24);
                try
                {
                    // Three SC_ACTION: the first failure, the next one, and every one after it.
                    Marshal.Copy(new[] { RESTART, WaitMs, RESTART, WaitMs, NONE, 0 }, 0, actions, 6);
                    SERVICE_FAILURE_ACTIONS f = new SERVICE_FAILURE_ACTIONS();
                    f.ResetPeriod = again ? ForgetSeconds : 0;
                    f.Count = again ? 3 : 0;
                    f.Actions = actions;
                    if (s.IsInvalid || !ChangeServiceConfig2(s, FAILURE_ACTIONS, ref f)) Log.Warn("ponowny start po awarii: błąd " + Marshal.GetLastWin32Error());
                }
                finally { Marshal.FreeHGlobal(actions); }
            }
        }
    }
}
