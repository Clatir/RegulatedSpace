// process.close and process.kill: one process of the list of „Co zamula”, named by its number and its time of birth, with the
// rights of this account alone. What needs more goes through the service and Windows' consent (process.ticket).
using System;
using System.Collections.Generic;
using System.ComponentModel;
using System.Diagnostics;
using System.Threading;

namespace RegulatedSpace
{
    public static class OneProcess
    {
        const int WaitMs = 5000;

        static Refusal Gone() { return new Refusal(Codes.Missing, "Ten proces już się zakończył."); }

        static KnownProcess Need(long pid, string born)
        {
            Dictionary<long, ProcessState> all = ProcessTable.Read();
            ProcessState p;
            if (!all.TryGetValue(pid, out p) || HeldProcess.Text(p.Created) != born) throw Gone();
            return KnownProcesses.Fresh(p, all);
        }

        /// <summary>`closed` false = it is still there: it may be asking about unsaved work, or only have hidden beside the clock.</summary>
        public static void Close(JObj r, long pid, string born, bool ack)
        {
            KnownProcess k = Need(pid, born);
            if (!k.Answer.Askable) throw new Refusal(Codes.Refused, k.Answer.Why);
            if (k.Guard != null && !ack) throw new Refusal(Codes.Warning, k.Guard.Warning);
            ProgramWindows.AskToClose(pid);
            Stopwatch time = Stopwatch.StartNew();
            while (!Ended(pid, k.Born))
            {
                if (time.ElapsedMilliseconds > WaitMs) { r.Set("closed", false); return; }
                Thread.Sleep(100);
            }
            r.Set("closed", true);
        }

        static bool Ended(long pid, long born)
        {
            bool denied;
            using (HeldProcess h = HeldProcess.ToLook(pid, out denied))
            {
                if (h != null) return h.Born != born || h.Ended;
                if (!denied) return true;
            }
            ProcessState p;
            return !ProcessTable.Read().TryGetValue(pid, out p) || p.Created != born;
        }

        public static void Kill(long pid, string born)
        {
            KnownProcess k = Need(pid, born);
            if (k.Answer.Endable == ProcessAnswer.Never) throw new Refusal(Codes.Refused, k.Answer.Why);
            bool denied;
            // Held first and compared then: what was judged above is what ends.
            using (HeldProcess h = HeldProcess.ToEnd(pid, out denied))
            {
                if (h == null && denied) throw new Refusal(QuarantineExit.Rights, "Ten proces działa z prawami administratora albo na innym koncie, więc zakończy go dopiero zgoda Windowsa.");
                if (h == null || h.Born != k.Born) throw Gone();
                try { if (!h.End(WaitMs)) throw new Refusal(Codes.Failed, "Windows dostał polecenie, ale po 5 sekundach ten proces jeszcze jest."); }
                catch (Win32Exception e) { throw new Refusal(Codes.Failed, "Windows nie zakończył tego procesu: " + e.Message); }
            }
        }
    }
}
