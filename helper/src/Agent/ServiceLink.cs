// The agent's connection to the service. It starts the service when the window first needs it, proves who answers
// (PipeLink), and passes lines both ways unchanged. While it is open the service keeps running; it closes with the window.
using System;
using System.Collections.Generic;
using System.Diagnostics;
using System.IO;
using System.Text;
using System.Threading;

namespace RegulatedSpace
{
    public sealed class ServiceLink
    {
        const int HelloMs = 10000;
        /// <summary>Less than the window waits (SERVICE_MS in src/main/helper/index.ts): once it has said „no answer”, nothing may be done any more.</summary>
        const int PatienceMs = 115000;
        const long HelloId = -1;
        const string Broken = "Usługa pomocnika przerwała połączenie.";

        /// <summary>A new connection, whose other end has proved that it is the service.</summary>
        readonly Func<Stream> connect;
        /// <summary>A line for the window.</summary>
        readonly Action<string> send;
        readonly int patience;
        readonly object gate = new object();
        readonly Queue<Action> queue = new Queue<Action>();
        /// <summary>Commands without an answer yet: number → name.</summary>
        readonly Dictionary<long, string> waiting = new Dictionary<long, string>();
        readonly HashSet<string> scans = new HashSet<string>();
        Stream pipe;
        ManualResetEvent hello;
        /// <summary>The command that is being written right now, and whether the connection broke meanwhile: only `Pass` knows if it went.</summary>
        long? sending;
        bool cut;

        public ServiceLink(Func<Stream> connect, Action<string> send) : this(connect, send, PatienceMs) { }

        public ServiceLink(Func<Stream> connect, Action<string> send, int patience)
        {
            this.patience = patience;
            this.connect = connect;
            this.send = send;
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
            Stopwatch since = Stopwatch.StartNew();
            lock (queue)
            {
                queue.Enqueue(delegate() { Pass(id, call, since); });
                Monitor.Pulse(queue);
            }
        }

        void Pass(long id, Dictionary<string, object> call, Stopwatch since)
        {
            // Until the first letter of it is written, nobody can have done anything; after that nothing is said for certain.
            bool begun = false;
            try
            {
                string cmd = Json.Str(call, "cmd");
                if (cmd == null) throw new Refusal(Codes.Argument, "Brak polecenia dla usługi.");
                call["id"] = id;
                byte[] line = Bytes(call);
                // A connection the service has just ended may still look open here. What did not go whole the service has not seen,
                // so it is asked anew; what went and has no answer may have been done, and is not repeated.
                for (int attempt = 0; attempt < 3; attempt++)
                {
                    Stream to = Open();
                    if (since.ElapsedMilliseconds > patience) throw new Refusal(Codes.Failed, "Usługa pomocnika nie była gotowa na czas. Nic się nie zmieniło, spróbuj jeszcze raz.");
                    lock (gate)
                    {
                        if (pipe != to) continue;
                        waiting[id] = cmd;
                        sending = id;
                        cut = false;
                    }
                    begun = true;
                    bool wrote = Write(to, line), unanswered;
                    lock (gate)
                    {
                        sending = null;
                        unanswered = cut;
                        if (!wrote || cut) waiting.Remove(id);
                    }
                    if (wrote && !unanswered) return;
                    Lost(to);
                    if (wrote) break;
                }
                throw new Refusal(Codes.Failed, Broken);
            }
            catch (Refusal e) { Refuse(id, e.Code, e.Message, begun); }
            catch (Exception e) { Refuse(id, Codes.Failed, "Usługa pomocnika jest niedostępna: " + e.Message, begun); }
        }

        void Refuse(long id, string code, string error, bool begun)
        {
            JObj no = Lines.No(id, code, error);
            // A command that is wrong itself says nothing about the service.
            if (!begun && code != Codes.Argument) no.Set("sent", false);
            send(Json.Write(no));
        }

        /// <summary>The open connection or a new one. The first word is ours: a service that is just ending accepts and hangs up, so once more then.</summary>
        Stream Open()
        {
            for (int attempt = 0; ; attempt++)
            {
                lock (gate) if (pipe != null) return pipe;
                Stream p = connect();
                ManualResetEvent said = new ManualResetEvent(false);
                lock (gate) { pipe = p; hello = said; }
                Thread t = new Thread(delegate() { Read(p); });
                t.IsBackground = true;
                t.Start();
                bool wrote = Write(p, Lines.Bytes(Json.Write(new JObj().Set("id", HelloId).Set("cmd", "hello"))));
                if (wrote && said.WaitOne(HelloMs))
                {
                    lock (gate) if (pipe == p) return p;
                }
                Lost(p);
                if (attempt >= 2) throw new Refusal(Codes.Failed, "Usługa pomocnika nie odpowiada.");
                Thread.Sleep(300);
            }
        }

        static byte[] Bytes(Dictionary<string, object> call)
        {
            byte[] b = Lines.Bytes(Json.Write(call));
            // The service would hang up on it, and every other command with it.
            if (b.Length > LineReader.MaxLine) throw new Refusal(Codes.Argument, "Polecenie jest za długie.");
            return b;
        }

        static bool Write(Stream to, byte[] line)
        {
            try { to.Write(line, 0, line.Length); return true; }
            catch (IOException) { return false; }
            catch (InvalidOperationException) { return false; }
            // How .NET names the end of a connection that was closed here while it was in use.
            catch (OperationCanceledException) { return false; }
        }

        void Read(Stream from)
        {
            try
            {
                LineReader r = new LineReader(from);
                string line;
                while ((line = r.Read()) != null) OnLine(from, line);
            }
            catch (IOException) { }
            catch (InvalidOperationException) { }
            catch (OperationCanceledException) { }
            catch (DecoderFallbackException) { }
            Lost(from);
        }

        void OnLine(Stream from, string line)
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
            send(line);
        }

        /// <summary>The connection broke: every command and every scan that waited gets its end from here.</summary>
        void Lost(Stream p)
        {
            List<JObj> ends = new List<JObj>();
            lock (gate)
            {
                if (pipe != p) return;
                pipe = null;
                hello.Set();
                foreach (long id in waiting.Keys)
                {
                    if (id == sending) cut = true;
                    else ends.Add(Lines.No(id, Codes.Failed, Broken));
                }
                foreach (string s in scans) ends.Add(new JObj().Set("type", "scan.failed").Set("scanId", s).Set("code", Codes.Failed).Set("error", Broken));
                waiting.Clear();
                scans.Clear();
            }
            try { p.Dispose(); }
            catch (IOException) { }
            foreach (JObj e in ends) send(Json.Write(e));
        }
    }
}
