// The measurements of the next start that were asked for (docs/kontrakty.md 10, D51): one at most for an account, always for
// the account of the client itself, never one named by it. Each is a small file beside the settings of the service, so that a
// measurement nobody reported on is settled by the next start of the service. A task none of these files knows of is removed:
// it would measure at a sign-in nobody asked about, and nothing would take it away for 30 days.
using System;
using System.Collections.Generic;
using System.IO;
using System.Text;

namespace RegulatedSpace
{
    public static class BootRunOrders
    {
        const long ValidMs = 30L * 24 * 3600 * 1000;
        const string File1 = "pomiar-startu-", File2 = ".json";
        const string Left = "Zadania po poprzednim pomiarze startu nie udało się usunąć z Harmonogramu zadań Windowsa, więc następnego nie można jeszcze zamówić.";
        const string Stuck = "Zadania pomiaru startu nie udało się usunąć z Harmonogramu zadań Windowsa. Spróbuj jeszcze raz.";
        static readonly object Gate = new object();

        sealed class Order
        {
            public string Sid;
            /// <summary>null = it is over; what is left is only why there is no result.</summary>
            public string Id;
            public long ArmedAt;
            public string Trouble;
            public bool Runs;
            /// <summary>It is over, but Windows did not let go of its task.</summary>
            public bool Left;
            /// <summary>The file is there and says nothing, so nobody knows which task is its own.</summary>
            public bool Damaged;

            public string Task { get { return Scheduler.Own + "\\" + BootRunTask.NameFor(Id); } }
            public string File { get { return Path.Combine(Places.Data, File1 + Sid + File2); } }
        }

        public static void Arm(Client c, JObj r)
        {
            string sid = Changes.SidOf(c);
            lock (Gate)
            {
                Order o = Settle(sid);
                if (o != null && o.Runs) throw new Refusal(Codes.Busy, "Pomiar startu właśnie trwa. Następny zamówisz, gdy się skończy.");
                // Asked for twice it is still one measurement; and none begins beside a task of another.
                if (o != null && o.Left) throw new Refusal(Codes.Failed, Left);
                if (o == null || o.Id == null)
                {
                    if (!Sweep()) throw new Refusal(Codes.Failed, Left);
                    if (!System.IO.File.Exists(Places.AgentExe)) throw new Refusal(Codes.Failed, "W folderze pomocnika nie ma programu, który mierzy start. Zainstaluj pomocnika jeszcze raz w Ustawieniach.");
                    o = Nobody(sid);
                    o.Id = Guid.NewGuid().ToString("N");
                    o.ArmedAt = Tickets.NowMs();
                    // First the file: a task nobody remembers would start at every sign-in until its last day.
                    Save(o);
                    try { Scheduler.Make(o.Task, BootRunTask.Xml(sid, Places.AgentExe, o.Id, Utc(o.ArmedAt + ValidMs)), sid); }
                    catch
                    {
                        Forget(o);
                        throw;
                    }
                    Log.Info("pomiar następnego startu: " + o.Id);
                }
                Fill(r, o);
            }
        }

        public static void Disarm(Client c, JObj r)
        {
            string sid = Changes.SidOf(c);
            lock (Gate)
            {
                Order o = Load(sid);
                bool own = o != null && o.Id != null;
                if (own)
                {
                    if (!Gone(o.Task)) throw new Refusal(Codes.Failed, Stuck);
                    Forget(o);
                }
                if (!Sweep())
                {
                    // What was asked for is taken back; a task nobody asked for is a trouble of its own.
                    if (!own) throw new Refusal(Codes.Failed, Stuck);
                    Fill(r, Stays(Nobody(sid)));
                    return;
                }
                // Only then the damaged file: without it nobody would know that something is left.
                if (!own && o != null) Forget(o);
                Fill(r, null);
            }
        }

        public static void State(Client c, JObj r)
        {
            string sid = Changes.SidOf(c);
            lock (Gate)
            {
                Order o = Settle(sid);
                // A task nobody remembers stands in the way of the next measurement, so the window has to know of it.
                if ((o == null || (o.Id == null && !o.Left)) && !Sweep()) o = Stays(o ?? Nobody(sid));
                Fill(r, o);
            }
        }

        /// <summary>
        /// The agent at the end of the measurement. It still works, so its task is removed but not stopped. Any program of the
        /// account can say this too: it can take back a measurement of its own account, as the window can.
        /// </summary>
        public static void Done(Client c, Dictionary<string, object> args)
        {
            string id = Json.Str(args, "run"), outcome = Json.Str(args, "outcome"), sid = Changes.SidOf(c);
            if (!Tickets.ValidId(id) || (outcome != BootRunTask.Saved && outcome != BootRunTask.Second && outcome != BootRunTask.NoPlace && outcome != BootRunTask.Broken)) throw new Refusal(Codes.Argument, "Nieprawidłowy wynik pomiaru.");
            lock (Gate)
            {
                Order o = Load(sid);
                if (o == null || o.Id != id) throw new Refusal(Codes.Missing, "Nie ma takiego pomiaru.");
                Scheduler.Remove(o.Task);
                Close(o, BootRunFate.Ended(BootRunTask.CodeOf(outcome)));
            }
        }

        /// <summary>At the start of the service: what ended without a word, and what nobody remembers asking for.</summary>
        public static void Recover()
        {
            lock (Gate)
            {
                foreach (string sid in Asked())
                {
                    try { Settle(sid); }
                    // One that cannot be settled now is no reason to leave the others.
                    catch (Exception e) { Log.Error("pomiar startu: " + e.Message); }
                }
                Sweep();
            }
        }

        /// <summary>The accounts that have a file here.</summary>
        static List<string> Asked()
        {
            List<string> all = new List<string>();
            foreach (string f in Directory.GetFiles(Places.Data, File1 + "*" + File2))
            {
                string sid = Folders.PersonSid(Path.GetFileNameWithoutExtension(f).Substring(File1.Length));
                if (sid != null) all.Add(sid);
            }
            return all;
        }

        /// <summary>
        /// Removes the tasks of measurements no file knows of: the file was damaged, or the whole folder was put aside by an
        /// installation. false = Windows did not let go of one.
        /// </summary>
        static bool Sweep()
        {
            try
            {
                List<string> found = Scheduler.Named(BootRunTask.Prefix);
                if (found.Count == 0) return true;
                Dictionary<string, bool> known = new Dictionary<string, bool>(StringComparer.OrdinalIgnoreCase);
                foreach (string sid in Asked())
                {
                    Order o = Load(sid);
                    if (o != null && o.Id != null) known[o.Task] = true;
                }
                bool all = true;
                foreach (string task in found)
                {
                    if (known.ContainsKey(task)) continue;
                    Log.Warn("zadanie pomiaru startu, którego nikt nie zamawiał: " + task);
                    all = Gone(task) && all;
                }
                return all;
            }
            catch (Exception e)
            {
                Log.Error("zadania pomiaru startu: " + e.Message);
                return false;
            }
        }

        /// <summary>false = Windows did not let go of it.</summary>
        static bool Gone(string task)
        {
            try { Scheduler.StopAndRemove(task); return true; }
            catch (Exception e)
            {
                Log.Error("zadanie pomiaru startu: " + e.Message);
                return false;
            }
        }

        /// <summary>Whether this is a task of a measurement: it is taken back where it was asked for, not on the list of tasks.</summary>
        public static bool Has(string path) { return path.StartsWith(Scheduler.Own + "\\" + BootRunTask.Prefix, StringComparison.OrdinalIgnoreCase); }

        /// <summary>null = this account has asked for nothing, and has nothing to be told.</summary>
        static Order Settle(string sid)
        {
            Order o = Load(sid);
            if (o == null) return null;
            if (o.Damaged) return Sweep() ? Close(o, BootRunFate.Unreadable) : Stays(o);
            if (o.Id == null) return o;
            string task = o.Task, trouble;
            TaskRun? run = Scheduler.RunOf(task);
            BootRunStep step = BootRunFate.Of(run == null ? null : (int?)run.Value.State, run == null ? null : (int?)run.Value.Result, Tickets.NowMs() > o.ArmedAt + ValidMs, out trouble);
            o.Runs = step == BootRunStep.Runs;
            if (step != BootRunStep.Over) return o;
            if (!Gone(task)) return Stays(o);
            Log.Info("pomiar startu rozliczony: " + (trouble ?? "wynik jest"));
            return Close(o, trouble);
        }

        static Order Nobody(string sid)
        {
            Order o = new Order();
            o.Sid = sid;
            return o;
        }

        /// <summary>The file stays as it was, so the next look tries again.</summary>
        static Order Stays(Order o)
        {
            o.Left = true;
            o.Runs = false;
            o.Trouble = Left;
            return o;
        }

        static Order Close(Order o, string trouble)
        {
            o.Id = null;
            o.Trouble = trouble;
            if (trouble != null) { Save(o); return o; }
            Forget(o);
            return null;
        }

        static void Fill(JObj r, Order o)
        {
            bool waits = o != null && o.Id != null && !o.Left;
            r.Set("armed", waits && !o.Runs).Set("armedAt", waits ? (object)o.ArmedAt : null).Set("running", waits && o.Runs).Set("trouble", o == null ? null : o.Trouble).Set("left", o != null && o.Left);
        }

        static DateTime Utc(long ms) { return new DateTime(621355968000000000L + ms * 10000, DateTimeKind.Utc); }

        static Order Load(string sid)
        {
            Order o = new Order();
            o.Sid = sid;
            Dictionary<string, object> saved = null;
            try { saved = Json.ParseObject(System.IO.File.ReadAllText(o.File, new UTF8Encoding(false, true))); }
            catch (FileNotFoundException) { return null; }
            // Only administrators write here, so it is a broken disk at most.
            catch (FormatException e) { Log.Error("pomiar startu: " + e.Message); }
            catch (DecoderFallbackException e) { Log.Error("pomiar startu: " + e.Message); }
            o.Id = saved == null ? null : Json.Str(saved, "id");
            o.Damaged = saved == null || (o.Id == null ? Json.Str(saved, "trouble") == null : !Tickets.ValidId(o.Id));
            if (o.Damaged) { o.Id = null; return o; }
            o.ArmedAt = Json.Long(saved, "armedAt", 0);
            o.Trouble = Json.Str(saved, "trouble");
            return o;
        }

        static void Save(Order o)
        {
            string fresh = o.File + ".new";
            byte[] b = Lines.Bytes(Json.Write(new JObj().Set("id", o.Id).Set("armedAt", o.ArmedAt).Set("trouble", o.Trouble)));
            using (FileStream f = new FileStream(fresh, FileMode.Create, FileAccess.Write, FileShare.None, 4096, FileOptions.WriteThrough))
            {
                f.Write(b, 0, b.Length);
                f.Flush(true);
            }
            if (!Native.MoveFileEx(fresh, o.File, Native.MOVEFILE_REPLACE_EXISTING | Native.MOVEFILE_WRITE_THROUGH)) throw new System.ComponentModel.Win32Exception();
        }

        static void Forget(Order o) { System.IO.File.Delete(o.File); }
    }
}
