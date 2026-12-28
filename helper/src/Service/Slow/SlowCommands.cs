// The service's commands of „Co zamula” (docs/kontrakty.md 5): the client names an entry and the wished state, everything
// else (what it starts, whose it is, what the value was) is read and judged here.
using System;
using System.Collections.Generic;

namespace RegulatedSpace
{
    public sealed class SlowCommands
    {
        const int MinMinutes = 1, MaxMinutes = 10;

        readonly Changes changes = new Changes();
#if RS_TEST
        readonly string testRoot;
#endif

        public SlowCommands(Config config)
        {
#if RS_TEST
            testRoot = config.TestRoot;
#endif
            AsClient.Prepare();
            try { changes.Recover(); }
            catch (Exception e) { Log.Error("dziennik zmian: " + e); }
        }

        /// <summary>`beside`: long questions; what they return works outside the client's thread, so its other commands do not wait.</summary>
        public void AddTo(Action<string, Action<Client, Dictionary<string, object>, JObj>> table, Action<string, Func<Client, Dictionary<string, object>, Action<JObj>>> beside)
        {
            table("startup.set", SetStartup);
            table("task.set", SetTask);
            table("service.set", SetService);
            table("change.undo", Undo);
            table("changes.list", delegate(Client c, Dictionary<string, object> a, JObj r) { changes.List(c, r); });
            beside("boot.history", delegate(Client c, Dictionary<string, object> a) { return BootHistory.Fill; });
            beside("boot.delays", delegate(Client c, Dictionary<string, object> a)
            {
                string sid = Changes.SidOf(c);
                return delegate(JObj r) { BootDelays.Fill(r, Places.OthersThan(sid)); };
            });
            beside("startup.impact", delegate(Client c, Dictionary<string, object> a)
            {
                string sid = Changes.SidOf(c);
                return delegate(JObj r) { StartupImpact.Fill(sid, r); };
            });
            beside("disks.health", delegate(Client c, Dictionary<string, object> a)
            {
                int silent = -1;
#if RS_TEST
                silent = (int)Json.Long(a, "silent", -1);
#endif
                return delegate(JObj r) { DiskHealth.Fill(r, silent); };
            });
        }

        static void Break(Dictionary<string, object> args)
        {
#if RS_TEST
            Breaks.At = Json.Str(args, "break");
#endif
        }

        /// <summary>The entry's id is called `target`: `id` is the number of the question itself.</summary>
        static string Id(Dictionary<string, object> args, string kind)
        {
            string id = Json.Str(args, "target");
            if (id == null || !id.StartsWith(kind, StringComparison.Ordinal) || id.Length == kind.Length) throw new Refusal(Codes.Argument, "Nieprawidłowy identyfikator wpisu.");
            return id;
        }

        /// <summary>Programs with a warning of their own (D22): security never, the others once the warning was read.</summary>
        static void NeedWord(Guarded guard, Dictionary<string, object> args)
        {
            if (guard == null) return;
            if (guard.Id == Guarded.Security) throw new Refusal(Codes.Refused, "To część zabezpieczeń komputera. Program nigdy ich nie zmienia.");
            if (!Json.Bool(args, "ack", false)) throw new Refusal(Codes.Warning, guard.Warning);
        }

        /// <summary>A test build changes only what the test has put into its own place.</summary>
        void NeedTestPlace(string program)
        {
#if RS_TEST
            if (program == null || !Protected.Within(program, testRoot)) throw new Refusal(Codes.RefusedTest, "Wersja testowa zmienia tylko programy w miejscu testu.");
#endif
        }

        static int Minutes(Dictionary<string, object> args)
        {
            object v;
            double m = args.TryGetValue("minutes", out v) && v is double ? (double)v : 0;
            if (m != Math.Floor(m) || m < MinMinutes || m > MaxMinutes) throw new Refusal(Codes.Argument, "Opóźnienie musi mieć od 1 do 10 pełnych minut.");
            return (int)m;
        }

        void SetStartup(Client c, Dictionary<string, object> args, JObj r)
        {
            Break(args);
            string id = Id(args, ""), state = Json.Str(args, "state");
            if (state != "off" && state != "delay") throw new Refusal(Codes.Argument, "Program z autostartu można wyłączyć albo opóźnić.");
            int minutes = state == "delay" ? Minutes(args) : 0;
            // Before its turn: another program may hold these files, and the other changes would wait for it too.
            StartupEntry e = StartupEntries.Find(id, c.As);
            using (changes.Alone())
            {
                string sid = Changes.SidOf(c);
                ChangeRecord left = Changes.NeedFree(c, sid, id);
                ChangePart off = StartupEntries.SwitchOf(e, c.As);
                NeedWord(e.Guard, args);
                if (minutes > 0 && e.NoDelay != null) throw new Refusal(Codes.Refused, e.NoDelay);
#if RS_TEST
                if (e.Family == null || !e.Family.StartsWith("Rs.Test", StringComparison.Ordinal)) NeedTestPlace(e.Program);
#endif
                ChangeRecord change = Changes.New(sid, "startup", id, e.Name);
                string all = e.Machine ? " (dla wszystkich kont)." : ".";
                change.Summary = "Program „" + e.Name + "” nie uruchamia się już razem z Windowsem" + all;
                change.Parts.Add(off);
                if (minutes > 0)
                {
                    change.Delay = minutes;
                    change.FirstPartSummary = change.Summary;
                    change.Summary = "Program „" + e.Name + "” uruchamia się " + minutes + " min po zalogowaniu zamiast od razu" + all;
                    change.Written = e.Written;
                    change.Program = e.Start;
                    ChangePart task = new ChangePart();
                    task.Kind = ChangePart.Task;
                    task.Place = e.Machine ? RawKey.Machine : RawKey.User;
                    task.Key = Scheduler.Own + "\\" + DelayTask.NameFor(e.Name, change.Id);
                    try { task.After = DelayTask.Xml(e.Machine ? null : sid, change.Summary + " Usuwa to „Cofnij” w programie RegulatedSpace.", e.Start, e.Arguments, e.Folder, minutes); }
                    catch (FormatException) { throw new Refusal(Codes.Refused, "Polecenie tego wpisu ma znaki, których harmonogram Windowsa nie przyjmie. Możesz go tylko wyłączyć."); }
                    change.Parts.Add(task);
                }
                Changes.Make(c, change, left);
                r.Set("change", change.ToJson(change.State));
            }
        }

        void SetTask(Client c, Dictionary<string, object> args, JObj r)
        {
            Break(args);
            string id = Id(args, "task:"), path = id.Substring(5);
            object enabled;
            if (!args.TryGetValue("enabled", out enabled) || !(enabled is bool) || (bool)enabled) throw new Refusal(Codes.Argument, "Zadanie można tylko wyłączyć. Z powrotem włącza je „Cofnij”.");
            // Read before its turn, as in SetStartup; Parts.Do looks once more whether the task is still the one that was read.
            TaskFacts t = Scheduler.Read(path);
            bool seen = false;
            Guarded guard = null;
            string program = null;
            if (t != null)
            {
                string file = Scheduler.FileOf(t.Path);
                c.As(delegate(ClientAccount who) { seen = Scheduler.Visible(file); });
                guard = Guarded.Find(null, null, t.Path, null);
                foreach (string[] a in t.Actions)
                {
                    guard = Guarded.Stricter(guard, Guarded.Find(null, a[0], a[1], ProgramFile.Publisher(a[2])));
                    program = program ?? a[2];
                }
            }
            using (changes.Alone())
            {
                string sid = Changes.SidOf(c);
                Changes.NeedFree(c, sid, id);
                if (!seen) throw new Refusal(Codes.Missing, "Nie ma już takiego zadania.");
                // The scheduler's own name of the task decides, not the text the client has sent.
                if (!string.Equals(t.Path, path, StringComparison.OrdinalIgnoreCase)) throw new Refusal(Codes.Argument, "Nieprawidłowa ścieżka zadania.");
                if (t.Path.StartsWith("\\Microsoft\\", StringComparison.OrdinalIgnoreCase)) throw new Refusal(Codes.Refused, "To zadanie Windowsa. Program nigdy ich nie zmienia.");
                foreach (KeyValuePair<ChangeRecord, string> x in changes.InForce(c, sid))
                    foreach (ChangePart p in x.Key.Parts)
                        if (p.Kind == ChangePart.Task && string.Equals(p.Key, t.Path, StringComparison.OrdinalIgnoreCase))
                            throw new Refusal(Codes.Refused, "To zadanie uruchamia program „" + x.Key.Name + "” z opóźnieniem. Zmienisz to na liście autostartu.");
                if (!t.Enabled) throw new Refusal(Codes.Refused, "To zadanie jest już wyłączone. Włączysz je w Harmonogramie zadań Windowsa.");
                NeedWord(guard, args);
                NeedTestPlace(program);
                ChangeRecord change = Changes.New(sid, "task", "task:" + t.Path, t.Name);
                change.Summary = "Zadanie „" + t.Path + "” jest wyłączone.";
                ChangePart part = new ChangePart();
                part.Kind = ChangePart.Switch;
                part.Key = t.Path;
                part.Before = t.Xml;
                part.After = DelayTask.SwitchedOff(t.Xml);
                change.Parts.Add(part);
                Changes.Make(c, change, null);
                r.Set("change", change.ToJson(change.State));
            }
        }

        void SetService(Client c, Dictionary<string, object> args, JObj r)
        {
            Break(args);
            string key = Id(args, "service:").Substring(8), start = Json.Str(args, "start");
            ServiceFacts f = ServiceRules.Judge(key, start);
            using (changes.Alone())
            {
                string sid = Changes.SidOf(c);
                Changes.NeedFree(c, sid, "service:" + f.Key);
                ServiceRules.NeedLess(f, start);
                NeedWord(f.Guard, args);
                NeedTestPlace(f.Program);
                ChangeRecord change = Changes.New(sid, "service", "service:" + f.Key, f.Name);
                string how = start == "delayed" ? "startuje z opóźnieniem" : "startuje dopiero, gdy coś jej potrzebuje";
                change.Summary = "Usługa „" + f.Name + "” (" + f.Key + ") " + how + " zamiast razem z Windowsem.";
                ChangePart part = new ChangePart();
                part.Kind = ChangePart.Service;
                part.Key = f.Key;
                part.Name = start;
                part.Before = f.Now;
                part.After = ServiceSettings.Planned(f.Now, start);
                change.Parts.Add(part);
                if (!f.Consent)
                {
                    Changes.Make(c, change, null);
                    r.Set("change", change.ToJson(change.State));
                    return;
                }
                Ticket ticket = Tickets.Create("service.set", ServiceText.Ticket("Zmień usługę", f.Name, f.Key, start == "delayed" ? "start opóźniony" : "start ręczny"));
                change.Consent = true;
                change.Ticket = ticket.Id;
                change.State = ChangeState.Waiting;
                ChangeJournal.Save(change);
                Waits(r, ticket, change);
            }
        }

        /// <summary>
        /// Nothing has changed yet, so the answer has no `change`: the window asks for the consent (`admin.run` with this ticket
        /// and this summary) and then finds the change under `changeId` in changes.list.
        /// </summary>
        static void Waits(JObj r, Ticket ticket, ChangeRecord change)
        {
            r.Set("ticketId", ticket.Id).Set("summary", ticket.Summary).Set("changeId", change.Id);
        }

        void Undo(Client c, Dictionary<string, object> args, JObj r)
        {
            Break(args);
            string id = Json.Str(args, "changeId");
            if (!Tickets.ValidId(id)) throw new Refusal(Codes.Argument, "Nieprawidłowy numer zmiany.");
            Ticket ticket;
            ChangeRecord change = changes.Undo(c, id, out ticket);
            if (ticket != null) Waits(r, ticket, change);
            else r.Set("change", change.ToJson(change.State));
        }
    }
}
