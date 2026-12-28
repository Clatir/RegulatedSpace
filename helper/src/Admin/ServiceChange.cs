// The change of a service Windows has consented to (D24), and its undoing. What to do is in the journal, in the change that
// waits for this ticket; whether it may be done is judged here once more.
using System;

namespace RegulatedSpace
{
    public static class ServiceChange
    {
        static ChangeRecord Take(Ticket ticket, string state)
        {
            ChangeRecord r = ChangeJournal.ByTicket(ticket.Id);
            if (r == null || r.State != state || !r.Consent || r.Parts.Count != 1 || r.Parts[0].Kind != ChangePart.Service) throw new Stop(ExitCode.NoTicket, "zmiana czekająca na ten bilet");
            r.Ticket = null;
            return r;
        }

        public static int Set(Ticket ticket)
        {
            ChangeRecord r = Take(ticket, ChangeState.Waiting);
            ChangePart p = r.Parts[0];
            try
            {
                ServiceFacts f = ServiceRules.Judge(p.Key, p.Name);
                ServiceRules.NeedLess(f, p.Name);
                if (!f.Consent) throw new Refusal(Codes.Refused, "ta usługa nie wymaga zgody");
            }
            catch (Refusal e)
            {
                ChangeJournal.Drop(r.Id);
                throw new Stop(ExitCode.NotAllowed, p.Key + ": " + e.Message);
            }
            if (ServiceSettings.Now(p.Key) != p.Before)
            {
                ChangeJournal.Drop(r.Id);
                throw new Stop(ExitCode.ChangedMeanwhile, p.Key);
            }
            r.At = Tickets.NowMs();
            // Between the question and the consent it may have started or stopped.
            ServiceFollow.Expect(r);
            return Move(r, p, p.After, ChangeState.Pending, ChangeState.Active);
        }

        public static int Undo(Ticket ticket)
        {
            ChangeRecord r = Take(ticket, ChangeState.Active);
            ChangePart p = r.Parts[0];
            if (ServiceSettings.Now(p.Key) != p.After) throw new Stop(ExitCode.ChangedMeanwhile, p.Key);
            return Move(r, p, p.Before, ChangeState.Undoing, ChangeState.Undone);
        }

        /// <summary>With the start as it is, so the journal knows nothing of it. What may be stopped is judged once more.</summary>
        public static int OnlyStop(Ticket ticket)
        {
            string key = Json.Str(ticket.Body, "service");
            try { ServiceRules.Judge(key, null); }
            catch (Refusal e) { throw new Stop(ExitCode.NotAllowed, key + ": " + e.Message); }
            string why = ServicePower.Stop(key);
            Log.Info("usługa " + key + ": " + (why ?? "zatrzymana"));
            return why == null ? ExitCode.Ok : ExitCode.ServiceRuns;
        }

        static int Move(ChangeRecord r, ChangePart p, string to, string during, string end)
        {
            string from = ServiceSettings.Now(p.Key);
            r.State = during;
            ChangeJournal.Save(r);
            try { ServiceSettings.Put(p.Key, to); }
            catch (Exception e)
            {
                Log.Error(p.Key + ": " + e);
                ServiceSettings.Put(p.Key, from);
                r.State = during == ChangeState.Undoing ? ChangeState.Active : ChangeState.Undone;
                ChangeJournal.Save(r);
                return ExitCode.ServiceChange;
            }
            if (end == ChangeState.Active) p.After = ServiceSettings.Now(p.Key);
            else r.Note = null;
            r.State = end;
            ChangeJournal.Save(r);
            Log.Info("usługa " + p.Key + ": " + from + " → " + ServiceSettings.Now(p.Key));
            // The change holds whatever becomes of this; what did not work is in its note.
            if (end == ChangeState.Active ? !ServiceFollow.Stops(r) : !ServiceFollow.Starts(r)) return ExitCode.Ok;
            if (end == ChangeState.Active) ServiceFollow.Stop(r);
            else ServiceFollow.Start(r);
            if (r.Note != null) Log.Warn("usługa " + p.Key + ": " + r.Note);
            ChangeJournal.Save(r);
            return ExitCode.Ok;
        }
    }
}
