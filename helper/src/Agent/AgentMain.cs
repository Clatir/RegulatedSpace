// rs-agent.exe: the window's own small program, on the user's ordinary account. It reads commands as JSON lines, lists the
// disks, asks for Windows' consent, and passes commands on to the service (docs/kontrakty.md 3).
using System;
using System.Collections.Generic;
using System.IO;
using System.Text;
using System.Threading;
using RegulatedSpace.Files;

namespace RegulatedSpace
{
    public static class AgentProgram
    {
        const int AliveMs = 2000;
        static readonly object Gate = new object();
        static Stream stdout;
        const int ConnectMs = 30000;
        /// <summary>
        /// The service answers one connection line by line, so what may take minutes has a connection of its own: moving, counting and
        /// the journal. Everything else goes on beside it, also the question how far a removal is and the wish to end it.
        /// </summary>
        static ServiceLink link, slow;
        static readonly HashSet<string> Slow = new HashSet<string>(StringComparer.Ordinal) { "q.put", "q.allow", "q.list", "q.restore", "q.allowBack", "q.ticket", "files.measure", "journal.list" };

        /// <summary>A line of the service goes to the window exactly as it came.</summary>
        public static void SendRaw(string line)
        {
            byte[] b = Lines.Bytes(line);
            lock (Gate)
            {
                try
                {
                    stdout.Write(b, 0, b.Length);
                    stdout.Flush();
                }
                catch (IOException)
                {
                    SystemRefresh.End();
                    // The window is gone: nobody to work for.
                    Environment.Exit(0);
                }
            }
        }

        public static void Send(JObj o) { SendRaw(Json.Write(o)); }

        public static int Run(string[] args)
        {
            if (args.Length == 1 && args[0] == Programs.TrialWord) return TrialHolder.Run();
            stdout = Console.OpenStandardOutput();
            LineReader input = new LineReader(Console.OpenStandardInput());
            AppDomain.CurrentDomain.UnhandledException += delegate(object s, UnhandledExceptionEventArgs e)
            {
                Send(new JObj().Set("type", "log").Set("level", "error").Set("message", "nieobsłużony wyjątek: " + e.ExceptionObject));
                SystemRefresh.End();
                Environment.Exit(3);
            };
            link = new ServiceLink(delegate() { return PipeLink.Connect(ConnectMs); }, SendRaw);
            slow = new ServiceLink(delegate() { return PipeLink.Connect(ConnectMs); }, SendRaw);
            Recorder.Failed = delegate(string why) { Send(new JObj().Set("type", "rec.failed").Set("error", why)); };
            FrameReader.Changed = delegate(bool on, string why) { Send(new JObj().Set("type", "rec.frames").Set("on", on).Set("why", why)); };
            using (Timer alive = new Timer(delegate { Send(new JObj().Set("type", "alive")); }, null, AliveMs, AliveMs))
            {
                while (true)
                {
                    string line;
                    try { line = input.Read(); }
                    catch (DecoderFallbackException) { continue; }
                    catch (IOException) { SystemRefresh.End(); return 2; }
                    if (line == null || !OnLine(line))
                    {
                        SystemRefresh.End();
                        return 0;
                    }
                }
            }
        }

        static bool OnLine(string line)
        {
            Dictionary<string, object> m;
            try { m = Json.ParseObject(line); }
            catch (FormatException)
            {
                Send(Lines.No(0, Codes.Argument, "Nieczytelne polecenie."));
                return true;
            }
            long id = Json.Long(m, "id", 0);
            string cmd = Json.Str(m, "cmd");
            switch (cmd)
            {
                case "init":
                    Send(Lines.Ok(id).Set("version", Build.Version).Set("pid", (long)Native.GetCurrentProcessId()));
                    break;
                case "quit":
                    return false;
                case "svc":
                    // One queue for all of a scan, because a cancel must not overtake the start it belongs to.
                    Dictionary<string, object> call = Json.Obj(m, "call");
                    (Slow.Contains(Json.Str(call, "cmd") ?? "") ? slow : link).Post(id, call);
                    break;
                case "files.measure":
                    // The sizes of the scan are in the file table, and an ordinary account cannot read that: the service does.
                    // Only of a network disk: there the service has no account.
                    if (NetCommands.HasNetwork(Paths(m))) Later(id, delegate(JObj r) { NetCommands.Measure(r, m); });
                    else slow.Post(id, m);
                    break;
                case "net.put":
                    Later(id, delegate(JObj r) { NetCommands.Put(r, m); });
                    break;
                case "net.list":
                    Later(id, delegate(JObj r) { NetList.Fill(r, m); });
                    break;
                case "net.restore":
                    Later(id, delegate(JObj r) { NetCommands.Restore(r, m); });
                    break;
                case "net.weigh":
                    Later(id, delegate(JObj r) { NetPurge.Weigh(r, m); });
                    break;
                case "net.purge":
                    Later(id, delegate(JObj r) { NetPurge.Purge(r, m); });
                    break;
                case "volumes":
                    Later(id, delegate(JObj r) { DiskList.Fill(r); });
                    break;
                case "helper.status":
                    Later(id, delegate(JObj r) { HelperState.Fill(r); });
                    break;
                case "helper.install":
                    Later(id, delegate(JObj r) { Finish(r, Programs.Setup(true, Window(m))); });
                    break;
                case "helper.remove":
                    Later(id, delegate(JObj r)
                    {
                        int code = Programs.Setup(false, Window(m)), kept = ExitCode.KeptChanges(code);
                        bool unknown = code == ExitCode.KeptUnknown;
                        r.Set("activeChanges", unknown ? null : (object)Math.Max(kept, 0)).Set("left", new List<object>(Directory.GetDirectories(Places.ProgramData, Names.Folder + ".obcy-*")));
                        Finish(r, kept < 0 && !unknown ? code : ExitCode.Ok);
                    });
                    break;
                case "admin.run":
                    Later(id, delegate(JObj r) { Finish(r, Programs.Ticket(Json.Str(m, "ticketId"), Json.Str(m, "summary"), Window(m))); });
                    break;
                case "startup.list":
                    Later(id, StartupList.Fill);
                    break;
                case "tasks.list":
                    Later(id, TaskList.Fill);
                    break;
                case "services.list":
                    Later(id, ServiceList.Fill);
                    break;
                case "addons.list":
                    Later(id, AddonList.Fill);
                    break;
                case "processes.sample":
                    Later(id, delegate(JObj r) { ProcessTable.Sample(r, (int)Json.Long(m, "ms", 1000)); });
                    break;
                case "sensors.read":
                    Later(id, Sensors.Fill);
                    break;
                case "system.facts":
                    Later(id, SystemFacts.Fill);
                    break;
                case "diagnosis.read":
                    Later(id, Diagnosis.Fill);
                    break;
                case "troubles.list":
                    Later(id, Troubles.Fill);
                    break;
                case "startup.other":
                    Later(id, StartupOther.Fill);
                    break;
                case "programs.list":
                    Later(id, ProgramList.Fill);
                    break;
                case "programs.uninstall":
                    string program = Json.Str(m, "program");
                    Later(id, delegate(JObj r)
                    {
                        Uninstaller.Run(r, program, Json.Long(m, "waitMs", long.MaxValue), delegate() { Send(new JObj().Set("type", "uninstall.started").Set("program", program)); });
                    });
                    break;
                case "programs.uninstall.stop":
                    Uninstaller.StopWaiting(Json.Str(m, "program"));
                    Send(Lines.Ok(id));
                    break;
                case "programs.there":
                    Later(id, delegate(JObj r) { r.Set("there", ProgramList.There(Json.Str(m, "program"))); });
                    break;
                case "bin.check":
                    Later(id, delegate(JObj r)
                    {
                        using (System.Security.Principal.WindowsIdentity me = System.Security.Principal.WindowsIdentity.GetCurrent())
                            foreach (BinOfDisk b in CleanTickets.Bins(m)) if (RecycleBin.Newer(b, me.User.Value)) throw new Refusal(ExitCode.ProtocolCode(ExitCode.BinChanged), ExitCode.Text(ExitCode.BinChanged));
                    });
                    break;
                case "app.list":
                    Later(id, delegate(JObj r) { OpenPrograms.List(r, m.ContainsKey("names") ? m["names"] as List<object> : null); });
                    break;
                case "app.close":
                    Later(id, delegate(JObj r) { OpenPrograms.Close(Json.Long(m, "pid", 0), Json.Str(m, "born")); });
                    break;
                case "app.kill":
                    Later(id, delegate(JObj r) { OpenPrograms.Kill(Json.Long(m, "pid", 0), Json.Str(m, "born")); });
                    break;
                case "process.close":
                    Later(id, delegate(JObj r) { OneProcess.Close(r, Json.Long(m, "pid", 0), Json.Str(m, "born"), Json.Bool(m, "ack", false)); });
                    break;
                case "process.kill":
                    Later(id, delegate(JObj r) { OneProcess.Kill(Json.Long(m, "pid", 0), Json.Str(m, "born")); });
                    break;
                case "addon.open":
                    Later(id, delegate(JObj r) { AddonPage.Open(r, Json.Str(m, "where"), Json.Str(m, "profile")); });
                    break;
                case "usage.user":
                    Later(id, UserUsage.Fill);
                    break;
                case "rec.start":
                    Later(id, delegate(JObj r) { Recorder.Start(r, Json.Bool(m, "frames", false)); });
                    break;
                case "rec.mark":
                    Later(id, delegate(JObj r) { Recorder.Mark(r, Json.Str(m, "out")); });
                    break;
                case "rec.stop":
                    Later(id, delegate(JObj r) { Recorder.Stop(); });
                    break;
                case "files.digest":
                    int processors = Environment.ProcessorCount;
#if RS_TEST
                    processors = (int)Json.Long(m, "processors", processors);
#endif
                    Later(id, delegate(JObj r) { FileDigest.Fill(r, Json.Str(m, "runId"), Paths(m), Json.Bool(m, "whole", false), processors); });
                    break;
                case "files.digest.stop":
                    FileDigest.Stop(Json.Str(m, "runId"));
                    Send(Lines.Ok(id));
                    break;
                case "walk.start":
                    Try(id, delegate() { WalkCommand.Start(id, Json.Str(m, "path"), Json.Str(m, "out"), Json.Str(m, "scanId")); });
                    break;
                case "walk.write":
                    Try(id, delegate() { WalkCommand.Write(Json.Str(m, "scanId")); Send(Lines.Ok(id)); });
                    break;
                case "walk.cancel":
                    Try(id, delegate() { WalkCommand.Cancel(Json.Str(m, "scanId")); Send(Lines.Ok(id)); });
                    break;
                case "move.check":
                    Later(id, delegate(JObj r) { MoveCommand.Check(r, m); });
                    break;
                case "move.left":
                    Later(id, MoveCommand.Unfinished);
                    break;
                case "move.start":
                    MoveCommand.Start(id, m);
                    break;
                case "move.cancel":
                    Try(id, delegate() { MoveCommand.Cancel(Json.Str(m, "moveId")); Send(Lines.Ok(id)); });
                    break;
                case "cloud.free":
                    Later(id, delegate(JObj r) { MoveCommand.Free(r, m); });
                    break;
                case "system.settings":
#if RS_TEST
                    WakeDevices.StallMs = (int)Json.Long(m, "stall", 0);
#endif
                    Later(id, delegate(JObj r) { SystemSettings.Fill(r, Json.Str(m, "only"), Json.Long(m, "wakeReading", 0)); });
                    break;
                case "display.try":
                    Later(id, delegate(JObj r) { SystemRefresh.Try(r, m, false); });
                    break;
                case "display.set":
                    Later(id, delegate(JObj r) { SystemRefresh.Try(r, m, true); });
                    break;
                case "display.keep":
                    Later(id, SystemRefresh.Keep);
                    break;
                case "display.drop":
                    Later(id, delegate(JObj r) { SystemRefresh.Drop(); });
                    break;
#if RS_TEST
                case "move.test.go":
                    MoveCommand.Continue();
                    Send(Lines.Ok(id));
                    break;
#endif
                default:
                    Send(Lines.No(id, Codes.Unknown, "Nieznane polecenie."));
                    break;
            }
            return true;
        }

        /// <summary>For a command that sends its own answer; a refusal is the answer of the rest. Beside the other commands: a disk
        /// that sleeps answers when it wants.</summary>
        static void Try(long id, Action work)
        {
            Thread t = new Thread(delegate()
            {
                try { work(); }
                catch (Refusal e) { Send(Lines.No(id, e.Code, e.Message)); }
                catch (Exception e) { Send(Lines.No(id, Codes.Failed, "Program pomocniczy nie wykonał polecenia: " + e.Message)); }
            });
            t.IsBackground = true;
            t.Start();
        }

        /// <summary>A consent waits for a person and a network disk for its server: the other commands go on meanwhile.</summary>
        static void Later(long id, Action<JObj> work)
        {
            Thread t = new Thread(delegate()
            {
                JObj r = Lines.Ok(id);
                try { work(r); }
                catch (Refusal e) { r = Lines.No(id, e.Code, e.Message); }
                catch (Exception e) { r = Lines.No(id, Codes.Failed, "Program pomocniczy nie wykonał polecenia: " + e.Message); }
                Send(r);
            });
            t.IsBackground = true;
            t.Start();
        }

        static IList<object> Paths(Dictionary<string, object> m)
        {
            object list;
            return m.TryGetValue("paths", out list) ? list as IList<object> : null;
        }

        static void Finish(JObj r, int code)
        {
            if (code != ExitCode.Ok) throw new Refusal(ExitCode.ProtocolCode(code), ExitCode.Text(code));
            r.Set("exitCode", code);
        }

        /// <summary>The window Windows puts its consent in front of; without it the consent may only blink on the taskbar.</summary>
        static IntPtr Window(Dictionary<string, object> m)
        {
            long h;
            return long.TryParse(Json.Str(m, "hwnd"), System.Globalization.NumberStyles.None, System.Globalization.CultureInfo.InvariantCulture, out h) ? new IntPtr(h) : IntPtr.Zero;
        }
    }
}
