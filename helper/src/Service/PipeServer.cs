// The pipe the agent talks to. Every client has its own thread, and nothing one of them does (silence, half a line, not
// reading its answers) holds another: writes have a time limit, and when the places run out, the client silent for the
// longest time gives its place up. Never one that waits for an answer.
using System;
using System.Collections.Generic;
using System.ComponentModel;
using System.Diagnostics;
using System.IO;
using System.IO.Pipes;
using System.Runtime.InteropServices;
using System.Text;
using System.Threading;
using Microsoft.Win32.SafeHandles;

namespace RegulatedSpace
{
    public sealed class Client
    {
        const int WriteLimitMs = 5000;
        static int last;

        public readonly int Number = Interlocked.Increment(ref last);
        readonly NamedPipeServerStream pipe;
        readonly object gate = new object();
        readonly object turn = new object();
        volatile bool closed;
        /// <summary>Lines of this client that have no answer yet.</summary>
        int waiting;
        long lastAt = Stopwatch.GetTimestamp();

        public Client(NamedPipeServerStream pipe)
        {
            this.pipe = pipe;
        }

        public bool Closed { get { return closed; } }
        /// <summary>When it last said something or was told something.</summary>
        public long LastAt { get { return Interlocked.Read(ref lastAt); } }
        void Active() { Interlocked.Exchange(ref lastAt, Stopwatch.GetTimestamp()); }

        /// <summary>A line has come; false = the connection was given up a moment before it, so nothing of it may be done.</summary>
        public bool Ask()
        {
            lock (turn)
            {
                if (closed) return false;
                waiting++;
                Active();
                return true;
            }
        }

        /// <summary>
        /// Gives the connection up unless somebody waits on its other end: for an answer or, as `busy` knows, for a scan. False =
        /// it stays. The caller closes it.
        /// </summary>
        public bool GiveUp(Func<Client, bool> busy, long silentMs)
        {
            lock (turn)
            {
                if (closed || waiting > 0 || busy(this) || (Stopwatch.GetTimestamp() - LastAt) / (Stopwatch.Frequency / 1000) < silentMs) return false;
                closed = true;
                return true;
            }
        }

        /// <summary>The session of Windows it works in; null = Windows does not say.</summary>
        public uint? Session
        {
            get
            {
                uint session;
                try { return Native.GetNamedPipeClientSessionId(pipe.SafePipeHandle, out session) ? session : (uint?)null; }
                catch (InvalidOperationException) { return null; }
            }
        }

        public LineReader Reader() { return new LineReader(pipe); }

        /// <summary>Runs `work` with the rights of this client, on the thread that has read its line.</summary>
        public void As(Action<ClientAccount> work) { AsClient.Run(pipe.SafePipeHandle, work); }

        public void Send(JObj message)
        {
            Write(message);
            // Every line has exactly one answer (Commands.OnLine), and only an answer has `re`.
            if (message.Contains("re")) lock (turn) waiting--;
        }

        void Write(JObj message)
        {
            byte[] b = Lines.Bytes(Json.Write(message));
            lock (gate)
            {
                if (closed) return;
                try
                {
                    IAsyncResult r = pipe.BeginWrite(b, 0, b.Length, null, null);
                    if (r.AsyncWaitHandle.WaitOne(WriteLimitMs)) { pipe.EndWrite(r); Active(); return; }
                    Log.Warn("klient " + Number + " nie czyta odpowiedzi – rozłączony");
                }
                catch (IOException) { }
                catch (InvalidOperationException) { }
                // The other end went away in the middle of the write.
                catch (OperationCanceledException) { }
            }
            Close();
        }

        public void Close()
        {
            closed = true;
            try { pipe.Dispose(); }
            catch (IOException) { }
        }
    }

    public sealed class PipeServer : IDisposable
    {
        public const int MaxClients = 8;
        const uint PIPE_ACCESS_DUPLEX = 3, FILE_FLAG_FIRST_PIPE_INSTANCE = 0x00080000, PIPE_REJECT_REMOTE_CLIENTS = 8;
        const uint PIPE_UNLIMITED_INSTANCES = 255;

        readonly byte[] security;
        readonly Action<Client, string> onLine;
        readonly Action<Client> onGone;
        readonly Func<Client, bool> busy;
        readonly ManualResetEvent stopping = new ManualResetEvent(false);
        readonly List<Client> clients = new List<Client>();
        NamedPipeServerStream next;
        Thread listener;

        /// <summary>`busy`: this client waits for a scan of its own, which goes on after the answer to its command.</summary>
        public PipeServer(string owner, Action<Client, string> onLine, Action<Client> onGone, Func<Client, bool> busy)
        {
            // Administrators and Windows: everything. The account that installed it: talk only, without new instances of the
            // pipe. Nobody from the network, nothing below medium integrity (a browser's sandbox).
            security = Folders.Descriptor("O:SYG:SYD:P(D;;FA;;;NU)(A;;FA;;;SY)(A;;FA;;;BA)(A;;0x" + PipeLink.ClientRights.ToString("x", System.Globalization.CultureInfo.InvariantCulture) + ";;;" + owner + ")S:(ML;;NWNR;;;ME)");
            this.onLine = onLine;
            this.onGone = onGone;
            this.busy = busy;
        }

        public int Count { get { lock (clients) return clients.Count; } }

        /// <summary>A connection that is only kept open would keep the service running for good. Whoever is behind it connects again with the next command.</summary>
        public void DropSilent(long ms)
        {
            List<Client> gone;
            lock (clients) gone = clients.FindAll(delegate(Client c) { return c.GiveUp(busy, ms); });
            foreach (Client c in gone)
            {
                Log.Info("klient " + c.Number + " milczy od " + ms / 1000 + " s – rozłączony");
                c.Close();
            }
        }

        /// <summary>false = a pipe of this name already exists, so somebody pretends to be the service.</summary>
        public bool Open()
        {
            next = Instance(true);
            if (next == null) return false;
            listener = new Thread(Listen);
            listener.IsBackground = true;
            listener.Start();
            return true;
        }

        NamedPipeServerStream Instance(bool first)
        {
            GCHandle pin = GCHandle.Alloc(security, GCHandleType.Pinned);
            try
            {
                SECURITY_ATTRIBUTES sa = new SECURITY_ATTRIBUTES();
                sa.Length = Marshal.SizeOf(typeof(SECURITY_ATTRIBUTES));
                sa.SecurityDescriptor = pin.AddrOfPinnedObject();
                SafePipeHandle h = Native.CreateNamedPipe("\\\\.\\pipe\\" + Names.Pipe, PIPE_ACCESS_DUPLEX | Native.FILE_FLAG_OVERLAPPED | (first ? FILE_FLAG_FIRST_PIPE_INSTANCE : 0),
                    PIPE_REJECT_REMOTE_CLIENTS, PIPE_UNLIMITED_INSTANCES, 64 * 1024, 64 * 1024, 0, ref sa);
                if (!h.IsInvalid) return new NamedPipeServerStream(PipeDirection.InOut, true, false, h);
                int e = Marshal.GetLastWin32Error();
                h.Dispose();
                if (first)
                {
                    Log.Error("potok: " + new Win32Exception(e).Message);
                    return null;
                }
                throw new Win32Exception(e);
            }
            finally { pin.Free(); }
        }

        void Listen()
        {
            while (true)
            {
                NamedPipeServerStream pipe = next;
                bool connected = false;
                try
                {
                    IAsyncResult r = pipe.BeginWaitForConnection(null, null);
                    if (WaitHandle.WaitAny(new WaitHandle[] { stopping, r.AsyncWaitHandle }) == 0) { pipe.Dispose(); return; }
                    pipe.EndWaitForConnection(r);
                    connected = true;
                }
                catch (IOException) { }
                // The next instance exists before this one can end, so the name never belongs to nobody.
                try { next = Instance(false); }
                catch (Win32Exception e)
                {
                    Log.Error("potok: " + e.Message);
                    pipe.Dispose();
                    return;
                }
                if (!connected) { pipe.Dispose(); continue; }
                Accept(new Client(pipe));
            }
        }

        void Accept(Client c)
        {
            Client out_ = null;
            lock (clients)
            {
                if (clients.Count >= MaxClients)
                {
                    List<Client> order = new List<Client>(clients);
                    order.Sort(delegate(Client a, Client b) { return a.LastAt.CompareTo(b.LastAt); });
                    out_ = order.Find(delegate(Client x) { return x.GiveUp(busy, 0); }) ?? c;
                    clients.Remove(out_);
                }
                if (out_ != c) clients.Add(c);
            }
            if (out_ != null)
            {
                Log.Warn("za dużo połączeń – rozłączony klient " + out_.Number);
                out_.Close();
                if (out_ == c) return;
            }
            Thread t = new Thread(delegate() { Serve(c); }, 256 * 1024);
            t.IsBackground = true;
            t.Start();
        }

        void Serve(Client c)
        {
            try
            {
                LineReader reader = c.Reader();
                while (!c.Closed)
                {
                    string line;
                    try { line = reader.Read(); }
                    catch (DecoderFallbackException) { line = "\0"; }
                    if (line == null || !c.Ask()) break;
                    onLine(c, line);
                }
            }
            catch (LineTooLong) { Log.Warn("klient " + c.Number + ": linia dłuższa niż 1 MB – rozłączony"); }
            catch (IOException) { }
            catch (InvalidOperationException) { }
            catch (Exception e) { Log.Error("klient " + c.Number + ": " + e); }
            c.Close();
            lock (clients) clients.Remove(c);
            onGone(c);
        }

        public void Dispose()
        {
            stopping.Set();
            if (listener != null) listener.Join(5000);
            Client[] all;
            lock (clients) all = clients.ToArray();
            foreach (Client c in all) c.Close();
        }
    }
}
