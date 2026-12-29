// The change of a service Windows has consented to (D24), its stopping, and the way back. What to do is in the journal, in the
// change that waits for this ticket; whether it may be done is judged here once more.
using System;

namespace RegulatedSpace
{
    public static class ServiceChange
    {
        static IDisposable Turn()
        {
            try { return ChangeJournal.Alone(); }
            catch (Refusal e) { throw new Stop(ExitCode.ChangeBusy, e.Message); }
        }

        static ChangeRecord Take(Ticket ticket, params string[] states)
        {
            ChangeRecord r = ChangeJournal.ByTicket(ticket.Id);
            if (r == null || Array.IndexOf(states, r.State) < 0 || !r.Consent || r.OfService == null) throw new Stop(ExitCode.NoTicket, "zmiana czekająca na ten bilet");
            r.Ticket = null;
            return r;
        }

        /// <summary>
        /// null = it may be done: the service may have become another program's since the question. Never within the turn: this
        /// opens the file of the service, and a program that holds it would hold every other change as well.
        /// </summary>
        static Refusal Judge(Ticket ticket)
        {
            ChangeRecord r = Take(ticket, ChangeState.Waiting);
            ChangePart p = r.OfService;
            // Of a service only stopped there is no start to judge.
            string start = p.Kind == ChangePart.Stop ? null : p.Name;
            try
            {
                ServiceFacts f = ServiceRules.Judge(p.Key, start, r.StopNow);
                if (start != null) ServiceRules.NeedLess(f, start);
                return f.Consent ? null : new Refusal(Codes.Refused, "ta usługa nie wymaga zgody");
            }
            catch (Refusal e) { return e; }
        }

        /// <summary>The change that waits for this ticket, in its turn; `no` = what Judge has said.</summary>
        static ChangeRecord Judged(Ticket ticket, Refusal no)
        {
            ChangeRecord r = Take(ticket, ChangeState.Waiting);
            if (no == null) return r;
            ChangeJournal.Drop(r.Id);
            throw new Stop(ExitCode.NotAllowed, r.OfService.Key + ": " + no.Message);
        }

        public static int Set(Ticket ticket)
        {
            Refusal no = Judge(ticket);
            ChangeRecord r;
            using (Turn())
            {
                r = Judged(ticket, no);
                ChangePart p = r.OfService;
                if (ServiceSettings.Now(p.Key) != p.Before)
                {
                    ChangeJournal.Drop(r.Id);
                    throw new Stop(ExitCode.ChangedMeanwhile, p.Key);
                }
                r.At = Tickets.NowMs();
                // Between the question and the consent it may have started or stopped.
                ServiceFollow.Expect(r);
                if (!Move(r, p.After, ChangeState.Pending, ChangeState.Active)) return ExitCode.ServiceChange;
            }
            // The change holds whatever becomes of this; changes.list says what did not work.
            ServiceFollow.Run(r);
            return ExitCode.Ok;
        }

        /// <summary>No more than the consent said: with `back` the start is put back too, otherwise the service is only started.</summary>
        public static int Undo(Ticket ticket)
        {
            ChangeRecord r;
            using (Turn())
            {
                r = Take(ticket, ChangeState.Active, ChangeState.Undone);
                ChangePart p = r.OfService;
                string now = ServiceSettings.Now(p.Key);
                bool back = !r.OnlyStop && !ServiceSettings.Same(now, p.Before);
                if (now == null || (back && (now != p.After || !Json.Bool(ticket.Body, "back", false)))) throw new Stop(ExitCode.ChangedMeanwhile, p.Key);
                ServiceFollow.ExpectBack(r);
                if (!back)
                {
                    r.State = ChangeState.Undone;
                    ChangeJournal.Save(r);
                }
                else if (!Move(r, p.Before, ChangeState.Undoing, ChangeState.Undone)) return ExitCode.ServiceChange;
            }
            ServiceFollow.Run(r);
            return ExitCode.Ok;
        }

        public static int OnlyStop(Ticket ticket)
        {
            Refusal no = Judge(ticket);
            ChangeRecord r;
            using (Turn())
            {
                r = Judged(ticket, no);
                if (!r.OnlyStop) throw new Stop(ExitCode.NoTicket, "zatrzymanie czekające na ten bilet");
                r.At = Tickets.NowMs();
                ServiceFollow.Expect(r);
                // It has stopped by itself, so there is nothing to do and nothing to undo.
                if (!r.OfService.Running) { ChangeJournal.Drop(r.Id); return ExitCode.Ok; }
                r.State = ChangeState.Active;
                ChangeJournal.Save(r);
            }
            r = ServiceFollow.Run(r);
            return ServiceFollow.NoteNow(r, r.State) == null ? ExitCode.Ok : ExitCode.ServiceRuns;
        }

        /// <summary>false = Windows did not take it. The entry then says so, or stays half done and the service looks for itself.</summary>
        static bool Move(ChangeRecord r, string to, string during, string end)
        {
            ChangePart p = r.OfService;
            string from = ServiceSettings.Now(p.Key), was = during == ChangeState.Undoing ? ChangeState.Active : ChangeState.Undone;
            r.State = during;
            ChangeJournal.Save(r);
            try { ServiceSettings.Put(p.Key, to); }
            catch (Exception e)
            {
                Log.Error(p.Key + ": " + e);
                if (ServiceSettings.Now(p.Key) != from) ServiceSettings.Put(p.Key, from);
                if (ServiceSettings.Now(p.Key) != from) return false;
                r.State = was;
                ChangeJournal.Save(r);
                return false;
            }
            if (end == ChangeState.Active) p.After = ServiceSettings.Now(p.Key);
            r.State = end;
            ChangeJournal.Save(r);
            Log.Info("usługa " + p.Key + ": " + from + " → " + ServiceSettings.Now(p.Key));
            return true;
        }
    }
}
