// Questions to a server that may never answer. They are asked on a thread of their own; whoever waits for it gives up when
// one question stays without an answer for too long, however long all of them together take. Windows cannot be told to stop
// waiting, so that thread goes on alone and changes nothing any more: every step asks here first.
using System;
using System.Diagnostics;
using System.Threading;

namespace RegulatedSpace.Files
{
    public sealed class NetAsk
    {
        /// <summary>Nobody waits for the answer any more.</summary>
        sealed class Left : Exception { }

        /// <summary>A server that is asleep needs some ten seconds to turn its disks.</summary>
        public const int PatienceMs = 30000;

        [ThreadStatic]
        static NetAsk mine;

        readonly object gate = new object();
        readonly Stopwatch time = Stopwatch.StartNew();
        long last;
        bool over;

        /// <summary>
        /// True = the work ended (what it threw is thrown here), false = the server is silent. Then nothing of the work touches
        /// what is shared with it any more, as long as it does so only inside `Say`.
        /// </summary>
        public static bool Run(int silenceMs, Action work)
        {
            NetAsk ask = new NetAsk();
            Exception failed = null;
            Thread t = new Thread(delegate()
            {
                mine = ask;
                try { work(); }
                catch (Left) { }
                catch (Exception e) { failed = e; }
            });
            t.IsBackground = true;
            t.Start();
            while (!t.Join(20))
                lock (ask.gate)
                {
                    if (ask.time.ElapsedMilliseconds - ask.last <= silenceMs) continue;
                    ask.over = true;
                    return false;
                }
            if (failed is Refusal) throw failed;
            if (failed != null) throw new InvalidOperationException(failed.Message, failed);
            return true;
        }

        /// <summary>Before a question and after its answer.</summary>
        public static void Beat() { Say(null); }

        /// <summary>Tells those who wait: `what` happens at once with their giving up or not at all.</summary>
        public static void Say(Action what)
        {
            NetAsk ask = mine;
            if (ask == null)
            {
                if (what != null) what();
                return;
            }
            lock (ask.gate)
            {
                if (ask.over) throw new Left();
                ask.last = ask.time.ElapsedMilliseconds;
                if (what != null) what();
            }
        }

        /// <summary>The same questions on many threads at once: a server answers slowly, but many at a time.</summary>
        public static void Beside(int threads, int count, Action<int> work)
        {
            NetAsk ask = mine;
            int next = -1;
            Exception failed = null;
            Thread[] all = new Thread[Math.Min(threads, count)];
            for (int i = 0; i < all.Length; i++)
            {
                all[i] = new Thread(delegate()
                {
                    mine = ask;
                    try { for (int n; failed == null && (n = Interlocked.Increment(ref next)) < count; ) work(n); }
                    catch (Exception e) { failed = e; }
                });
                all[i].IsBackground = true;
                all[i].Start();
            }
            foreach (Thread t in all) t.Join();
            if (failed is Refusal || failed is Left) throw failed;
            if (failed != null) throw new InvalidOperationException(failed.Message, failed);
        }
    }
}
