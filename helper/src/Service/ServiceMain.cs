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
            if (args.Length == 4 && args[0] == "selftest-flush") return FlushSelfTest.Run(args[1], args[2], args[3]);
            if (args.Length == 3 && args[0] == "selftest-image") return FlushSelfTest.Image(args[1], args[2]);
            if (args.Length == 2 && args[0] == "selftest-volume") return VolumeSelfTest.Run(args[1]);
            if (args.Length == 1 && args[0] == "selftest-lock") return SleepingLock.SelfTest();
            if (args.Length == 1 && args[0] == "selftest-tasks") return TaskWatch.SelfTest();
            if (args.Length == 1 && args[0] == "selftest-tasks-again")
            {
                Console.Out.WriteLine(Scheduler.SelfTest());
                return 0;
            }
            if (args.Length == 2 && args[0] == "selftest-round") return FlushSelfTest.Round(args[1]);
#endif
            return ServiceHost.Run(new HelperService()) ? 0 : ExitCode.Arguments;
        }
    }

    public sealed class HelperService : IServiceWork
    {
        /// <summary>
        /// How long a client may say nothing with nothing of its own at work. Longer than anything between two commands of the
        /// window can take: a ticket is good for 10 minutes, and the copy of a scan's result is a matter of seconds.
        /// </summary>
        const long SilentMs = 30 * 60 * 1000;

        Scans scans;
        Commands commands;
        PipeServer server;

        public int Begin()
        {
            string why;
            try { why = Folders.Hold(); }
            catch (Stop e) { return e.Code; }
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
            TaskWatch.Begin();
            scans = new Scans();
            commands = new Commands(config, scans);
            server = new PipeServer(config.Owner, commands.OnLine, delegate(Client c) { scans.ClientGone(c); commands.Frames.ClientGone(c); }, scans.BusyFor);
            if (!server.Open()) return ExitCode.ServicePipe;
            Log.Info("start " + Build.Version + ", proces " + Native.GetCurrentProcessId());
            return 0;
        }

        static long Silence()
        {
#if RS_TEST
            if (File.Exists(Places.Data + "\\krotkie-milczenie")) return 4000;
#endif
            return SilentMs;
        }

        public void Work(WaitHandle stop)
        {
            long idle = 0;
            const int step = 500;
            while (!stop.WaitOne(step))
            {
                server.DropSilent(Silence());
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
            if (commands != null) commands.Frames.Dispose();
            if (scans != null)
            {
                scans.Dispose();
                Scans.Clean();
            }
        }
    }
}
