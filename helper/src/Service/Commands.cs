// The closed table of the service's commands (docs/kontrakty.md 3). Any program of the user's account can send any line, so
// each command checks its arguments as if from a stranger, and what is not in the table does not exist.
using System;
using System.Collections.Generic;
using System.Threading;

namespace RegulatedSpace
{
    public sealed class Commands
    {
        /// <summary>Fills the answer in; returns what to do after it was sent (null = nothing).</summary>
        delegate Action Command(Client client, Dictionary<string, object> args, JObj answer);

        readonly Dictionary<string, Command> table = new Dictionary<string, Command>(StringComparer.Ordinal);
        /// <summary>Long questions: the first part on the client's thread, what it returns on another one.</summary>
        readonly Dictionary<string, Func<Client, Dictionary<string, object>, Action<JObj>>> beside = new Dictionary<string, Func<Client, Dictionary<string, object>, Action<JObj>>>(StringComparer.Ordinal);
        /// <summary>Any program of the account can ask, so no more than this at once.</summary>
        const int MostBeside = 8;
        int working;
        /// <summary>Those that change something may wait long for Windows, so one account has no more of them on their way.</summary>
        const int MostChanges = 4;
        static readonly List<string> Changing = new List<string> { "service.set", "service.stop", "system.set", "change.undo" };
        /// <summary>How many each account (SID) has; also the lock of `working`.</summary>
        readonly Dictionary<string, int> changing = new Dictionary<string, int>(StringComparer.Ordinal);
        readonly Scans scans;
        public readonly FrameCommands Frames = new FrameCommands();
#if RS_TEST
        readonly Config config;
        readonly PathGuard guard;
#endif

        public Commands(Config config, Scans scans)
        {
            this.scans = scans;
            table["hello"] = Hello;
            table["scan.start"] = ScanStart;
            // Reads a thousand files, and nothing in it depends on who asks.
            beside["usage.system"] = delegate(Client c, Dictionary<string, object> a) { return delegate(JObj r) { UsageReader.Fill(r, config.Owner); }; };
            table["scan.cancel"] = delegate(Client c, Dictionary<string, object> a, JObj r) { scans.Cancel(ScanId(a)); return null; };
            table["scan.release"] = delegate(Client c, Dictionary<string, object> a, JObj r) { scans.Release(ScanId(a)); return null; };
            table["clean.ticket"] = delegate(Client c, Dictionary<string, object> a, JObj r) { CleanTickets.Create(a, r); return null; };
            table["clean.result"] = delegate(Client c, Dictionary<string, object> a, JObj r) { CleanTickets.Freed(a, r); return null; };
            new SlowCommands(config).AddTo(delegate(string name, Action<Client, Dictionary<string, object>, JObj> work)
            {
                table[name] = delegate(Client c, Dictionary<string, object> a, JObj r) { work(c, a, r); return null; };
            }, beside.Add);
            table["frames.start"] = delegate(Client c, Dictionary<string, object> a, JObj r) { Frames.Start(c, a, r); return null; };
            table["frames.take"] = delegate(Client c, Dictionary<string, object> a, JObj r) { Frames.Take(c, a, r); return null; };
            table["frames.stop"] = delegate(Client c, Dictionary<string, object> a, JObj r) { Frames.Stop(c, a, r); return null; };
            QuarantineCommands q = new QuarantineCommands(config);
            table["q.put"] = q.Put;
            table["q.allow"] = q.Allow;
            table["q.list"] = q.List;
            table["q.restore"] = q.Restore;
            table["q.allowBack"] = q.AllowBack;
            table["q.ticket"] = q.Ticket;
            table["q.purging"] = q.Purging;
            table["q.purgeStop"] = q.PurgeStop;
            beside["files.measure"] = q.Measure;
            table["files.measureStop"] = q.MeasureStop;
            table["journal.list"] = q.Journal;
            table["net.ticket"] = NetTickets.Ticket;
            table["net.consent"] = NetTickets.Consent;
            q.Start();
#if RS_TEST
            this.config = config;
            guard = new PathGuard(config.Owner, config.TestRoot);
            table["guard.check"] = GuardCheck;
            table["ticket.test"] = delegate(Client c, Dictionary<string, object> a, JObj r) { r.Set("ticketId", Tickets.Create("test", Json.Str(a, "summary")).Id); return null; };
#endif
        }

        public void OnLine(Client client, string line)
        {
            long id = 0;
            JObj answer;
            Action after = null;
            try
            {
                Dictionary<string, object> m = Json.ParseObject(line);
                id = Json.Long(m, "id", 0);
                Command command;
                string cmd = Json.Str(m, "cmd");
                // The rights can change while the service runs: „Kontynuuj” in the Explorer. A scan can be stopped all the same.
                if (cmd != "scan.cancel" && Folders.DistrustData() != null)
                {
                    // Also of the log. The next installation starts the service anew, and that one begins a log of its own.
                    Log.Init(null);
                    client.Send(Lines.No(id, Codes.Failed, ExitCode.Text(ExitCode.ServiceFolder)).Set("sent", false));
                    return;
                }
                Func<Client, Dictionary<string, object>, Action<JObj>> question;
                if (cmd != null && beside.TryGetValue(cmd, out question)) { Beside(client, id, Changing.Contains(cmd) ? Changes.SidOf(client) : null, delegate() { return question(client, m); }); return; }
                if (cmd == null || !table.TryGetValue(cmd, out command)) answer = Lines.No(id, Codes.Unknown, "Pomocnik nie zna takiego polecenia.");
                else
                {
                    answer = Lines.Ok(id);
                    after = command(client, m, answer);
                }
            }
            catch (FormatException) { answer = Lines.No(id, Codes.Argument, "Nieczytelne polecenie."); }
            catch (Refusal e) { answer = Lines.No(id, e.Code, e.Message); }
            catch (Exception e)
            {
                Log.Error("polecenie: " + e);
                answer = Lines.No(id, Codes.Failed, "Pomocnik nie wykonał polecenia: " + e.Message);
            }
            client.Send(answer);
            if (after != null) after();
        }

        /// <summary>A place is taken before the question is asked: one that has already changed something may not be turned away.</summary>
        void Beside(Client client, long id, string changer, Func<Action<JObj>> question)
        {
            Take(changer);
            Action<JObj> work;
            try { work = question(); }
            catch
            {
                Leave(changer);
                throw;
            }
            Thread t = new Thread(delegate()
            {
                JObj answer = Lines.Ok(id);
                try { work(answer); }
                catch (Refusal e) { answer = Lines.No(id, e.Code, e.Message); }
                catch (Exception e)
                {
                    Log.Error("polecenie: " + e);
                    answer = Lines.No(id, Codes.Failed, "Pomocnik nie wykonał polecenia: " + e.Message);
                }
                Leave(changer);
                client.Send(answer);
            });
            t.IsBackground = true;
            t.Start();
        }

        /// <summary>`changer`: the account, when the command changes something.</summary>
        void Take(string changer)
        {
            lock (changing)
            {
                int its = 0;
                if (changer != null) changing.TryGetValue(changer, out its);
                if (its >= MostChanges) throw new Refusal(Codes.Busy, "Pomocnik wprowadza już kilka zmian. Spróbuj za chwilę.");
                if (working >= MostBeside) throw new Refusal(Codes.Busy, "Pomocnik odpowiada już na kilka takich pytań. Spróbuj za chwilę.");
                working++;
                if (changer != null) changing[changer] = its + 1;
            }
        }

        void Leave(string changer)
        {
            lock (changing)
            {
                working--;
                if (changer != null && --changing[changer] == 0) changing.Remove(changer);
            }
        }

        static Action Hello(Client c, Dictionary<string, object> args, JObj r)
        {
            r.Set("version", Build.Version).Set("pid", (long)Native.GetCurrentProcessId()).Set("test", Names.Test);
            return null;
        }

        static string ScanId(Dictionary<string, object> args)
        {
            string id = Json.Str(args, "scanId");
            if (!Tickets.ValidId(id)) throw new Refusal(Codes.Argument, "Nieprawidłowy numer skanu.");
            return id;
        }

        Action ScanStart(Client c, Dictionary<string, object> args, JObj r)
        {
            VolumeFacts v = Volumes.NeedInternalNtfs(Json.Str(args, "letter"));
#if RS_TEST
            if (!string.Equals(v.Letter + ":", config.TestRoot.Substring(0, 2), StringComparison.OrdinalIgnoreCase))
                throw new Refusal(Codes.RefusedTest, "Wersja testowa skanuje tylko dysk z miejscem testu.");
#endif
            Scan scan = scans.Reserve(c, v);
            r.Set("scanId", scan.Id);
            return delegate() { scans.Begin(scan); };
        }

#if RS_TEST
        Action GuardCheck(Client c, Dictionary<string, object> args, JObj r)
        {
            using (GuardedPath g = guard.Open(Json.Str(args, "path"), 0))
                r.Set("path", g.Path).Set("volume", g.Volume.Serial).Set("fileId", g.FileId).Set("dir", g.Directory).Set("links", g.Links);
            return null;
        }
#endif
    }
}
