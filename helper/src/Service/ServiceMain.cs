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
        /// <summary>
        /// How long a client may say nothing with nothing of its own at work. Longer than anything between two commands of the
        /// window can take: a ticket is good for 10 minutes, and the copy of a scan's result is a matter of seconds.
        /// </summary>
        const long SilentMs = 30 * 60 * 1000;

        Scans scans;
        PipeServer server;
        Commands commands;
        /// <summary>Somebody got rights to the data folder while the service was running.</summary>
        volatile bool distrusted;

        public int Begin()
        {
            // Without the folder there is no log either: the reason is only in the exit code.
            if (!Trusted()) return ExitCode.ServiceFolder;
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
            commands = new Commands(config, scans);
            server = new PipeServer(config.Owner, OnLine, scans.ClientGone, scans.BusyFor);
            if (!server.Open()) return ExitCode.ServicePipe;
            Log.Info("start " + Build.Version + ", proces " + Native.GetCurrentProcessId());
            return 0;
        }

        static bool Trusted()
        {
            try { return Folders.DistrustData() == null; }
            catch (System.ComponentModel.Win32Exception) { return false; }
        }

        /// <summary>
        /// „Kontynuuj” in the Explorer gives an account full rights to the data folder also while the service runs. The service
        /// opens everything in it by name, so before each command it looks again; that takes less than a millisecond.
        /// </summary>
        void OnLine(Client client, string line)
        {
            if (!distrusted && !Trusted())
            {
                distrusted = true;
                // As at the start: a line of it could already land in a file of somebody else's choice.
                Log.Init(null);
            }
            if (!distrusted) { commands.OnLine(client, line); return; }
            long id = 0;
            try { id = Json.Long(Json.ParseObject(line), "id", 0); }
            catch (FormatException) { }
            client.Send(Lines.No(id, Codes.Failed, ExitCode.Text(ExitCode.ServiceFolder)));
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
                // A command that has begun ends, for half a change is worse; a scan does not: it would write into that folder. The
                // next start says why there is no service.
                if (distrusted && !server.Working) return;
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
            if (scans != null)
            {
                scans.Dispose();
                if (!distrusted) Scans.Clean();
            }
        }
    }
}
