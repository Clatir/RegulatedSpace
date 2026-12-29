// The part of the service in the quarantine of network disks (docs/kontrakty.md 10). LocalSystem has no account on another
// computer, so the agent weighs and removes; here is only what an ordinary program must not be able to make by itself: the
// ticket for the consent of Windows, and the answer whether that consent was given to exactly this and not used yet.
using System;
using System.Collections.Generic;

namespace RegulatedSpace
{
    public static class NetTickets
    {
        const string Proof = "proof";
        const int MostThings = 20000;
        const long MostNumber = 1L << 53;

        static string ProofOf(Dictionary<string, object> args)
        {
            string proof = Json.Str(args, Proof);
            if (!NetMeta.ValidProof(proof)) throw new Refusal(Codes.Argument, "Nieprawidłowy skrót zawartości.");
            return proof;
        }

        static long Number(Dictionary<string, object> args, string key, long least, long most)
        {
            long n = Json.Long(args, key, -1);
            if (n < least || n > most) throw new Refusal(Codes.Argument, "Nieprawidłowa liczba „" + key + "”.");
            return n;
        }

        static string SidOf(Client c)
        {
            string sid = null;
            c.As(delegate(ClientAccount who) { sid = who.Sid; });
            return sid;
        }

        /// <summary>The numbers are those the agent has weighed: nobody here can look, and the removal compares what lies there with `proof`.</summary>
        public static Action Ticket(Client c, Dictionary<string, object> args, JObj r)
        {
            Number(args, "count", 1, MostThings);
            long files = Number(args, "files", 0, MostNumber), bytes = Number(args, "bytes", 0, MostNumber);
            string proof = ProofOf(args), summary = QuarantineWords.NetSummary(files, bytes);
            Ticket t = Tickets.Create(QuarantineConsent.Net, summary, new JObj().Set(QuarantineConsent.Client, SidOf(c)).Set(Proof, proof));
            r.Set("ticketId", t.Id).Set("summary", summary);
            return null;
        }

        /// <summary>„Yes” once: whatever the answer is, this consent is used up by it.</summary>
        public static Action Consent(Client c, Dictionary<string, object> args, JObj r)
        {
            string proof = ProofOf(args), id = Json.Str(args, "ticketId");
            if (!Tickets.ValidId(id)) throw new Refusal(Codes.Argument, "Nieprawidłowy numer zgody.");
            Ticket t;
            try { t = QuarantineConsent.Take(id, QuarantineConsent.Net, SidOf(c)); }
            catch (Refusal e)
            {
                if (e.Code != Codes.Missing) throw;
                // The things themselves are not what is missing.
                throw new Refusal(Codes.Consent, "Nie ma zgody Windowsa na to usunięcie albo została już wykorzystana. Nic nie zostało usunięte. Spróbuj jeszcze raz.");
            }
            if (Json.Str(t.Body, Proof) != proof) throw new Refusal(Codes.Changed, ExitCode.Text(QuarantineExit.OtherContent));
            return null;
        }
    }
}
