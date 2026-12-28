// The end of a process Windows has consented to. The ticket names it by its number, its time of birth and its file; all three
// are compared, and everything is judged once more, on the handle that then ends it.
using System;
using System.ComponentModel;

namespace RegulatedSpace
{
    public static class ProcessEnd
    {
        const int WaitMs = 10000;

        public static int Run(Ticket ticket)
        {
            // An administrator has no rights to a process of another account until this one is switched on.
            if (!Hardening.Privilege("SeDebugPrivilege")) Log.Warn("brak uprawnienia SeDebugPrivilege");
            long pid = Json.Long(ticket.Body, "pid", 0);
            string program = Json.Str(ticket.Body, "program");
            bool denied;
            using (HeldProcess p = HeldProcess.ToEnd(pid, out denied))
            {
                if (p == null) throw new Stop(denied ? ExitCode.ProcessLeft : ExitCode.ProcessGone, "proces " + pid);
                if (HeldProcess.Text(p.Born) != Json.Str(ticket.Body, "born") || p.Program == null || p.Program != program) throw new Stop(ExitCode.ProcessGone, "inny proces pod numerem " + pid);
                ProcessAnswer a = ProcessRules.Judge(ProcessLook.At(p, ServiceTable.All()));
                if (a.Endable == ProcessAnswer.Never) throw new Stop(ExitCode.ProcessRefused, program + ": " + a.Why);
                try { if (!p.End(WaitMs)) throw new Stop(ExitCode.ProcessLeft, program); }
                catch (Win32Exception e) { throw new Stop(ExitCode.ProcessLeft, program + ": " + e.Message); }
            }
            Log.Info("zakończony proces " + pid + ": " + program);
            return ExitCode.Ok;
        }
    }
}
