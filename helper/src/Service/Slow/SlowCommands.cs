// The service's commands of „Co zamula” (docs/kontrakty.md 5): the client names an entry and the wished state, everything
// else (what it starts, whose it is, what the value was) is read and judged here.
using System;
using System.Collections.Generic;
using Microsoft.Win32;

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
            try { BootRunOrders.Recover(); }
            catch (Exception e) { Log.Error("pomiar startu: " + e); }
        }

        /// <summary>`beside`: long questions; what they return works outside the client's thread, so its other commands do not wait.</summary>
        public void AddTo(Action<string, Action<Client, Dictionary<string, object>, JObj>> table, Action<string, Func<Client, Dictionary<string, object>, Action<JObj>>> beside)
        {
            table("startup.set", SetStartup);
            table("task.set", SetTask);
            table("addon.set", SetAddon);
            // These may wait for a service to stop or to start.
            beside("service.set", SetService);
            beside("service.stop", StopService);
            beside("change.undo", Undo);
            table("process.ticket", EndProcess);
            beside("system.set", SetSystem);
            table("changes.list", delegate(Client c, Dictionary<string, object> a, JObj r)
            {
                Break(a);
                changes.List(c, r, Json.Long(a, "wakeReading", 0));
            });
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
            table("bootrun.arm", delegate(Client c, Dictionary<string, object> a, JObj r) { BootRunOrders.Arm(c, r); });
            table("bootrun.disarm", delegate(Client c, Dictionary<string, object> a, JObj r) { BootRunOrders.Disarm(c, r); });
            table("bootrun.state", delegate(Client c, Dictionary<string, object> a, JObj r) { BootRunOrders.State(c, r); });
            table("bootrun.done", delegate(Client c, Dictionary<string, object> a, JObj r) { BootRunOrders.Done(c, a); });
        }

        static void Break(Dictionary<string, object> args)
        {
#if RS_TEST
            Breaks.At = Json.Str(args, "break");
            WakeDevices.StallMs = (int)Json.Long(args, "stall", 0);
            WakeDevices.Away = Json.Str(args, "away");
            PowerSettings.Hidden = Json.Str(args, "hide");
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
            if (guard.Never != null) throw guard.Never;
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
            using (ChangeJournal.Alone())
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
                guard = Guarded.Find(null, null, t.Path, Maker.Nobody);
                RealPlace places = new RealPlace(true);
                foreach (string[] a in t.Actions)
                {
                    guard = Guarded.Stricter(guard, ProgramFile.Guard(a[2], a[0], a[1], places));
                    program = program ?? a[2];
                }
            }
            using (ChangeJournal.Alone())
            {
                string sid = Changes.SidOf(c);
                Changes.NeedFree(c, sid, id);
                if (!seen) throw new Refusal(Codes.Missing, "Nie ma już takiego zadania.");
                // The scheduler's own name of the task decides, not the text the client has sent.
                if (!string.Equals(t.Path, path, StringComparison.OrdinalIgnoreCase)) throw new Refusal(Codes.Argument, "Nieprawidłowa ścieżka zadania.");
                if (t.Path.StartsWith("\\Microsoft\\", StringComparison.OrdinalIgnoreCase)) throw new Refusal(Codes.Refused, "To zadanie Windowsa. Program nigdy ich nie zmienia.");
                if (BootRunOrders.Has(t.Path)) throw new Refusal(Codes.Refused, "To zadanie zmierzy następny start Windowsa i zniknie. Anulujesz je w „Co zamula”, w zakładce „Diagnoza”.");
                foreach (KeyValuePair<ChangeRecord, string> x in Changes.InForce(c, sid, delegate(ChangeRecord y) { return y.What == "startup"; }))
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

        /// <summary>
        /// An add-on of Explorer, on this account alone and with the client's own rights: Windows leaves out the numbers listed
        /// in `Shell Extensions\Blocked`. All numbers of the same library go together, or half of the add-on would stay.
        /// </summary>
        void SetAddon(Client c, Dictionary<string, object> args, JObj r)
        {
            Break(args);
            string id = Id(args, ExplorerAddons.Prefix);
            object enabled;
            if (!args.TryGetValue("enabled", out enabled) || !(enabled is bool) || (bool)enabled) throw new Refusal(Codes.Argument, "Dodatek można tylko wyłączyć. Z powrotem włącza go „Cofnij”.");
            // Before its turn: the client's programs may hold these files, and the other changes would wait for them too.
            ExplorerAddon a = null;
            c.As(delegate(ClientAccount who)
            {
                AddonSource from = new AddonSource();
                from.Classes = who.Classes;
                from.User = delegate() { return Registry.Users.OpenSubKey(who.Sid); };
                from.Expand = who.Expand;
                // The name would be looked for in a library, and none is loaded as the client.
                from.Text = delegate(string raw) { return null; };
                int gaps;
                a = ExplorerAddons.Read(from, out gaps).Find(delegate(ExplorerAddon x) { return string.Equals(x.Id, id, StringComparison.OrdinalIgnoreCase); });
            });
            if (a == null) throw new Refusal(Codes.Missing, "Nie ma już takiego dodatku.");
            using (ChangeJournal.Alone())
            {
                string sid = Changes.SidOf(c);
                Changes.NeedFree(c, sid, a.Id);
                if (a.Never != null) throw a.Never;
                if (a.Off) throw new Refusal(Codes.Refused, "Ten dodatek jest już wyłączony.");
                NeedTestPlace(a.Path);
                ChangeRecord change = Changes.New(sid, "addon", a.Id, a.Name);
                change.Summary = "Dodatek Eksploratora „" + a.Name + "” jest wyłączony na tym koncie. Zniknie, gdy Eksplorator uruchomi się ponownie, najpóźniej po zalogowaniu.";
                foreach (string number in a.Numbers)
                {
                    if (a.OffHere.Contains(number) || a.OffForAll.Contains(number)) continue;
                    ChangePart part = new ChangePart();
                    part.Kind = ChangePart.Value;
                    part.Place = RawKey.User;
                    part.Key = ExplorerAddons.Blocked;
                    part.Name = number.ToUpperInvariant();
                    part.After = RawKey.OfText("");
                    change.Parts.Add(part);
                }
                Changes.Make(c, change, null);
                r.Set("change", change.ToJson(change.State));
            }
        }

        static bool StopNow(Dictionary<string, object> args)
        {
            object v;
            if (!args.TryGetValue("stopNow", out v)) return false;
            if (!(v is bool)) throw new Refusal(Codes.Argument, "Nie wiadomo, czy zatrzymać usługę od razu.");
            return (bool)v;
        }

        Action<JObj> SetService(Client c, Dictionary<string, object> args)
        {
            Break(args);
            string key = Id(args, "service:").Substring(8), start = Json.Str(args, "start");
            if (start == null) throw new Refusal(Codes.Argument, "Usługa może startować później, ręcznie albo wcale.");
            bool stop = StopNow(args);
            ServiceFacts f = ServiceRules.Judge(key, start, stop);
            using (ChangeJournal.Alone())
            {
                string sid = Changes.SidOf(c);
                Changes.NeedFree(c, sid, "service:" + f.Key);
                ServiceRules.NeedLess(f, start);
                NeedWord(f.Guard, args);
                NeedTestPlace(f.Program);
                ChangeRecord change = Changes.New(sid, "service", "service:" + f.Key, f.Name);
                string how = start == "delayed" ? "startuje z opóźnieniem zamiast razem z Windowsem" : start == "manual" ? "startuje dopiero, gdy coś ją uruchomi, zamiast razem z Windowsem" : "jest wyłączona i nic jej nie uruchomi";
                change.Summary = "Usługa „" + f.Name + "” (" + f.Key + ") " + how + "." + (f.Effect == null ? "" : " " + f.Effect);
                ChangePart part = new ChangePart();
                part.Kind = ChangePart.Service;
                part.Key = f.Key;
                part.Name = start;
                part.Before = f.Now;
                part.After = ServiceSettings.Planned(f.Now, start);
                change.Parts.Add(part);
                change.StopNow = stop;
                if (!f.Consent)
                {
                    ServiceFollow.Expect(change);
                    Changes.Make(c, change, null);
                    return Followed(change);
                }
                string words = start == "delayed" ? "start opóźniony" : start == "manual" ? "start ręczny" : "wyłączenie";
                Ticket ticket = Wait(change, "service.set", ServiceText.Ticket("Zmień usługę", f.Name, f.Key, stop ? words + " i zatrzymanie teraz" : words));
                return delegate(JObj r) { Waits(r, ticket, change); };
            }
        }

        /// <summary>The change waits in the journal for Windows' consent; rs-admin finds it there by the ticket.</summary>
        static Ticket Wait(ChangeRecord change, string kind, string summary)
        {
            Ticket ticket = Tickets.Create(kind, summary);
            change.Consent = true;
            change.Ticket = ticket.Id;
            change.State = ChangeState.Waiting;
            ChangeJournal.Save(change);
            return ticket;
        }

        static Action<JObj> Followed(ChangeRecord change)
        {
            return delegate(JObj r)
            {
                ChangeRecord now = Changes.Follow(change);
                r.Set("change", now.ToJson(now.State));
            };
        }

        /// <summary>Only now, with its start as it is. „Cofnij” starts it again, as long as that is still something to undo (ServiceFollow.Look).</summary>
        Action<JObj> StopService(Client c, Dictionary<string, object> args)
        {
            ServiceFacts f = ServiceRules.Judge(Id(args, "service:").Substring(8), null, true);
            NeedWord(f.Guard, args);
            NeedTestPlace(f.Program);
            bool runs = ServicePower.Pid(f.Key) != 0;
            // Nobody is asked for a consent to what will not happen.
            string needed = runs && f.Consent ? ServicePower.Needed(f.Key) : null;
            if (!runs || needed != null) return delegate(JObj r) { Stopped(r, f.Key, needed, null); };
            using (ChangeJournal.Alone())
            {
                ChangeRecord change = Changes.New(Changes.SidOf(c), "stop", "service:" + f.Key, f.Name);
                change.Summary = "Zatrzymanie usługi „" + f.Name + "” (" + f.Key + "). Jej start się nie zmienił.";
                ChangePart part = new ChangePart();
                part.Kind = ChangePart.Stop;
                part.Key = f.Key;
                change.Parts.Add(part);
                change.StopNow = true;
                Changes.DropWaiting(change.Target);
                if (f.Consent)
                {
                    Ticket ticket = Wait(change, "service.stop", ServiceText.Ticket("Zatrzymaj usługę", f.Name, f.Key, null));
                    return delegate(JObj r) { Waits(r, ticket, change); };
                }
                ServiceFollow.Expect(change);
                if (!part.Running) return delegate(JObj r) { Stopped(r, f.Key, null, null); };
                change.State = ChangeState.Active;
                ChangeJournal.Save(change);
                return delegate(JObj r)
                {
                    ChangeRecord now = Changes.Follow(change);
                    Stopped(r, f.Key, now.Trouble, now.Dropped ? null : now);
                };
            }
        }

        static void Stopped(JObj r, string key, string trouble, ChangeRecord change)
        {
            r.Set("running", ServicePower.Pid(key) != 0).Set("trouble", trouble).Set("change", change == null ? null : change.ToJson(change.State));
        }

        /// <summary>A process this account may not end itself. From the client come only its number and its time of birth.</summary>
        void EndProcess(Client c, Dictionary<string, object> args, JObj r)
        {
            bool denied;
            string born = Json.Str(args, "born");
            using (HeldProcess p = HeldProcess.ToLook(Json.Long(args, "pid", 0), out denied))
            {
                if (p == null && denied) throw new Refusal(Codes.Refused, "Windows chroni ten proces i nikomu nie pozwala go zakończyć.");
                if (p == null || p.Born == 0 || HeldProcess.Text(p.Born) != born) throw new Refusal(Codes.Missing, "Ten proces już się zakończył.");
                ProcessFacts f = ProcessLook.At(p, ServiceTable.All());
                ProcessAnswer a = ProcessRules.Judge(f);
                if (a.Endable == ProcessAnswer.Never) throw new Refusal(a.Code, a.Why);
                NeedTestPlace(f.Program);
                Ticket ticket = Tickets.Create("process.end", ServiceText.EndProcess(f.Program, f.Pid), new JObj().Set("pid", f.Pid).Set("born", born).Set("program", f.Program));
                r.Set("ticketId", ticket.Id).Set("summary", ticket.Summary);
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

        /// <summary>
        /// None of Windows' own settings takes the client's rights, and some take their time: hibernation makes a file of
        /// gigabytes, the devices answer when they like. So all of it, there and back, is done outside the client's thread.
        /// </summary>
        Action<JObj> SetSystem(Client c, Dictionary<string, object> args)
        {
            Break(args);
            string sid = Changes.SidOf(c);
            return delegate(JObj r)
            {
                ChangeRecord change = SystemChanges.Set(changes, sid, args);
                r.Set("change", change.ToJson(change.State));
            };
        }

        Action<JObj> Undo(Client c, Dictionary<string, object> args)
        {
            Break(args);
            string id = Json.Str(args, "changeId");
            if (!Tickets.ValidId(id)) throw new Refusal(Codes.Argument, "Nieprawidłowy numer zmiany.");
            Ticket ticket;
            if (SystemChanges.Own(Changes.WhatOf(id))) return delegate(JObj r) { Followed(changes.Undo(null, id, out ticket))(r); };
            ChangeRecord change = changes.Undo(c, id, out ticket);
            if (ticket == null) return Followed(change);
            return delegate(JObj r) { Waits(r, ticket, change); };
        }
    }
}
