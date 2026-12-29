// Windows around FrameReader (the agent) and FrameCommands (the service): a pipe between them, a „PresentMon” that writes a
// hundred frames a second of the program 77, and that program always in front.
using System;
using System.Diagnostics;
using System.IO;
using System.IO.Pipes;
using System.Text;
using System.Threading;

namespace RegulatedSpace
{
    public static class Log
    {
        public static void Info(string text) { Console.Error.WriteLine(text); }
        public static void Warn(string text) { Info(text); }
        public static void Error(string text) { Info(text); }
    }
    public static class Places { public const string PresentMon = "PresentMon.exe"; }
    public static class Native { public static bool ProcessIdToSessionId(uint pid, out uint session) { session = 1; return true; } }
    public static class PresentMonFile
    {
        /// <summary>Any file that is there on Linux and on Windows alike: this program's own.</summary>
        public static FileStream Hold(string path) { return new FileStream(typeof(PresentMonFile).Assembly.Location, FileMode.Open, FileAccess.Read, FileShare.Read); }
    }
    public static class AfterCrash { public static void Start(bool again) { } }
    public static class FrontWindow { public static long Process() { return 77; } }
    public sealed class FramesAccount : IDisposable
    {
        public readonly IntPtr Token = IntPtr.Zero;
        public static FramesAccount Take() { return new FramesAccount(); }
        public void Dispose() { }
    }
    public static class TraceSession
    {
        public static bool Close(string name)
        {
            MeasuringProgram p = Programs.Now;
            if (p != null) p.Kill();
            return false;
        }
        public static long? Lost(string name) { return 0; }
    }

    public static class Programs
    {
        public static MeasuringProgram Now;
        public static int Started;
        public static MeasuringProgram Frames(IntPtr token, string session, bool screen)
        {
            Started++;
            return Now = new MeasuringProgram();
        }
    }
    public sealed class MeasuringProgram : IDisposable
    {
        public readonly uint Pid = 5;
        public readonly Stream Output;
        public readonly string Code = "0";
        readonly ManualResetEvent ended = new ManualResetEvent(false);
        volatile bool stop;

        public MeasuringProgram()
        {
            AnonymousPipeServerStream w = new AnonymousPipeServerStream(PipeDirection.Out);
            Output = new AnonymousPipeClientStream(PipeDirection.In, w.ClientSafePipeHandle);
            Thread t = new Thread(delegate()
            {
                try
                {
                    byte[] b = Encoding.UTF8.GetBytes("Application,ProcessID,SwapChainAddress,TimeInQPC,MsBetweenPresents,DisplayedTime\n");
                    for (; !stop; Thread.Sleep(10))
                    {
                        w.Write(b, 0, b.Length);
                        b = Encoding.UTF8.GetBytes("gra,77,0x1," + Stopwatch.GetTimestamp() + ",10,10\n");
                    }
                }
                catch (IOException) { }
                w.Dispose();
                ended.Set();
            });
            t.IsBackground = true;
            t.Start();
        }
        public bool Wait(int ms) { return ended.WaitOne(ms); }
        public void Kill() { stop = true; }
        public void Dispose() { stop = true; }
    }

    public sealed class Client
    {
        public readonly uint? Session = 1;
        public volatile bool Closed;
    }
    /// <summary>The service at the other end, as PipeServer and Commands have it.</summary>
    public static class PipeLink
    {
        public static FrameCommands Service;
        static int number;

        public static Stream Connect(int timeoutMs)
        {
            string name = "rs-klatki-" + Process.GetCurrentProcess().Id + "-" + Interlocked.Increment(ref number);
            NamedPipeServerStream s = new NamedPipeServerStream(name, PipeDirection.InOut, 1, PipeTransmissionMode.Byte, PipeOptions.Asynchronous);
            NamedPipeClientStream c = new NamedPipeClientStream(".", name, PipeDirection.InOut, PipeOptions.Asynchronous);
            Thread t = new Thread(delegate()
            {
                Client me = new Client();
                try
                {
                    s.WaitForConnection();
                    LineReader lines = new LineReader(s);
                    string line;
                    while ((line = lines.Read()) != null)
                    {
                        System.Collections.Generic.Dictionary<string, object> q = Json.ParseObject(line);
                        long id = Json.Long(q, "id", 0);
                        string cmd = Json.Str(q, "cmd");
                        JObj r = Lines.Ok(id);
                        try
                        {
                            if (cmd == "frames.start") Service.Start(me, q, r);
                            else if (cmd == "frames.take") Service.Take(me, q, r);
                            else Service.Stop(me, q, r);
                        }
                        catch (Refusal e) { r = Lines.No(id, e.Code, e.Message); }
                        byte[] b = Lines.Bytes(Json.Write(r));
                        s.Write(b, 0, b.Length);
                    }
                }
                catch (IOException) { }
                me.Closed = true;
                Service.ClientGone(me);
                s.Dispose();
            });
            t.IsBackground = true;
            t.Start();
            c.Connect(5000);
            return new Slow(c);
        }
    }

    /// <summary>The agent stands still for a while: the answer waits for it.</summary>
    public sealed class Slow : Stream
    {
        public static int StallMs;
        readonly Stream s;
        public Slow(Stream s) { this.s = s; }
        public override int Read(byte[] b, int at, int count)
        {
            int n = s.Read(b, at, count);
            Thread.Sleep(Interlocked.Exchange(ref StallMs, 0));
            return n;
        }
        public override void Write(byte[] b, int at, int count) { s.Write(b, at, count); }
        public override void Flush() { }
        public override long Seek(long to, SeekOrigin from) { throw new NotSupportedException(); }
        public override void SetLength(long to) { throw new NotSupportedException(); }
        public override bool CanRead { get { return true; } }
        public override bool CanWrite { get { return true; } }
        public override bool CanSeek { get { return false; } }
        public override long Length { get { throw new NotSupportedException(); } }
        public override long Position { get { throw new NotSupportedException(); } set { throw new NotSupportedException(); } }
        protected override void Dispose(bool all) { s.Dispose(); }
    }
}
