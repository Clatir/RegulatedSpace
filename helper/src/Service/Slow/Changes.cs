// The changes of the autostart, tasks and services (docs/kontrakty.md 5): one at a time, first in the journal, then in the
// system, and back again exactly as it was. What a change of the user's own registry needs is done as the user.
using System;
using System.Collections.Generic;
using Microsoft.Win32.SafeHandles;

namespace RegulatedSpace
{
    public sealed class Changes
    {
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

        /// <summary>
        /// The state the system itself shows; null = it cannot be read now, `r.Trouble` says why, and nothing may be saved.
        /// `settle`: the change was interrupted, so the record learns what is there.
        /// </summary>
        static string StateOf(Client c, ChangeRecord r, bool settle)
        {
            Holds[] h = new Holds[r.Parts.Count];
            r.Trouble = null;
            r.OnlyTask = false;
            r.Half = false;
            // It is in force until ServiceFollow.Look finds that the service runs again.
            if (r.OnlyStop) return ChangeState.Active;
            for (int i = 0; i < h.Length; i++)
            {
                int at = i;
                Exception trouble = null;
                With(c, r, r.Parts[at], delegate() { h[at] = settle ? Parts.Settle(r.Parts[at], r.Account, r.State == ChangeState.Undoing, out trouble) : Parts.Compare(r.Parts[at], r.Account, out trouble); });
                if (trouble == null) continue;
                Log.Warn("zmiana " + r.Id + ", " + r.Parts[at].Key + ": " + trouble.Message);
                r.Trouble = r.Trouble ?? Parts.Sentence(r.Parts[at], trouble);
            }
            if (r.Trouble != null) return null;
            if (Array.IndexOf(h, Holds.Half) >= 0)
            {
                r.Half = true;
                r.Trouble = "„Cofnij” nie doszło do końca: hibernacja jest znowu włączona, ale jej plik jest jeszcze innego rodzaju niż przedtem. Kliknij „Cofnij” jeszcze raz.";
                return null;
            }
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
            if (state == ChangeState.Active) Land(r);
            r.State = state;
            r.Ticket = null;
            ChangeJournal.Save(r);
            Log.Warn("przerwana zmiana " + r.Id + " (" + was + "): " + r.State);
        }

        /// <summary>
        /// `r` has got through, so the change it was made on top of is over, and „Cofnij” of this one leads to what was there before
        /// both. The caller saves `r` after it: broken off in between, it is still the unfinished one, and this is done again.
        /// </summary>
        static void Land(ChangeRecord r)
        {
            foreach (ChangePart p in r.Parts) p.From = null;
            ChangeRecord old = null;
            try { if (r.Over != null) old = ChangeJournal.Load(r.Over); }
            // The list says by itself that there is an entry nobody can read.
            catch (Exception e) { Log.Warn("zmiana " + r.Id + ", poprzednia: " + e.Message); }
            r.Over = null;
            if (old != null && old.State == ChangeState.Active) Close(old, ChangeState.Undone);
        }

        /// <summary>Without touching the system: how it ended is already known.</summary>
        public static void Close(ChangeRecord r, string state)
        {
            r.State = state;
            r.Ticket = null;
            ChangeJournal.Save(r);
        }

        static Action<string> Step(ChangeRecord r, ChangePart p)
        {
            return delegate(string now)
            {
                p.Left = now;
                ChangeJournal.Save(r);
                Breaks.Here("undo-step");
            };
        }

        /// <summary>
        /// At the start of the service. What lies in a user's own registry waits for that user's first question (Seen), because
        /// only the client can lend the rights to look there.
        /// </summary>
        public void Recover()
        {
            using (ChangeJournal.Alone())
            {
                foreach (ChangeRecord r in ChangeJournal.All())
                {
                    if (!Unfinished(r) || r.OfUser) continue;
                    try
                    {
                        Settle(null, r);
                        // Not as our own step has left it: that may be what somebody wants now, so „Cofnij” is left to them.
                        if (!r.Half || r.Parts.Exists(delegate(ChangePart p) { return p.Found != p.Left; })) continue;
                        foreach (ChangePart p in r.Parts) SystemParts.Put(p, p.Before, Step(r, p));
                        Close(r, ChangeState.Undone);
                    }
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

        public static Predicate<ChangeRecord> Of(string target) { return delegate(ChangeRecord r) { return string.Equals(r.Target, target, StringComparison.OrdinalIgnoreCase); }; }

        /// <summary>`which`, with what the devices have said at one moment; null = they are asked anew.</summary>
        public static Predicate<ChangeRecord> By(Func<string, bool> armed, Predicate<ChangeRecord> which)
        {
            return delegate(ChangeRecord r)
            {
                if (!which(r)) return false;
                foreach (ChangePart p in r.Parts) p.Armed = armed;
                return true;
            };
        }

        /// <summary>Before its turn, only to know how to deal with it. null = no such change, or an entry nobody can read; Undo says which.</summary>
        public static string WhatOf(string id)
        {
            try
            {
                ChangeRecord r = ChangeJournal.Load(id);
                return r == null ? null : r.What;
            }
            catch (Exception) { return null; }
        }

        /// <summary>
        /// The changes this client may know of, each with its true state (null = as StateOf); the state of the interrupted ones is
        /// settled on the way. `which`: only these, because every look into the system takes its time.
        /// </summary>
        static List<KeyValuePair<ChangeRecord, string>> Seen(Client c, string sid, Predicate<ChangeRecord> which)
        {
            int unreadable;
            return Seen(c, sid, which, out unreadable);
        }

        static List<KeyValuePair<ChangeRecord, string>> Seen(Client c, string sid, Predicate<ChangeRecord> which, out int unreadable)
        {
            List<KeyValuePair<ChangeRecord, string>> seen = new List<KeyValuePair<ChangeRecord, string>>();
            List<ChangeRecord> all = ChangeJournal.All(out unreadable);
            // First the second changes that were broken off: they decide about the ones they were made on top of.
            List<ChangeRecord> second = all.FindAll(delegate(ChangeRecord r) { return Unfinished(r) && r.Over != null && which(r); });
            foreach (ChangeRecord r in second) Settle(c, r);
            if (second.Count > 0) all = ChangeJournal.All(out unreadable);
            foreach (ChangeRecord r in all)
            {
                if (r.State == ChangeState.Waiting || (r.OfUser && r.Account != sid) || !which(r)) continue;
                Look(r);
                string state = r.State;
                if (Unfinished(r)) { Settle(c, r); state = Unfinished(r) ? null : r.State; }
                else if (state == ChangeState.Active)
                {
                    state = StateOf(c, r, false);
                    if (state != null) Note(r, state);
                }
                seen.Add(new KeyValuePair<ChangeRecord, string>(r, state));
            }
            return seen;
        }

        /// <summary>One service Windows says nothing about does not hide the other changes.</summary>
        static void Look(ChangeRecord r)
        {
            try { if (ServiceFollow.Look(r)) ChangeJournal.Save(r); }
            catch (Exception e) { Log.Warn("zmiana " + r.Id + ", usługa: " + e.Message); }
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

        /// <summary>For the devices; the client waits for the whole list.</summary>
        const int ListMs = 1000;

        /// <summary>`reading`: the `wakeReading` of the answer before, 0 = none.</summary>
        public void List(Client c, JObj r, long reading)
        {
            List<object> entries = new List<object>(), gaps = new List<object>();
            List<KeyValuePair<ChangeRecord, string>> seen;
            int unreadable;
            bool wakes = false;
            WakeLook look = null;
            long more = 0;
            using (ChangeJournal.Alone())
                seen = Seen(c, SidOf(c), delegate(ChangeRecord x)
                {
                    wakes |= x.What == "wake";
                    return x.What != "wake";
                }, out unreadable);
            if (wakes)
            {
                // The devices may be slow to answer: they are asked once for all, and nobody else's change waits for it.
                look = WakeLook.Soon(ListMs, reading);
                using (ChangeJournal.Alone()) seen.AddRange(Seen(c, null, By(look.Armed, delegate(ChangeRecord x) { return x.What == "wake"; }), out unreadable));
                seen.Sort(delegate(KeyValuePair<ChangeRecord, string> a, KeyValuePair<ChangeRecord, string> b) { return b.Key.At.CompareTo(a.Key.At); });
            }
            foreach (KeyValuePair<ChangeRecord, string> x in seen)
            {
                if (x.Value == ChangeState.Active && x.Key.Delay > 0) x.Key.Trouble = x.Key.Trouble ?? Outdated(c, x.Key);
                x.Key.Trouble = x.Key.Trouble ?? ServiceFollow.NoteNow(x.Key, x.Value);
                JObj entry = x.Key.ToJson(x.Value ?? Known(x.Key));
                if (x.Value == null && x.Key.What == "wake" && look.Reading > 0)
                {
                    entry.Set("reading", true);
                    more = look.Reading;
                }
                entries.Add(entry);
            }
            if (unreadable > 0) gaps.Add(ServiceText.Unreadable(unreadable));
            foreach (string j in SetupNotes.Journals()) gaps.Add(ServiceText.NotTaken(Places.ProgramData + "\\" + j.Split('\\')[0]));
            r.Set("entries", entries).Set("gaps", gaps);
            if (more > 0) r.Set("wakeReading", more);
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

        public static List<KeyValuePair<ChangeRecord, string>> InForce(Client c, string sid, Predicate<ChangeRecord> which)
        {
            return Seen(c, sid, which).FindAll(delegate(KeyValuePair<ChangeRecord, string> x) { return x.Value == ChangeState.Active; });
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

        /// <summary>A newer change of `target` is asked for, so nobody waits for a consent to an older one any more.</summary>
        public static void DropWaiting(string target)
        {
            foreach (ChangeRecord r in ChangeJournal.All())
                if (r.State == ChangeState.Waiting && string.Equals(r.Target, target, StringComparison.OrdinalIgnoreCase)) ChangeJournal.Drop(r.Id);
        }

        /// <summary>
        /// Before a new change of `target`: one change in force at a time, so that „Cofnij” always leads back to the state from
        /// before this program. The older ones keep the state they have now for good. A service that was only stopped is no such
        /// change: its „Cofnij” starts it and nothing else, whatever its start is by then. The answer: a change of which only our own
        /// task is left, to be given to Make; null = none. `over`: the one the new change is made on top of; `armed`: as in By.
        /// </summary>
        public static ChangeRecord NeedFree(Client c, string sid, string target, ChangeRecord over = null, Func<string, bool> armed = null)
        {
            ChangeRecord left = null;
            DropWaiting(target);
            foreach (KeyValuePair<ChangeRecord, string> x in Seen(c, sid, By(armed, Of(target))))
            {
                ChangeRecord r = x.Key;
                if (r.OnlyStop || (over != null && r.Id == over.Id)) continue;
                if (x.Value == null) throw new Refusal(Codes.Refused, r.Trouble);
                if (r.OnlyTask) { left = r; continue; }
                if (x.Value == ChangeState.Active) throw new Refusal(Codes.Refused, "RegulatedSpace już to zmienił. Najpierw cofnij poprzednią zmianę.");
                if (r.State == ChangeState.Active) Close(r, x.Value);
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
                    Breaks.Refuse("part" + (i + 1));
                }
            }
            catch (Exception e)
            {
                Log.Error("zmiana " + r.Id + ", " + r.Target + ": " + e);
                TakeBack(c, r);
                string stays = r.Over != null && r.State == ChangeState.Undone ? " Poprzednia zmiana zostaje w mocy." : "";
                if (e is Refusal) throw new Refusal(((Refusal)e).Code, e.Message + stays);
                throw new Refusal(Codes.Failed, "Windows nie przyjął zmiany: " + e.Message + stays);
            }
            Land(r);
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
                    With(c, r, p, delegate() { if (Parts.Settle(p, r.Account, false, out trouble) == Holds.After) Parts.Undo(p, r.Account); });
                }
                Settle(c, r);
            }
            // The record stays unfinished, so the next question or the next start of the service settles it.
            catch (Exception e) { Log.Error("wycofanie zmiany " + r.Id + ": " + e); }
        }

        /// <summary>
        /// Puts everything back, or refuses and touches nothing. A change made with Windows' consent is undone the same way:
        /// then the answer has a ticket, and the record comes back unchanged. `c` null: it is one of Windows' own settings, which
        /// takes no rights of the client.
        /// </summary>
        public ChangeRecord Undo(Client c, string id, out Ticket ticket)
        {
            ticket = null;
            // As in List: before its turn.
            Func<string, bool> armed = WhatOf(id) == "wake" ? WakeLook.Now(WakeDevices.PatienceMs).Armed : (Func<string, bool>)null;
            using (ChangeJournal.Alone())
            {
                string sid = c == null ? null : SidOf(c);
                ChangeRecord r = null;
                string state = null;
                foreach (KeyValuePair<ChangeRecord, string> x in Seen(c, sid, By(armed, delegate(ChangeRecord y) { return y.Id == id; })))
                {
                    r = x.Key;
                    state = x.Value;
                }
                if (r == null) throw new Refusal(Codes.Missing, "Nie ma takiej zmiany.");
                if (r.State == ChangeState.Undone && !r.StartDue) throw new Refusal(Codes.Missing, "Ta zmiana jest już cofnięta.");
                if (r.Half) state = ChangeState.Active;
                if (state == null) throw new Refusal(Codes.Changed, r.Trouble);
                if (r.OnlyTask)
                {
                    DropTask(r, ChangeState.Undone);
                    r.Trouble = null;
                    return r;
                }
                if (state != ChangeState.Active && state != ChangeState.Undone) throw new Refusal(Codes.Changed, Elsewhere(r));
                ServiceFollow.ExpectBack(r);
                if (state == ChangeState.Undone || r.OnlyStop)
                {
                    // Nothing has to be put back: somebody has done it to the byte, „Cofnij” was broken off, or nothing but the
                    // service itself was touched. What is left is to start it (Follow), which takes the same consent.
                    if (r.StartDue && ServiceFollow.SwitchedOff(r)) throw new Refusal(Codes.Changed, "Ta usługa jest teraz wyłączona, więc Windows jej nie uruchomi. Najpierw cofnij jej wyłączenie.");
                    if (r.StartDue && r.Consent) ticket = Ask(r, false);
                    else r.State = ChangeState.Undone;
                    ChangeJournal.Save(r);
                    return r;
                }
                if (r.Consent)
                {
                    ticket = Ask(r, true);
                    ChangeJournal.Save(r);
                    return r;
                }
                r.State = ChangeState.Undoing;
                if (!r.Half) foreach (ChangePart p in r.Parts) p.Left = null;
                ChangeJournal.Save(r);
                Breaks.Here("undo-journal");
                try
                {
                    for (int i = r.Parts.Count - 1; i >= 0; i--)
                    {
                        ChangePart p = r.Parts[i];
                        Exception trouble;
                        // A task somebody has removed is where „Cofnij” would take it.
                        With(c, r, p, delegate()
                        {
                            if (r.Half) SystemParts.Put(p, p.Before, Step(r, p));
                            else if (Parts.Compare(p, r.Account, out trouble) != Holds.Before) Parts.Undo(p, r.Account, Step(r, p));
                        });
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
                r.Trouble = null;
                ChangeJournal.Save(r);
                Log.Info("cofnięcie " + r.Id + ": " + r.Target);
                return r;
            }
        }

        /// <summary>The consent to „Cofnij”; `back`: the start is put back too. rs-admin does no more than this text says (ServiceChange.Undo).</summary>
        static Ticket Ask(ChangeRecord r, bool back)
        {
            Ticket ticket = Tickets.Create("service.undo", ServiceText.Undo(r, back), new JObj().Set("back", back));
            r.Ticket = ticket.Id;
            return ticket;
        }

        /// <summary>Outside the turn, because it may take half a minute (ServiceFollow.Run). The change as it is then, with what has to be said.</summary>
        public static ChangeRecord Follow(ChangeRecord r)
        {
            r = ServiceFollow.Run(r);
            r.Trouble = ServiceFollow.NoteNow(r, r.State);
            return r;
        }

        static string Elsewhere(ChangeRecord r)
        {
            if (r.OnlyStop) return r.StopWhy;
            string s = "To ustawienie zmienił potem ktoś inny (Ty w Windowsie albo sam program), więc RegulatedSpace niczego nie ruszył.";
            // Its task was changed as well and may go on starting the program; the list of tasks can switch it off.
            foreach (ChangePart p in r.Parts)
                if (p.Kind == ChangePart.Task && Scheduler.Enabled(p.Key)) s += " Zadanie „" + p.Key + "” nadal uruchamia ten program z opóźnieniem. Wyłączysz je na liście zadań.";
            return s;
        }
    }
}
