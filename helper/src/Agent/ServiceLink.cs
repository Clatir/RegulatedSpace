// The agent's connection to the service. It starts the service when the window first needs it, proves who answers
// (PipeLink), and passes lines both ways unchanged. While it is open the service keeps running; it closes with the window.
using System;
using System.Collections.Generic;
using System.IO;
using System.IO.Pipes;
using System.Text;
using System.Threading;

namespace RegulatedSpace
{
    public sealed class ServiceLink
    {
        const int ConnectMs = 30000, HelloMs = 10000;
        const long HelloId = -1;
        const string Broken = "Usługa pomocnika przerwała połączenie.";

        readonly object gate = new object();
        readonly Queue<Action> queue = new Queue<Action>();
        /// <summary>Commands without an answer yet: number → name.</summary>
        readonly Dictionary<long, string> waiting = new Dictionary<long, string>();
        readonly HashSet<string> scans = new HashSet<string>();
        NamedPipeClientStream pipe;
        ManualResetEvent hello;

        public ServiceLink()
        {
            Thread t = new Thread(Work);
            t.IsBackground = true;
            t.Start();
        }

        void Work()
        {
            while (true)
            {
                Action next;
                lock (queue)
                {
                    while (queue.Count == 0) Monitor.Wait(queue);
                    next = queue.Dequeue();
                }
                next();
            }
        }

        public void Post(long id, Dictionary<string, object> call)
        {
            lock (queue)
            {
                queue.Enqueue(delegate() { Pass(id, call); });
                Monitor.Pulse(queue);
            }
        }

        void Pass(long id, Dictionary<string, object> call)
        {
            try
            {
                string cmd = Json.Str(call, "cmd");
                if (cmd == null) throw new Refusal(Codes.Argument, "Brak polecenia dla usługi.");
                NamedPipeClientStream to = Open();
                call["id"] = id;
                lock (gate)
                {
                    if (pipe != to) throw new Refusal(Codes.Failed, Broken);
                    waiting[id] = cmd;
                }
                if (!Write(to, Json.Write(call))) Lost(to);
            }
            catch (Refusal e) { AgentProgram.Send(Lines.No(id, e.Code, e.Message)); }
            catch (Exception e) { AgentProgram.Send(Lines.No(id, Codes.Failed, "Usługa pomocnika jest niedostępna: " + e.Message)); }
        }

        /// <summary>The open connection or a new one. The first word is ours: a service that is just ending accepts and hangs up, so once more then.</summary>
        NamedPipeClientStream Open()
        {
            for (int attempt = 0; ; attempt++)
            {
                lock (gate) if (pipe != null) return pipe;
                NamedPipeClientStream p = PipeLink.Connect(ConnectMs);
                ManualResetEvent said = new ManualResetEvent(false);
                lock (gate) { pipe = p; hello = said; }
                Thread t = new Thread(delegate() { Read(p); });
                t.IsBackground = true;
                t.Start();
                bool wrote = Write(p, Json.Write(new JObj().Set("id", HelloId).Set("cmd", "hello")));
                if (wrote && said.WaitOne(HelloMs))
                {
                    lock (gate) if (pipe == p) return p;
                }
                Lost(p);
                if (attempt >= 2) throw new Refusal(Codes.Failed, "Usługa pomocnika nie odpowiada.");
                Thread.Sleep(300);
            }
        }

        static bool Write(NamedPipeClientStream to, string line)
        {
            byte[] b = Lines.Bytes(line);
            // The service would hang up on it, and every other command with it.
            if (b.Length > LineReader.MaxLine) throw new Refusal(Codes.Argument, "Polecenie jest za długie.");
            try { to.Write(b, 0, b.Length); return true; }
            catch (IOException) { return false; }
            catch (InvalidOperationException) { return false; }
        }

        void Read(NamedPipeClientStream from)
        {
            try
            {
                LineReader r = new LineReader(from);
                string line;
                while ((line = r.Read()) != null) OnLine(from, line);
            }
            catch (IOException) { }
            catch (InvalidOperationException) { }
            catch (DecoderFallbackException) { }
            Lost(from);
        }

        void OnLine(NamedPipeClientStream from, string line)
        {
            Dictionary<string, object> m;
            try { m = Json.ParseObject(line); }
            catch (FormatException) { return; }
            lock (gate)
            {
                if (pipe != from) return;
                if (Json.Has(m, "re"))
                {
                    long id = Json.Long(m, "re", 0);
                    if (id == HelloId) { hello.Set(); return; }
                    string cmd;
                    if (!waiting.TryGetValue(id, out cmd)) return;
                    waiting.Remove(id);
                    if (cmd == "scan.start" && Json.Str(m, "scanId") != null) scans.Add(Json.Str(m, "scanId"));
                }
                else
                {
                    string type = Json.Str(m, "type");
                    if (type == "scan.done" || type == "scan.failed" || type == "scan.cancelled") scans.Remove(Json.Str(m, "scanId") ?? "");
                }
            }
            AgentProgram.SendRaw(line);
        }

        /// <summary>The connection broke: every command and every scan that waited gets its end from here.</summary>
        void Lost(NamedPipeClientStream p)
        {
            List<JObj> ends = new List<JObj>();
            lock (gate)
            {
                if (pipe != p) return;
                pipe = null;
                hello.Set();
                foreach (long id in waiting.Keys) ends.Add(Lines.No(id, Codes.Failed, Broken));
                foreach (string s in scans) ends.Add(new JObj().Set("type", "scan.failed").Set("scanId", s).Set("code", Codes.Failed).Set("error", Broken));
                waiting.Clear();
                scans.Clear();
            }
            try { p.Dispose(); }
            catch (IOException) { }
            foreach (JObj e in ends) AgentProgram.Send(e);
        }
    }
}
