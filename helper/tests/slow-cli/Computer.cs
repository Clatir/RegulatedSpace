// A made-up computer with one service and one change of it, in place of what asks Windows (ServicePower, ServiceSettings,
// WindowsRun, ChangeJournal). What happens in the middle of a stop or a start is in the question, step by step, so that every
// race of helper/src/Common/ServiceFollow.cs comes out the same each time.
using System;
using System.Collections.Generic;
using System.ComponentModel;

namespace RegulatedSpace
{
    public static class RawKey { public const string Machine = "HKLM"; }

    public static class Log
    {
        public static void Info(string line) { }
        public static void Warn(string line) { }
        public static void Error(string line) { }
    }

    public static class WindowsRun
    {
        public static string Id = "teraz";
        public static string Now() { return Id; }
    }

    public static class ServiceSettings
    {
        public const int StartOff = 4;
        public static string Now(string key) { return Computer.SwitchedOff ? "4" : "2"; }
        public static int Start(string settings) { return int.Parse(settings); }
        public static bool Same(string a, string b) { return a != null && a == b; }
    }

    public static class ChangeJournal
    {
        static readonly Dictionary<string, ChangeRecord> kept = new Dictionary<string, ChangeRecord>();

        sealed class Turn : IDisposable { public void Dispose() { } }

        public static IDisposable Alone() { return new Turn(); }

        static ChangeRecord Copy(ChangeRecord r)
        {
            if (r == null) return null;
            ChangeRecord c = new ChangeRecord();
            c.Id = r.Id; c.Target = r.Target; c.State = r.State; c.StopNow = r.StopNow; c.StopPid = r.StopPid; c.StopWhy = r.StopWhy; c.StopTaken = r.StopTaken;
            c.StartDue = r.StartDue; c.StartWhy = r.StartWhy; c.Run = r.Run; c.Ticket = r.Ticket;
            foreach (ChangePart p in r.Parts) { ChangePart x = new ChangePart(); x.Kind = p.Kind; x.Key = p.Key; x.Before = p.Before; x.Running = p.Running; c.Parts.Add(x); }
            return c;
        }

        public static ChangeRecord Load(string id) { return kept.ContainsKey(id) ? Copy(kept[id]) : null; }
        public static List<ChangeRecord> All() { return new List<ChangeRecord>(kept.Values).ConvertAll<ChangeRecord>(Copy); }
        public static void Save(ChangeRecord r) { kept[r.Id] = Copy(r); }
        public static void Drop(string id) { kept.Remove(id); }
        public static void Empty() { kept.Clear(); }
    }

    public static class ServicePower
    {
        public const int NotThere = 1060;
        public const string NotWanted = "";

        public static uint Pid(string key)
        {
            if (Computer.Pid < 0) throw new Win32Exception(NotThere);
            return (uint)Computer.Pid;
        }

        public static bool Runs(string key) { return Pid(key) != 0 && !Computer.Stopping; }

        public static string Stop(string key, Func<bool> wanted, out bool asked)
        {
            Computer.Did.Add("stop");
            asked = false;
            foreach (List<object> round in Computer.StopRounds)
            {
                if (!wanted()) return NotWanted;
                foreach (object e in round) if (Computer.Happens((string)e)) asked = true;
            }
            return !wanted() ? NotWanted : Computer.Pid == 0 ? null : "Nadal działa.";
        }

        public static string Start(string key, Func<bool> wanted, long told)
        {
            Computer.Did.Add("start");
            foreach (List<object> round in Computer.StartRounds)
            {
                if (!wanted()) return NotWanted;
                if (Runs(key) && Computer.Pid != told) return null;
                foreach (object e in round) Computer.Happens((string)e);
            }
            return !wanted() ? NotWanted : Computer.Pid != 0 ? null : "Nie ruszyła.";
        }
    }

    public static class Computer
    {
        public static long Pid;
        public static bool Stopping, SwitchedOff;
        public static List<object> Did, StopRounds, StartRounds;

        /// <summary>true = it was the order to stop.</summary>
        public static bool Happens(string what)
        {
            switch (what)
            {
                case "order": Stopping = true; return true;
                // Taken, but the program says nothing (1053): for Windows it runs as before.
                case "deaf": return true;
                case "down": Pid = 0; Stopping = false; break;
                case "up": Pid = 200; Stopping = false; break;
                case "gone": Pid = -1; break;
                case "off": SwitchedOff = true; break;
                case "restart": WindowsRun.Id = "potem"; Pid = 0; break;
                case "undo":
                    ChangeRecord r = ChangeJournal.Load("z");
                    ServiceFollow.ExpectBack(r);
                    r.State = ChangeState.Undone;
                    ChangeJournal.Save(r);
                    break;
                case "prepare":
                    ChangeRecord q = ChangeJournal.Load("z");
                    ServiceFollow.ExpectBack(q);
                    ChangeJournal.Save(q);
                    break;
                case "admin":
                    ChangeRecord t = ChangeJournal.Load("z");
                    t.Ticket = "nowy";
                    ChangeJournal.Save(t);
                    break;
                case "look":
                    ChangeRecord x = ChangeJournal.Load("z");
                    if (ServiceFollow.Look(x)) ChangeJournal.Save(x);
                    break;
                default: throw new FormatException("nieznane zdarzenie");
            }
            return false;
        }

        static List<object> Events(Dictionary<string, object> q, string name) { return q.ContainsKey(name) ? (List<object>)q[name] : new List<object>(); }

        /// <summary>The change is prepared and made (`run`: false = broken off right after it), then `then` happens, and the answer is what the list says.</summary>
        public static void Answer(Dictionary<string, object> q, JObj a)
        {
            Pid = Json.Long(q, "pid", 100);
            Stopping = SwitchedOff = false;
            WindowsRun.Id = "teraz";
            Did = new List<object>();
            StopRounds = Events(q, "stop");
            StartRounds = Events(q, "start");
            ChangeRecord r = new ChangeRecord();
            r.Id = "z";
            r.Target = "service:X";
            r.StopNow = Json.Bool(q, "stopNow", true);
            ChangePart p = new ChangePart();
            p.Kind = Json.Str(q, "kind") ?? ChangePart.Service;
            p.Key = "X";
            p.Before = p.Kind == ChangePart.Stop ? null : ServiceSettings.Now(p.Key);
            r.Parts.Add(p);
            // An older change of the same service, undone but not started again.
            ChangeRecord old = new ChangeRecord();
            old.Id = "a";
            old.Target = "SERVICE:x";
            old.State = ChangeState.Undone;
            old.StartDue = true;
            old.Parts.Add(p);
            ChangeJournal.Empty();
            ChangeJournal.Save(old);
            ServiceFollow.Expect(r);
            r.State = Json.Str(q, "state") ?? ChangeState.Active;
            ChangeJournal.Save(r);
            if (Json.Bool(q, "run", true))
            {
                ChangeRecord now = ServiceFollow.Run(r);
                a.Set("answer", now.State).Set("said", ServiceFollow.NoteNow(now, now.State)).Set("dropped", now.Dropped);
            }
            foreach (object e in Events(q, "then"))
            {
                if ((string)e == "follow") ServiceFollow.Run(ChangeJournal.Load("z"));
                else Happens((string)e);
            }
            ChangeRecord kept = ChangeJournal.Load("z");
            a.Set("did", Did).Set("pid", Pid).Set("state", kept == null ? null : kept.State).Set("listed", kept == null ? null : ServiceFollow.NoteNow(kept, kept.State))
                .Set("due", kept != null && kept.StartDue).Set("older", ChangeJournal.Load("a").StartDue).Set("ticket", kept == null ? null : kept.Ticket);
        }
    }
}
