// rs-service.exe: the service with rights (T1). It starts when the agent asks for it and ends by itself a minute after the
// last client, so nothing of the program works in the background (D4).
using System;
using System.IO;
using System.Threading;

namespace RegulatedSpace
{
    public static class ServiceProgram
    {
        public static int Main(string[] args)
        {
            Hardening.Apply();
#if RS_TEST
            if (args.Length == 2 && args[0] == "selftest-guard") return GuardSelfTest.Run(args[1]);
#endif
            return ServiceHost.Run(new HelperService()) ? 0 : ExitCode.Arguments;
        }
    }

    public sealed class HelperService : IServiceWork
    {
        Scans scans;
        PipeServer server;

        public int Begin()
        {
            string why;
            try
            {
                Folders.Hold();
                why = Folders.DistrustData();
            }
            catch (System.ComponentModel.Win32Exception e) { why = e.Message; }
            // Without the folder there is no log either: the reason is only in the exit code.
            if (why != null) return ExitCode.ServiceFolder;
            Log.Init(Places.LogFolder + "\\service.log");
            Config config;
            try { config = Config.Load(); }
            catch (Exception e)
            {
                Log.Error("ustawienia: " + e.Message);
                return ExitCode.ServiceConfig;
            }
            // The guard of paths reads folders whose rights leave Windows itself out.
            if (!Hardening.Privilege("SeBackupPrivilege")) Log.Warn("brak uprawnienia SeBackupPrivilege");
            Scans.Clean();
            Tickets.DropExpired();
            scans = new Scans();
            Commands commands = new Commands(config, scans);
            server = new PipeServer(config.Owner, commands.OnLine, scans.ClientGone, scans.BusyFor);
            if (!server.Open()) return ExitCode.ServicePipe;
            Log.Info("start " + Build.Version + ", proces " + Native.GetCurrentProcessId());
            return 0;
        }

        public void Work(WaitHandle stop)
        {
            long idle = 0;
            const int step = 500;
            while (!stop.WaitOne(step))
            {
                if (server.Count > 0 || scans.Busy) idle = 0;
                else if ((idle += step) >= Names.IdleMs)
                {
                    Log.Info("bez klientów od " + idle / 1000 + " s – koniec");
                    return;
                }
            }
            Log.Info("zatrzymanie na polecenie Windowsa");
        }

        public void End()
        {
            if (server != null) server.Dispose();
            if (scans != null)
            {
                scans.Dispose();
                Scans.Clean();
            }
        }
    }
}
