// The measurements of the next start that were asked for (docs/kontrakty.md 10, D51): one at most for an account, always for
// the account of the client itself, never one named by it. Each is a small file beside the settings of the service, so that a
// measurement nobody reported on is settled by the next start of the service.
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
        const string Left = "Pomiar startu jest skończony, ale jego zadania nie udało się usunąć z Harmonogramu zadań Windowsa. Program spróbuje jeszcze raz przy następnym otwarciu.";
        static readonly object Gate = new object();

        sealed class Order
        {
            public string Sid;
            /// <summary>null = it is over; what is left is only why there is no result.</summary>
            public string Id;
            public long ArmedAt;
            public string Trouble;
            public bool Runs;

            public string Task { get { return Scheduler.Own + "\\" + BootRunTask.NameFor(Id); } }
            public string File { get { return Places.Data + "\\" + File1 + Sid + File2; } }
        }

        public static void Arm(Client c, JObj r)
        {
            string sid = Changes.SidOf(c);
            lock (Gate)
            {
                Order o = Settle(sid);
                if (o != null && o.Id != null && o.Runs) throw new Refusal(Codes.Busy, "Pomiar startu właśnie trwa. Następny zamówisz, gdy się skończy.");
                // Asked for twice it is still one measurement.
                if (o == null || o.Id == null)
                {
                    if (!System.IO.File.Exists(Places.AgentExe)) throw new Refusal(Codes.Failed, "W folderze pomocnika nie ma programu, który mierzy start. Zainstaluj pomocnika jeszcze raz w Ustawieniach.");
                    o = new Order();
                    o.Sid = sid;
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
                if (o != null)
                {
                    if (o.Id != null) Scheduler.StopAndRemove(o.Task);
                    Forget(o);
                }
                Fill(r, null);
            }
        }

        public static void State(Client c, JObj r)
        {
            string sid = Changes.SidOf(c);
            lock (Gate) Fill(r, Settle(sid));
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

        /// <summary>At the start of the service: what ended without a word. Without a file the scheduler is not even asked.</summary>
        public static void Recover()
        {
            foreach (string f in Directory.GetFiles(Places.Data, File1 + "*" + File2))
            {
                string sid = Folders.PersonSid(Path.GetFileNameWithoutExtension(f).Substring(File1.Length));
                if (sid != null) lock (Gate) Settle(sid);
            }
        }

        /// <summary>Whether this is a task of a measurement: it is taken back where it was asked for, not on the list of tasks.</summary>
        public static bool Has(string path) { return path.StartsWith(Scheduler.Own + "\\" + BootRunTask.Prefix, StringComparison.OrdinalIgnoreCase); }

        /// <summary>null = this account has asked for nothing, and has nothing to be told.</summary>
        static Order Settle(string sid)
        {
            Order o = Load(sid);
            if (o == null || o.Id == null) return o;
            string task = o.Task, trouble;
            TaskRun? run = Scheduler.RunOf(task);
            BootRunStep step = BootRunFate.Of(run == null ? null : (int?)run.Value.State, run == null ? null : (int?)run.Value.Result, Tickets.NowMs() > o.ArmedAt + ValidMs, out trouble);
            o.Runs = step == BootRunStep.Runs;
            if (step != BootRunStep.Over) return o;
            try { Scheduler.StopAndRemove(task); }
            catch (Exception e)
            {
                // The file stays as it was, so the next look tries again.
                Log.Error("zadanie pomiaru startu: " + e.Message);
                o.Id = null;
                o.Trouble = Left;
                return o;
            }
            Log.Info("pomiar startu rozliczony: " + (trouble ?? "wynik jest"));
            return Close(o, trouble);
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
            bool waits = o != null && o.Id != null;
            r.Set("armed", waits && !o.Runs).Set("armedAt", waits ? (object)o.ArmedAt : null).Set("running", waits && o.Runs).Set("trouble", o == null ? null : o.Trouble);
        }

        static DateTime Utc(long ms) { return new DateTime(621355968000000000L + ms * 10000, DateTimeKind.Utc); }

        static Order Load(string sid)
        {
            Order o = new Order();
            o.Sid = sid;
            Dictionary<string, object> saved;
            try { saved = Json.ParseObject(System.IO.File.ReadAllText(o.File, new UTF8Encoding(false, true))); }
            catch (FileNotFoundException) { return null; }
            // Only administrators write here, so it is a broken disk at most. Its task ends on its last day by itself.
            catch (FormatException e) { Log.Error("pomiar startu: " + e.Message); return null; }
            o.Id = Json.Str(saved, "id");
            if (o.Id != null && !Tickets.ValidId(o.Id)) return null;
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
