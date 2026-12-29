// What a change of a service still has to do with the service itself: stop it, or start it again after „Cofnij”. It is written
// down with the change, before anything is done (Expect, ExpectBack), and what came of it afterwards (Run). The sentence for
// the user is made of both each time the list is read (NoteNow), so a change broken off anywhere leaves a true one. The
// service of the helper and rs-admin do all of it the same way.
using System;
using System.ComponentModel;

namespace RegulatedSpace
{
    public static class ServiceFollow
    {
        // Not „przy wyłączeniu”: with the fast start Windows only sleeps then, and its services with it.
        const string Goes = "Usługa nadal działa.", UntilRestart = " Zatrzyma się najpóźniej przy ponownym uruchomieniu komputera.";
        const string Stands = "Usługa jeszcze nie działa. Możesz ją uruchomić w oknie Windowsa „Usługi”.";
        const string NothingToUndo = "więc nie ma czego cofać.";
        const long Gone = -1;

        /// <summary>The process it runs in; 0 = it does not run; Gone = there is no such service any more.</summary>
        static long Pid(string key)
        {
            try { return ServicePower.Pid(key); }
            catch (Win32Exception e) { return e.NativeErrorCode == ServicePower.NotThere ? Gone : 0; }
        }

        static bool Runs(string key)
        {
            try { return ServicePower.Runs(key); }
            catch (Win32Exception) { return false; }
        }

        /// <summary>
        /// It still runs in the process that has taken our order to stop, and may stop at any time: one that hangs does it when
        /// it comes back. Nothing tells whether it will, so nothing is said until it has.
        /// </summary>
        static bool Told(ChangeRecord r) { return r.StopTaken && r.StopPid != 0 && Pid(r.OfService.Key) == r.StopPid; }

        /// <summary>Before the change is written down, and only when it is made at once: until a consent the service goes on as it is.</summary>
        public static void Expect(ChangeRecord r)
        {
            // An older „Cofnij” still waiting to start the service would work against this change.
            foreach (ChangeRecord old in ChangeJournal.All())
            {
                if (Of(old) != Next.Start || old.Id == r.Id || !string.Equals(old.Target, r.Target, StringComparison.OrdinalIgnoreCase)) continue;
                old.StartDue = false;
                ChangeJournal.Save(old);
            }
            ChangePart p = r.OfService;
            long pid = Math.Max(Pid(p.Key), 0);
            p.Running = pid != 0;
            r.StopPid = r.StopNow ? pid : 0;
            r.Run = r.OnlyStop ? WindowsRun.Now() : null;
        }

        /// <summary>Before „Cofnij” is written down: a service that ran before the change is to run again.</summary>
        public static void ExpectBack(ChangeRecord r)
        {
            ChangePart p = r.OfService;
            r.StartDue = p != null && p.Running && (!Runs(p.Key) || Told(r));
            r.StartWhy = null;
            if (r.StartDue) r.Run = WindowsRun.Now();
        }

        /// <summary>A stopped service cannot be started while it is switched off.</summary>
        public static bool SwitchedOff(ChangeRecord r)
        {
            string now = ServiceSettings.Now(r.OfService.Key);
            return now != null && ServiceSettings.Start(now) == ServiceSettings.StartOff;
        }

        enum Next { Nothing, Stop, Start }

        static Next Of(ChangeRecord r)
        {
            if (r == null || r.OfService == null) return Next.Nothing;
            if (r.State == ChangeState.Active && r.StopPid != 0) return Next.Stop;
            return r.State == ChangeState.Undone && r.StartDue ? Next.Start : Next.Nothing;
        }

        /// <summary>
        /// Does it, and gives back the change as it is in the end. This may take half a minute, so nobody else waits for their
        /// turn, and „Cofnij” may come in between: the journal is asked before every step, and what it says now is done instead.
        /// </summary>
        public static ChangeRecord Run(ChangeRecord r)
        {
            while (true)
            {
                Next next = Of(r);
                if (next == Next.Nothing) return r;
                string id = r.Id, key = r.OfService.Key, why = null;
                try
                {
                    Func<bool> wanted = delegate() { return Of(ChangeJournal.Load(id)) == next; };
                    bool asked = false;
                    why = next == Next.Stop ? ServicePower.Stop(key, wanted, out asked) : ServicePower.Start(key, wanted, Told(r) ? r.StopPid : 0);
                    if (!string.IsNullOrEmpty(why)) Log.Warn("zmiana " + id + ", " + r.Target + ": " + why);
                    using (ChangeJournal.Alone())
                    {
                        ChangeRecord now = ChangeJournal.Load(id);
                        if (now == null) return r;
                        if (next == Next.Stop) now.StopTaken = asked && Pid(key) == now.StopPid;
                        if (Of(now) == next && why != ServicePower.NotWanted)
                        {
                            Result(now, next, why);
                            // Its start is as it was and it does not stop: nothing has happened.
                            now.Dropped = now.OnlyStop && next == Next.Stop && why != null && !asked;
                            if (now.Dropped) ChangeJournal.Drop(id);
                            else ChangeJournal.Save(now);
                            return now;
                        }
                        // „Cofnij” may have seen it running just before the order to stop reached it.
                        if (next == Next.Stop && now.State == ChangeState.Undone)
                        {
                            ExpectBack(now);
                            ChangeJournal.Save(now);
                        }
                        r = now;
                    }
                }
                catch (Exception e)
                {
                    // The change itself is made. This answer has the reason; the list has a sentence without it.
                    Log.Warn("zmiana " + id + ", wynik: " + e.Message);
                    if (!string.IsNullOrEmpty(why)) Result(r, next, why);
                    return r;
                }
            }
        }

        static void Result(ChangeRecord r, Next next, string why)
        {
            if (next == Next.Stop)
            {
                r.StopPid = why == null ? 0 : Pid(r.OfService.Key);
                r.StopWhy = why == null || r.OnlyStop ? why : why + " Zmiana jej startu jest zapisana.";
            }
            else
            {
                r.StartDue = why != null || Told(r);
                r.StartWhy = why;
            }
        }

        /// <summary>
        /// Before a change is shown or undone: what has happened to the service meanwhile. „Cofnij” owes it a start only until it
        /// runs in a process that was not told to stop, goes, gets another start or Windows is started anew; one that was only
        /// stopped has nothing to undo when it runs again. true = to be saved.
        /// </summary>
        public static bool Look(ChangeRecord r)
        {
            ChangePart p = r.OfService;
            bool dropped = false;
            if (r.StartDue && (r.State == ChangeState.Undone || r.State == ChangeState.Active))
            {
                r.StartDue = (!Runs(p.Key) || Told(r)) && Pid(p.Key) != Gone && r.Run == WindowsRun.Now() && (r.OnlyStop || ServiceSettings.Same(ServiceSettings.Now(p.Key), p.Before));
                dropped = !r.StartDue;
            }
            if (r.State != ChangeState.Active || !r.OnlyStop) return dropped;
            long pid = Pid(p.Key);
            string over = pid == Gone ? "Tej usługi już nie ma, "
                : r.Run != WindowsRun.Now() ? "Od tego czasu komputer uruchomiono ponownie i usługa rusza według swoich ustawień, "
                : pid != 0 && pid != r.StopPid ? "Usługa znowu działa, " : null;
            if (over == null) return dropped;
            r.StopWhy = over + NothingToUndo;
            r.State = ChangeState.Elsewhere;
            return true;
        }

        /// <summary>What is still true and has to be said about a change in this state; null = nothing.</summary>
        public static string NoteNow(ChangeRecord r, string state)
        {
            ChangePart p = r.OfService;
            if (p == null) return null;
            if (state == ChangeState.Active) return r.StopPid != 0 && Pid(p.Key) == r.StopPid ? r.StopWhy ?? (r.OnlyStop ? Goes : Goes + UntilRestart) : null;
            if (state == ChangeState.Undone) return r.StartDue && !Runs(p.Key) ? (r.OnlyStop ? "" : "Start usługi jest przywrócony. ") + (r.StartWhy ?? Stands) : null;
            return r.OnlyStop ? r.StopWhy : null;
        }
    }
}
