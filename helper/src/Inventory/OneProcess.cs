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

        /// <summary>
        /// The process the window means, judged. It is held before it is looked up: from then on its number belongs to nobody else, so
        /// what was judged is what is asked to close or ended. `h` null = Windows does not let this account look at it.
        /// </summary>
        static KnownProcess Need(long pid, string born, HeldProcess h, bool denied)
        {
            ProcessState p;
            if (h == null && !denied) throw Gone();
            Dictionary<long, ProcessState> all = ProcessTable.Read();
            if (!all.TryGetValue(pid, out p) || HeldProcess.Text(p.Created) != born) throw Gone();
            return KnownProcesses.Fresh(p, all);
        }

        /// <summary>`closed` false = it is still there: it may be asking about unsaved work, or only have hidden beside the clock.</summary>
        public static void Close(JObj r, long pid, string born, bool ack)
        {
            bool denied;
            using (HeldProcess h = HeldProcess.ToLook(pid, out denied))
            {
                KnownProcess k = Need(pid, born, h, denied);
                if (!k.Answer.Askable) throw new Refusal(k.Answer.Code, k.Answer.Why);
                // To end it the service would read the file first; a request to close goes out from here, with nobody to judge it.
                if (k.Unread) throw new Refusal(Codes.Busy, "Nie udało się odczytać pliku tego programu, więc nie wiadomo, czy to zabezpieczenia komputera. Zamknij jego okno samodzielnie.");
                if (k.Guard != null && !ack) throw new Refusal(Codes.Warning, k.Guard.Warning);
                if (h == null) throw new Refusal(QuarantineExit.Rights, "Ten program działa na innym koncie i Windows nie pozwala go stąd zamknąć. Zamknij jego okno samodzielnie.");
                ProgramWindows.AskToClose(pid);
                Stopwatch time = Stopwatch.StartNew();
                while (!h.Ended)
                {
                    if (time.ElapsedMilliseconds > WaitMs) { r.Set("closed", false); return; }
                    Thread.Sleep(100);
                }
                r.Set("closed", true);
            }
        }

        public static void Kill(long pid, string born)
        {
            bool denied, no;
            using (HeldProcess h = HeldProcess.ToLook(pid, out denied))
            {
                KnownProcess k = Need(pid, born, h, denied);
                if (k.Answer.Endable == ProcessAnswer.Never) throw new Refusal(k.Answer.Code, k.Answer.Why);
                using (HeldProcess end = h == null ? null : HeldProcess.ToEnd(pid, out no))
                {
                    // Held above, so it cannot be gone: Windows has refused.
                    if (end == null) throw new Refusal(QuarantineExit.Rights, "Ten proces działa z prawami administratora albo na innym koncie, więc zakończy go dopiero zgoda Windowsa.");
                    try { if (!end.End(WaitMs)) throw new Refusal(Codes.Failed, "Windows dostał polecenie, ale po 5 sekundach ten proces jeszcze jest."); }
                    catch (Win32Exception e) { throw new Refusal(Codes.Failed, "Windows nie zakończył tego procesu: " + e.Message); }
                }
            }
        }
    }
}
