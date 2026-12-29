// A service at the other end of the agent's connection, that ends in the middle: helper/src/Agent/ServiceLink.cs.
using System;
using System.Collections.Generic;
using System.IO;
using System.Text;
using System.Threading;

namespace RegulatedSpace.SlowCli
{
    /// <summary>What the service answers can be read here, and what it is told goes in with Write.</summary>
    sealed class FakeService : Stream
    {
        readonly Queue<byte[]> said = new Queue<byte[]>();
        readonly List<object> heard;
        readonly string ends;
        bool over;

        /// <summary>`ends`: null = it lives; „przed” = it has gone before the command, „po” = after it has heard the command, „odwołane” = as „przed”, but .NET calls it a cancelled work.</summary>
        FakeService(string ends, List<object> heard)
        {
            this.ends = ends;
            this.heard = heard;
        }

        public static void Ask(Dictionary<string, object> q, JObj r)
        {
            List<object> heard = new List<object>(), lines = new List<object>();
            Queue<object> ends = new Queue<object>((List<object>)q["ends"]);
            int links = 0, slow = (int)Json.Long(q, "slow", 0);
            ManualResetEvent answered = new ManualResetEvent(false);
            ServiceLink link = new ServiceLink(delegate() { links++; Thread.Sleep(slow); return new FakeService(ends.Count > 0 ? (string)ends.Dequeue() : null, heard); }, delegate(string line)
            {
                lock (lines) lines.Add(line);
                answered.Set();
            }, (int)Json.Long(q, "patience", 60000));
            link.Post(7, new Dictionary<string, object> { { "cmd", "changes.list" } });
            answered.WaitOne(20000);
            // A second answer to the same command would come now.
            Thread.Sleep(300);
            lock (lines) r.Set("lines", new List<object>(lines)).Set("links", links).Set("heard", heard);
        }

        public override int Read(byte[] buffer, int offset, int count)
        {
            lock (said)
            {
                while (said.Count == 0)
                {
                    if (over && ends == "odwołane") throw new OperationCanceledException();
                    if (over) return 0;
                    Monitor.Wait(said);
                }
                byte[] b = said.Dequeue();
                Buffer.BlockCopy(b, 0, buffer, offset, b.Length);
                return b.Length;
            }
        }

        public override void Write(byte[] buffer, int offset, int count)
        {
            Dictionary<string, object> m = Json.ParseObject(Encoding.UTF8.GetString(buffer, offset, count).TrimEnd('\n'));
            bool command = Json.Str(m, "cmd") != "hello";
            if (command && (ends == null || ends == "po")) heard.Add(Json.Str(m, "cmd"));
            lock (said)
            {
                if (command && ends != null) over = true;
                else said.Enqueue(Encoding.UTF8.GetBytes("{\"re\":" + Json.Long(m, "id", 0) + ",\"ok\":true}\n"));
                Monitor.PulseAll(said);
            }
            if (!command || ends == null) return;
            // The one who reads finds the end first.
            Thread.Sleep(200);
            if (ends == "przed") throw new IOException("Pipe is broken.");
            if (ends == "odwołane") throw new OperationCanceledException();
        }

        public override void Flush() { }
        public override long Seek(long offset, SeekOrigin origin) { throw new NotSupportedException(); }
        public override void SetLength(long value) { throw new NotSupportedException(); }
        public override bool CanRead { get { return true; } }
        public override bool CanSeek { get { return false; } }
        public override bool CanWrite { get { return true; } }
        public override long Length { get { throw new NotSupportedException(); } }
        public override long Position { get { throw new NotSupportedException(); } set { throw new NotSupportedException(); } }
    }
}
