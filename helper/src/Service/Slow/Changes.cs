// The changes of the autostart, tasks and services (docs/kontrakty.md 5): one at a time, first in the journal, then in the
// system, and back again exactly as it was. What a change of the user's own registry needs is done as the user.
using System;
using System.Collections.Generic;
using System.Threading;
using Microsoft.Win32.SafeHandles;

namespace RegulatedSpace
{
    public sealed class Changes
    {
        const int WaitMs = 15000;
        /// <summary>rs-admin works on a change in its own process; one it has just touched is still its.</summary>
        const long AdminMs = 60000;

        readonly object gate = new object();

        sealed class Turn : IDisposable
        {
            readonly object gate;
            public Turn(object gate)
            {
                if (!Monitor.TryEnter(gate, WaitMs)) throw new Refusal(Codes.Busy, "Trwa inna zmiana. Spróbuj za chwilę.");
                this.gate = gate;
            }
            public void Dispose() { Monitor.Exit(gate); }
        }

        public IDisposable Alone() { return new Turn(gate); }

        /// <summary>Runs `work` for one place with the rights it calls for; the user's only as the user the record belongs to.</summary>
        static void With(Client c, ChangeRecord r, ChangePart p, Action work)
        {
            if (!p.OfUser) { work(); return; }
            c.As(delegate(ClientAccount who)
            {
                if (who.Sid != r.Account) throw new Refusal(Codes.Refused, "Tę zmianę zrobiło inne konto Windowsa.");
                work();
            });
        }

        static bool Unfinished(ChangeRecord r) { return r.State == ChangeState.Pending || r.State == ChangeState.Undoing; }

        static bool WithAdmin(ChangeRecord r)
        {
            long age = Tickets.NowMs() - r.TouchedAt;
            return r.Consent && Unfinished(r) && age >= 0 && age < AdminMs;
        }

        /// <summary>
        /// The state the system itself shows; null = it cannot be read now, `r.Trouble` says why, and nothing may be saved.
        /// `settle`: the change was interrupted, so the record learns what is there.
        /// </summary>
        static string StateOf(Client c, ChangeRecord r, bool settle)
        {
            Holds[] h = new Holds[r.Parts.Count];
            r.Trouble = null;
            r.OnlyTask = false;
            for (int i = 0; i < h.Length; i++)
            {
                int at = i;
                Exception trouble = null;
                With(c, r, r.Parts[at], delegate() { h[at] = settle ? Parts.Settle(r.Parts[at], r.Account, out trouble) : Parts.Compare(r.Parts[at], r.Account, out trouble); });
                if (trouble == null) continue;
                Log.Warn("zmiana " + r.Id + ", " + r.Parts[at].Key + ": " + trouble.Message);
                r.Trouble = r.Trouble ?? Parts.Sentence(r.Parts[at], trouble);
            }
            if (r.Trouble != null) return null;
            int after = 0, before = 0;
            foreach (Holds x in h)
            {
                if (x == Holds.After) after++;
                if (x == Holds.Before) before++;
            }
            if (after == h.Length) return ChangeState.Active;
            if (before == h.Length) return ChangeState.Undone;
            // Each number of an add-on is a value of its own; „Cofnij” takes away those that are left.
            if (r.What == "addon" && after + before == h.Length)
            {
                r.Trouble = "Część tego dodatku jest znowu włączona. „Cofnij” włącza resztę.";
                return ChangeState.Active;
            }
            // Switched off, but the task that would start it later is not there: it is simply off.
            if (settle && after == 1 && before == h.Length - 1 && h[0] == Holds.After)
            {
                r.Parts.RemoveRange(1, h.Length - 1);
                r.Summary = r.FirstPartSummary;
                r.Delay = 0;
                return ChangeState.Active;
            }
            if (h.Length != 2 || r.Parts[1].Kind != ChangePart.Task) return ChangeState.Elsewhere;
            // Half of a delay is no longer as this program left it, but the other half still is: that much is still to be undone.
            if (h[1] == Holds.After)
            {
                r.OnlyTask = true;
                r.Trouble = StartupEntries.IsOff(r.Parts[0].Found)
                    ? "Ten program wyłączono poza RegulatedSpace, ale opóźniony start nadal go uruchamia. „Cofnij” usuwa opóźniony start i program nie będzie się uruchamiał."
                    : "Ten program włączono z powrotem poza RegulatedSpace, więc uruchamia się razem z Windowsem, a opóźniony start uruchamia go jeszcze raz. „Cofnij” usuwa opóźniony start i nie rusza niczego więcej.";
                return ChangeState.Active;
            }
            if (h[0] == Holds.After && h[1] == Holds.Before)
            {
                r.Trouble = "Zadanie opóźnionego startu usunięto poza RegulatedSpace, więc ten program nie uruchamia się wcale. „Cofnij” przywraca autostart.";
                return ChangeState.Active;
            }
            return ChangeState.Elsewhere;
        }

        /// <summary>The last state known of a change that cannot be read now. An interrupted one may have got through.</summary>
        static string Known(ChangeRecord r)
        {
            return Unfinished(r) ? ChangeState.Active : r.Seen ?? r.State;
        }

        static void Settle(Client c, ChangeRecord r)
        {
            string was = r.State, state = StateOf(c, r, true);
            // The next question or the next start of the service looks again.
            if (state == null) return;
            r.State = state;
            r.Ticket = null;
            ChangeJournal.Save(r);
            Log.Warn("przerwana zmiana " + r.Id + " (" + was + "): " + r.State);
        }

        /// <summary>
        /// At the start of the service. What lies in a user's own registry waits for that user's first question (Seen), because
        /// only the client can lend the rights to look there.
        /// </summary>
        public void Recover()
        {
            using (Alone())
            {
                foreach (ChangeRecord r in ChangeJournal.All())
                {
                    if (!Unfinished(r) || r.OfUser || WithAdmin(r)) continue;
                    try { Settle(null, r); }
                    catch (Exception e) { Log.Error("przerwana zmiana " + r.Id + ": " + e); }
                }
                ChangeJournal.Tidy();
            }
        }

        public static string SidOf(Client c)
        {
            string sid = null;
            c.As(delegate(ClientAccount who) { sid = who.Sid; });
            return sid;
        }

        /// <summary>The changes this client may know of, each with its true state (null = as StateOf); the interrupted ones are settled on the way.</summary>
        static List<KeyValuePair<ChangeRecord, string>> Seen(Client c, string sid)
        {
            int unreadable;
            return Seen(c, sid, out unreadable);
        }

        static List<KeyValuePair<ChangeRecord, string>> Seen(Client c, string sid, out int unreadable)
        {
            List<KeyValuePair<ChangeRecord, string>> seen = new List<KeyValuePair<ChangeRecord, string>>();
            foreach (ChangeRecord r in ChangeJournal.All(out unreadable))
            {
                if (r.State == ChangeState.Waiting || (r.OfUser && r.Account != sid)) continue;
                string state = r.State;
                if (WithAdmin(r)) state = StateOf(c, r, false);
                else if (Unfinished(r)) { Settle(c, r); state = Unfinished(r) ? null : r.State; }
                else if (state == ChangeState.Active)
                {
                    state = StateOf(c, r, false);
                    if (state != null) Note(r, state);
                }
                seen.Add(new KeyValuePair<ChangeRecord, string>(r, state));
            }
            return seen;
        }

        /// <summary>For the removal of the helper, which cannot look into a user's registry (ChangeJournal.InForce).</summary>
        static void Note(ChangeRecord r, string state)
        {
            string seen = state == ChangeState.Active ? null : state;
            if (r.Seen == seen) return;
            r.Seen = seen;
            try { ChangeJournal.Save(r); }
            catch (Exception e) { Log.Warn("zmiana " + r.Id + ": " + e.Message); }
        }

        public void List(Client c, JObj r)
        {
            List<object> entries = new List<object>(), gaps = new List<object>();
            List<KeyValuePair<ChangeRecord, string>> seen;
            int unreadable;
            using (Alone()) seen = Seen(c, SidOf(c), out unreadable);
            foreach (KeyValuePair<ChangeRecord, string> x in seen)
            {
                if (x.Value == ChangeState.Active && x.Key.Delay > 0) x.Key.Trouble = x.Key.Trouble ?? Outdated(c, x.Key);
                if (x.Value == ChangeState.Active || x.Value == ChangeState.Undone) x.Key.Trouble = x.Key.Trouble ?? ServiceFollow.NoteNow(x.Key);
                entries.Add(x.Key.ToJson(x.Value ?? Known(x.Key)));
            }
            if (unreadable > 0) gaps.Add(ServiceText.Unreadable(unreadable));
            foreach (string j in SetupNotes.Journals()) gaps.Add(ServiceText.NotTaken(Places.ProgramData + "\\" + j.Split('\\')[0]));
            r.Set("entries", entries).Set("gaps", gaps);
        }

        /// <summary>
        /// The delayed start opens what the entry opened on the day of the change. An update of the program may have moved its file
        /// or changed the entry since: then it is said, and „Cofnij” still works. null = all is as it was, as far as this computer
        /// can say: a program on a network is not looked for, because the client's other commands would wait for the answer.
        /// </summary>
        static string Outdated(Client c, ChangeRecord r)
        {
            try
            {
                if (Gone(c, r)) return "Nie ma już pliku „" + r.Program + "”, który otwiera opóźniony start, więc ten program nie uruchamia się wcale. Cofnij zmianę i opóźnij go jeszcze raz, jeśli nadal jest na liście autostartu.";
                if (StartupEntries.Written(r.Target, c.As) == r.Written) return null;
                return "Wpis tego programu w autostarcie ma teraz inne polecenie, a opóźniony start uruchamia poprzednie. Cofnij zmianę i opóźnij go jeszcze raz.";
            }
            catch (Exception e)
            {
                Refusal no = e as Refusal;
                if (no != null && no.Code == Codes.Missing) return "Nie ma już tego programu w autostarcie, ale opóźniony start nadal go uruchamia. „Cofnij” usuwa opóźniony start.";
                Log.Warn("zmiana " + r.Id + ", wpis: " + e.Message);
                return "Nie udało się sprawdzić, czy opóźniony start uruchamia nadal to samo, co wpis w autostarcie.";
            }
        }

        /// <summary>Only the name is looked up, on a disk of this computer and through no link: nobody can hold that back.</summary>
        static bool Gone(Client c, ChangeRecord r)
        {
            if (r.Program == null || r.Program.Length < 4 || r.Program[1] != ':') return false;
            string device = Volumes.Device(r.Program.Substring(0, 1));
            if (!Volumes.RealDisk(device)) return false;
            int status = 0;
            Action look = delegate()
            {
                SafeFileHandle h;
                status = NtFile.Open(null, device + r.Program.Substring(2), Native.FILE_READ_ATTRIBUTES, NtFile.FILE_OPEN, NtFile.FILE_OPEN_NO_RECALL | NtFile.FILE_COMPLETE_IF_OPLOCKED, Native.SHARE_ALL, null, out h);
                if (status >= 0) h.Dispose();
            };
            if (r.OfUser) c.As(delegate(ClientAccount who) { look(); });
            else look();
            return status == NtFile.STATUS_OBJECT_NAME_NOT_FOUND || status == NtFile.STATUS_OBJECT_PATH_NOT_FOUND;
        }

        public List<KeyValuePair<ChangeRecord, string>> InForce(Client c, string sid)
        {
            return Seen(c, sid).FindAll(delegate(KeyValuePair<ChangeRecord, string> x) { return x.Value == ChangeState.Active; });
        }

        public static ChangeRecord New(string account, string what, string target, string name)
        {
            ChangeRecord r = new ChangeRecord();
            r.Id = Guid.NewGuid().ToString("N");
            r.At = Tickets.NowMs();
            r.Account = account;
            r.What = what;
            r.Target = target;
            r.Name = name;
            return r;
        }

        /// <summary>
        /// Before a new change of `target`: one change in force at a time, so that „Cofnij” always leads back to the state from
        /// before this program. The older ones keep the state they have now for good. The answer: a change of which only our own
        /// task is left, to be given to Make; null = none.
        /// </summary>
        public static ChangeRecord NeedFree(Client c, string sid, string target)
        {
            ChangeRecord left = null;
            foreach (ChangeRecord r in ChangeJournal.All())
                if (r.State == ChangeState.Waiting && string.Equals(r.Target, target, StringComparison.OrdinalIgnoreCase)) ChangeJournal.Drop(r.Id);
            foreach (KeyValuePair<ChangeRecord, string> x in Seen(c, sid))
            {
                ChangeRecord r = x.Key;
                if (!string.Equals(r.Target, target, StringComparison.OrdinalIgnoreCase)) continue;
                if (WithAdmin(r)) throw new Refusal(Codes.Busy, "Ta zmiana właśnie trwa.");
                if (x.Value == null) throw new Refusal(Codes.Refused, r.Trouble);
                if (r.OnlyTask) { left = r; continue; }
                if (x.Value == ChangeState.Active) throw new Refusal(Codes.Refused, "RegulatedSpace już to zmienił. Najpierw cofnij poprzednią zmianę.");
                if (r.State != ChangeState.Active) continue;
                r.State = x.Value;
                r.Ticket = null;
                ChangeJournal.Save(r);
            }
            return left;
        }

        /// <summary>Removes the task that is all that is left of a delay; `end`: what the change is called from now on.</summary>
        static void DropTask(ChangeRecord r, string end)
        {
            r.State = ChangeState.Undoing;
            ChangeJournal.Save(r);
            Parts.Undo(r.Parts[1], r.Account);
            r.State = end;
            ChangeJournal.Save(r);
            Log.Info("zadanie zmiany " + r.Id + " usunięte: " + r.Target);
        }

        /// <summary>The change itself, once `left` (NeedFree) is gone. A failure on the way takes back what was already done.</summary>
        public static void Make(Client c, ChangeRecord r, ChangeRecord left)
        {
            if (left != null) DropTask(left, ChangeState.Elsewhere);
            r.State = ChangeState.Pending;
            ChangeJournal.Save(r);
            Breaks.Here("journal");
            try
            {
                for (int i = 0; i < r.Parts.Count; i++)
                {
                    ChangePart p = r.Parts[i];
                    With(c, r, p, delegate() { Parts.Do(p, r.Account); });
                    Breaks.Here("part" + (i + 1));
                }
            }
            catch (Exception e)
            {
                Log.Error("zmiana " + r.Id + ", " + r.Target + ": " + e);
                TakeBack(c, r);
                if (e is Refusal) throw new Refusal(((Refusal)e).Code, e.Message);
                throw new Refusal(Codes.Failed, "Windows nie przyjął zmiany: " + e.Message);
            }
            r.State = ChangeState.Active;
            ChangeJournal.Save(r);
            Log.Info("zmiana " + r.Id + ": " + r.Target);
        }

        static void TakeBack(Client c, ChangeRecord r)
        {
            try
            {
                for (int i = r.Parts.Count - 1; i >= 0; i--)
                {
                    ChangePart p = r.Parts[i];
                    Exception trouble;
                    With(c, r, p, delegate() { if (Parts.Settle(p, r.Account, out trouble) == Holds.After) Parts.Undo(p, r.Account); });
                }
                Settle(c, r);
            }
            // The record stays unfinished, so the next question or the next start of the service settles it.
            catch (Exception e) { Log.Error("wycofanie zmiany " + r.Id + ": " + e); }
        }

        /// <summary>
        /// Puts everything back, or refuses and touches nothing. A change made with Windows' consent is undone the same way:
        /// then the answer has a ticket, and the record comes back unchanged.
        /// </summary>
        public ChangeRecord Undo(Client c, string id, out Ticket ticket)
        {
            ticket = null;
            using (Alone())
            {
                string sid = SidOf(c);
                ChangeRecord r = null;
                string state = null;
                foreach (KeyValuePair<ChangeRecord, string> x in Seen(c, sid))
                    if (x.Key.Id == id) { r = x.Key; state = x.Value; }
                if (r == null) throw new Refusal(Codes.Missing, "Nie ma takiej zmiany.");
                if (WithAdmin(r)) throw new Refusal(Codes.Busy, "Ta zmiana właśnie trwa.");
                if (r.State == ChangeState.Undone) throw new Refusal(Codes.Missing, "Ta zmiana jest już cofnięta.");
                if (state == null) throw new Refusal(Codes.Changed, r.Trouble);
                if (r.OnlyTask)
                {
                    DropTask(r, ChangeState.Undone);
                    r.Trouble = null;
                    return r;
                }
                if (state == ChangeState.Undone)
                {
                    // Somebody has put it back to the byte: nothing is left to do but to start what was stopped (Follow).
                    r.State = ChangeState.Undone;
                    r.Note = null;
                    ChangeJournal.Save(r);
                    return r;
                }
                if (state != ChangeState.Active) throw new Refusal(Codes.Changed, Elsewhere(r));
                if (r.Consent)
                {
                    ticket = Tickets.Create("service.undo", ServiceText.Ticket("Cofnij zmianę usługi", r.Name, r.Parts[0].Key, null));
                    r.Ticket = ticket.Id;
                    ChangeJournal.Save(r);
                    return r;
                }
                r.State = ChangeState.Undoing;
                ChangeJournal.Save(r);
                Breaks.Here("undo-journal");
                try
                {
                    for (int i = r.Parts.Count - 1; i >= 0; i--)
                    {
                        ChangePart p = r.Parts[i];
                        Exception trouble;
                        // A task somebody has removed is where „Cofnij” would take it.
                        With(c, r, p, delegate() { if (Parts.Compare(p, r.Account, out trouble) != Holds.Before) Parts.Undo(p, r.Account); });
                        Breaks.Here("undo-part" + (i + 1));
                    }
                }
                catch (Exception e)
                {
                    Log.Error("cofnięcie " + r.Id + ", " + r.Target + ": " + e);
                    try { Settle(c, r); }
                    catch (Exception x) { Log.Error("cofnięcie " + r.Id + ": " + x); }
                    if (e is Refusal) throw new Refusal(((Refusal)e).Code, e.Message);
                    throw new Refusal(Codes.Failed, "Windows nie przyjął cofnięcia: " + e.Message);
                }
                r.State = ChangeState.Undone;
                r.Trouble = r.Note = null;
                ChangeJournal.Save(r);
                Log.Info("cofnięcie " + r.Id + ": " + r.Target);
                return r;
            }
        }

        /// <summary>
        /// What a change of a service still needs once it is made or undone (ServiceFollow). It may take half a minute, so it
        /// happens outside the turn: the other changes go on, and this record may have changed meanwhile.
        /// </summary>
        public void Follow(ChangeRecord r)
        {
            string state = r.State;
            if (state == ChangeState.Active && ServiceFollow.Stops(r)) ServiceFollow.Stop(r);
            else if (state == ChangeState.Undone && ServiceFollow.Starts(r)) ServiceFollow.Start(r);
            else return;
            r.Trouble = r.Note;
            if (r.Note != null) Log.Warn("zmiana " + r.Id + ", " + r.Target + ": " + r.Note);
            try
            {
                using (Alone())
                {
                    ChangeRecord now = ChangeJournal.Load(r.Id);
                    if (now == null || now.State != state) return;
                    now.Note = r.Note;
                    now.NotePid = r.NotePid;
                    ChangeJournal.Save(now);
                }
            }
            // The change itself is made and its answer has the sentence.
            catch (Exception e) { Log.Warn("zmiana " + r.Id + ", dopisek: " + e.Message); }
        }

        static string Elsewhere(ChangeRecord r)
        {
            string s = "To ustawienie zmienił potem ktoś inny (Ty w Windowsie albo sam program), więc RegulatedSpace niczego nie ruszył.";
            // Its task was changed as well and may go on starting the program; the list of tasks can switch it off.
            foreach (ChangePart p in r.Parts)
                if (p.Kind == ChangePart.Task && Scheduler.Enabled(p.Key)) s += " Zadanie „" + p.Key + "” nadal uruchamia ten program z opóźnieniem. Wyłączysz je na liście zadań.";
            return s;
        }
    }
}
