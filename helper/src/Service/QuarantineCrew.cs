// The things of one command, several at a time. Most of the time of a thing goes by waiting for the disk to say that a
// description or a seal is there for good, and one disk can say so to many at once. Each thing keeps its own order of steps.
using System;
using System.Collections.Generic;

namespace RegulatedSpace
{
    public sealed class QuarantineCrew : IDisposable
    {
        /// <summary>With fewer than these it is not worth the threads.</summary>
        public const int Few = 8;
        /// <summary>
        /// For things that come or go back: those who wait for the disk at the same moment wait for it once (DiskFlush), so more of
        /// them make the wait of each cheaper. Who only counts waits for no such thing, and more of them would only take more memory.
        /// </summary>
        public const int Waiting = 32, Counting = 8;
        /// <summary>
        /// A path with more letters goes alone. Whoever asks may have made it up, and to keep every folder above one of a hundred
        /// thousand names would take all the memory there is.
        /// </summary>
        const int LongPath = 500;

        /// <summary>For the things that go one after another, and for looking at a thing before it is known which kind it is.</summary>
        public readonly QuarantineMover Mover;
        readonly Stack<QuarantineMover> idle = new Stack<QuarantineMover>();
        readonly List<Action<QuarantineMover>> waiting = new List<Action<QuarantineMover>>();
        /// <summary>The paths of `waiting`, and every folder above one of them.</summary>
        readonly HashSet<string> paths = new HashSet<string>(StringComparer.OrdinalIgnoreCase), above = new HashSet<string>(StringComparer.OrdinalIgnoreCase);

        readonly int threads;

        public QuarantineCrew(Config config, int threads)
        {
            Mover = new QuarantineMover(config);
            this.threads = threads;
        }

        public void Dispose()
        {
            foreach (QuarantineMover m in idle) m.Dispose();
            Mover.Dispose();
        }

        /// <summary>
        /// `apart`: nothing of another thing depends on this one, unless one lies in the other, which is seen here. Such a thing
        /// may wait for the next ones until `Finish`; before any other all that wait are done, and then it, so what depends on
        /// the order has it.
        /// </summary>
        public void Do(string path, bool apart, Action<QuarantineMover> work)
        {
            apart = apart && path.Length <= LongPath;
            if (!apart || Meets(path)) Finish();
            if (!apart)
            {
                work(Mover);
                return;
            }
            paths.Add(path);
            foreach (string folder in Above(path)) above.Add(folder);
            waiting.Add(work);
        }

        bool Meets(string path)
        {
            if (paths.Contains(path) || above.Contains(path)) return true;
            foreach (string folder in Above(path)) if (paths.Contains(folder)) return true;
            return false;
        }

        static IEnumerable<string> Above(string path)
        {
            for (int at = path.LastIndexOf('\\'); at > 0; at = path.LastIndexOf('\\', at - 1)) yield return path.Substring(0, at);
        }

        public void Finish()
        {
            Action<QuarantineMover>[] all = waiting.ToArray();
            waiting.Clear();
            paths.Clear();
            above.Clear();
            if (all.Length < Few)
            {
                foreach (Action<QuarantineMover> work in all) work(Mover);
                return;
            }
#if RS_TEST
            Log.Info("naraz: " + threads);
#endif
            AtOnce.Each(all.Length, threads, delegate(int i)
            {
                QuarantineMover m = null;
                lock (idle) if (idle.Count > 0) m = idle.Pop();
                if (m == null) m = Mover.Another();
                try { all[i](m); }
                finally { lock (idle) idle.Push(m); }
            });
        }
    }
}
