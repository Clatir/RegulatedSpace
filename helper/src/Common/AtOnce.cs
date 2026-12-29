// The same work on many things, several of them at a time: for what waits for the disk, file after file. Read one by one, the
// folders of the installed programs take most of a minute after a start of the computer.
using System;
using System.Collections.Generic;
using System.Runtime.ExceptionServices;
using System.Threading;

namespace RegulatedSpace
{
    public static class AtOnce
    {
        const int Most = 8;

        /// <summary>
        /// Returns once all of it is done. `work` gets the place of a thing on the list and may touch nothing the others touch. The
        /// first failure ends it and is thrown here. Threads of its own: those of the pool come one in half a second.
        /// </summary>
        public static void Each(int count, Action<int> work)
        {
            int next = -1;
            Exception failed = null;
            ThreadStart go = delegate()
            {
                try { for (int i; Volatile.Read(ref failed) == null && (i = Interlocked.Increment(ref next)) < count; ) work(i); }
                catch (Exception e) { Interlocked.CompareExchange(ref failed, e, null); }
            };
            List<Thread> threads = new List<Thread>();
            for (int i = 1; i < Math.Min(count, Most); i++)
            {
                Thread t = new Thread(go);
                t.IsBackground = true;
                // Short of memory Windows starts no more of them. Those there are do all of it, and none is left at work after this.
                try { t.Start(); }
                catch (OutOfMemoryException) { break; }
                catch (ThreadStartException) { break; }
                threads.Add(t);
            }
            go();
            foreach (Thread t in threads) t.Join();
            if (failed != null) ExceptionDispatchInfo.Capture(failed).Throw();
        }
    }
}
