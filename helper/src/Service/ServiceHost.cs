// The service's conversation with Windows' service manager. Not System.ServiceProcess: that one hides our exit codes and
// writes to the event log, and the agent needs to say why the service did not start.
using System;
using System.ComponentModel;
using System.Runtime.InteropServices;
using System.Threading;

namespace RegulatedSpace
{
    public interface IServiceWork
    {
        /// <summary>Prepares everything a client needs; returns 0 or an exit code of ExitCode. Windows says „running” only after it.</summary>
        int Begin();
        /// <summary>Works until `stop` is set or there is nothing left to do.</summary>
        void Work(WaitHandle stop);
        void End();
    }

    public static class ServiceHost
    {
        const int SERVICE_CONTROL_STOP = 1, SERVICE_CONTROL_INTERROGATE = 4, SERVICE_CONTROL_SHUTDOWN = 5;
        const int ERROR_CALL_NOT_IMPLEMENTED = 120;
        const uint ERROR_SERVICE_SPECIFIC = 1066;
        const uint ACCEPT_STOP = 1, ACCEPT_SHUTDOWN = 4;

        [StructLayout(LayoutKind.Sequential)]
        struct SERVICE_STATUS
        {
            public uint Type, State, Controls, Win32ExitCode, SpecificExitCode, CheckPoint, WaitHint;
        }

        delegate void ServiceMain(int count, IntPtr args);
        delegate int Handler(int control, int eventType, IntPtr data, IntPtr context);

        [DllImport("advapi32.dll", SetLastError = true, CharSet = CharSet.Unicode)] static extern bool StartServiceCtrlDispatcher(IntPtr table);
        [DllImport("advapi32.dll", SetLastError = true, CharSet = CharSet.Unicode)] static extern IntPtr RegisterServiceCtrlHandlerEx(string name, Handler handler, IntPtr context);
        [DllImport("advapi32.dll", SetLastError = true)] static extern bool SetServiceStatus(IntPtr service, ref SERVICE_STATUS status);

        static readonly ManualResetEvent stop = new ManualResetEvent(false);
        static readonly object Gate = new object();
        static IServiceWork work;
        static IntPtr service;
        static uint state;
        // Windows calls them from outside: the collector must not take them.
        static ServiceMain main;
        static Handler handler;

        /// <summary>Returns when the service has stopped; false = the program was not started by the service manager.</summary>
        public static bool Run(IServiceWork what)
        {
            work = what;
            main = Main_;
            handler = Control;
            IntPtr name = Marshal.StringToHGlobalUni(Names.Service);
            IntPtr table = Marshal.AllocHGlobal(4 * IntPtr.Size);
            Marshal.WriteIntPtr(table, 0, name);
            Marshal.WriteIntPtr(table, IntPtr.Size, Marshal.GetFunctionPointerForDelegate(main));
            Marshal.WriteIntPtr(table, 2 * IntPtr.Size, IntPtr.Zero);
            Marshal.WriteIntPtr(table, 3 * IntPtr.Size, IntPtr.Zero);
            return StartServiceCtrlDispatcher(table);
        }

        static void Say(uint next, uint specific, uint hintMs)
        {
            lock (Gate)
            {
                state = next;
                SERVICE_STATUS s = new SERVICE_STATUS();
                s.Type = 0x10;
                s.State = next;
                s.Controls = next == ServiceControl.RUNNING ? ACCEPT_STOP | ACCEPT_SHUTDOWN : 0;
                s.Win32ExitCode = specific == 0 ? 0 : ERROR_SERVICE_SPECIFIC;
                s.SpecificExitCode = specific;
                s.WaitHint = hintMs;
                s.CheckPoint = hintMs == 0 ? 0u : 1u;
                SetServiceStatus(service, ref s);
            }
        }

        static int Control(int control, int eventType, IntPtr data, IntPtr context)
        {
            switch (control)
            {
                case SERVICE_CONTROL_STOP:
                case SERVICE_CONTROL_SHUTDOWN:
                    Say(ServiceControl.STOP_PENDING, 0, 15000);
                    stop.Set();
                    return 0;
                case SERVICE_CONTROL_INTERROGATE:
                    return 0;
                default:
                    return ERROR_CALL_NOT_IMPLEMENTED;
            }
        }

        static void Main_(int count, IntPtr args)
        {
            service = RegisterServiceCtrlHandlerEx(Names.Service, handler, IntPtr.Zero);
            if (service == IntPtr.Zero) return;
            Say(ServiceControl.START_PENDING, 0, 15000);
            int code;
            try { code = work.Begin(); }
            catch (Exception e)
            {
                Log.Error("start: " + e);
                code = ExitCode.Unexpected;
            }
            if (code == 0)
            {
                Say(ServiceControl.RUNNING, 0, 0);
                try { work.Work(stop); }
                catch (Exception e)
                {
                    Log.Error("praca: " + e);
                    code = ExitCode.Unexpected;
                }
                Say(ServiceControl.STOP_PENDING, 0, 15000);
            }
            try { work.End(); }
            catch (Exception e) { Log.Error("koniec: " + e); }
            Say(ServiceControl.STOPPED, (uint)code, 0);
        }
    }
}
