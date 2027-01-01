// One thread at a time, for what takes as long as a disk does. Before a thread has to wait for a `lock`, .NET Framework keeps a
// processor busy for it, in case the wait is a short one; with dozens of threads behind one that waits for the disk, that was
// most of what the service did. Here whoever has to wait sleeps at once. `using (x.Take())`, and not by a thread that has it.
using System;
using System.Threading;

namespace RegulatedSpace
{
    public sealed class SleepingLock : IDisposable
    {
        readonly AutoResetEvent free = new AutoResetEvent(false);
        /// <summary>The one who has it and all who wait.</summary>
        int here;

        public IDisposable Take()
        {
            if (Interlocked.Increment(ref here) > 1) free.WaitOne();
            return this;
        }

        /// <summary>Gives it to the next one.</summary>
        public void Dispose()
        {
            if (Interlocked.Decrement(ref here) > 0) free.Set();
        }

#if RS_TEST
        /// <summary>
        /// Many threads behind one that waits: the processor time they all took, in hundredths of the time that went by; -1 = two
        /// were inside at once.
        /// </summary>
        public static int SelfTest()
        {
            const int threads = 32, times = 320;
            SleepingLock turn = new SleepingLock();
            int inside = 0, most = 0, done = 0;
            System.Diagnostics.Process me = System.Diagnostics.Process.GetCurrentProcess();
            TimeSpan before = me.TotalProcessorTime;
            System.Diagnostics.Stopwatch time = System.Diagnostics.Stopwatch.StartNew();
            AtOnce.Each(times, threads, delegate(int i)
            {
                using (turn.Take())
                {
                    most = Math.Max(most, ++inside);
                    Thread.Sleep(2);
                    done++;
                    inside--;
                }
            });
            me.Refresh();
            double busy = (me.TotalProcessorTime - before).TotalMilliseconds;
            return most != 1 || done != times ? -1 : (int)(100 * busy / time.Elapsed.TotalMilliseconds);
        }
#endif
    }
}
