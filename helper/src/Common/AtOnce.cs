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
        /// <summary>With fewer things than these it is not worth the threads.</summary>
        public const int Few = 8;

        /// <summary>As `Each`, but a few things go one after another.</summary>
        public static void Some(int count, Action<int> work)
        {
            if (count >= Few) Each(count, work);
            else for (int i = 0; i < count; i++) work(i);
        }

        /// <summary>
        /// Returns once all of it is done. `work` gets the place of a thing on the list and may touch nothing the others touch. The
        /// first failure ends it and is thrown here. Threads of its own: those of the pool come one in half a second.
        /// </summary>
        public static void Each(int count, Action<int> work) { Each(count, Most, work); }

        /// <summary>`most` threads: more than usual are worth it only for work that mainly waits for the disk, all of it for the same thing.</summary>
        public static void Each(int count, int most, Action<int> work)
        {
            int next = -1;
            Exception failed = null;
            ThreadStart go = delegate()
            {
                try { for (int i; Volatile.Read(ref failed) == null && (i = Interlocked.Increment(ref next)) < count; ) work(i); }
                catch (Exception e) { Interlocked.CompareExchange(ref failed, e, null); }
            };
            // With room for all of them: a thread that runs is on the list whatever happens next.
            List<Thread> threads = new List<Thread>(most);
            try
            {
                for (int i = 1; i < Math.Min(count, most); i++)
                    try
                    {
                        Thread t = new Thread(go);
                        t.IsBackground = true;
                        t.Start();
                        threads.Add(t);
                    }
                    // Short of memory Windows makes no more of them. Those there are do all of it.
                    catch (OutOfMemoryException) { break; }
                    catch (ThreadStartException) { break; }
                go();
            }
            // Nobody is left at work after this, on things the caller gives back.
            finally { foreach (Thread t in threads) t.Join(); }
            if (failed != null) ExceptionDispatchInfo.Capture(failed).Throw();
        }
    }
}
