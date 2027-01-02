// Who does the work of Mover.cs: several threads go through the tree at once, as many as the two disks are really faster with
// (MovePace.cs), and a long file is read ahead by threads of its own. Most of the time of a small file goes by waiting for a
// disk, a server or an antivirus, and each of them can do more than one thing at a time.
//
// What the order is for stays: a folder is opened before what lies in it and finished after all of it, and the names of one file
// go one after another. With one thread the order is that of the names.
using System;
using System.Collections.Generic;
using System.Diagnostics;
using System.Runtime.ExceptionServices;
using System.Threading;

namespace RegulatedSpace.Files
{
    public sealed partial class Mover
    {
        /// <summary>A file this long is read ahead; a shorter one is quicker without another thread.</summary>
        const int Alongside = 1 << 20;
        /// <summary>How many blocks of one file are on their way, and how many of all.</summary>
        const int AheadBlocks = 3, MostBlocks = 16;
        /// <summary>For MovePace: what the opening and closing of a file weighs against its bytes.</summary>
        const int WorkOfOne = 64 << 10;

        /// <summary>What one thread has at hand.</summary>
        sealed class Hand
        {
            public string About = "", Stream = "";
            public long Length;
            public Block A, B;
        }

        /// <summary>Of threads that have ended: their memory is for the next ones.</summary>
        readonly Stack<Hand> spare = new Stack<Hand>();
        readonly ThreadLocal<Hand> hands = new ThreadLocal<Hand>(delegate { return new Hand(); });

        /// <summary>What the last thing asked of a disk was about, and the named stream of it that is being written.</summary>
        string about { get { return hands.Value.About; } set { hands.Value.About = value; } }
        string stream { get { return hands.Value.Stream; } set { hands.Value.Stream = value; } }
        /// <summary>The length of what is being written; 0 = nothing is.</summary>
        long length { get { return hands.Value.Length; } set { hands.Value.Length = value; } }

        /// <summary>Done first by every thread that will ask the disks.</summary>
        public Action Starting = delegate { };
        /// <summary>A new one for each way through the tree: reading, writing and comparing are not the same for a disk.</summary>
        public Func<MovePace> Pace = delegate { return new MovePace(1, 1); };

        /// <summary>
        /// So many bytes of files at once, and a longer file alone. Several large ones share one line to a server and each of them
        /// waits for all of it, and an arm only goes to and fro between them; what is gained by several at once is the waiting of small ones.
        /// Within it no more than was done in a second a moment ago: what is on its way to a server when the user calls the move off must
        /// get there before the server is taken for a silent one, or a part of the copy stays.
        /// </summary>
        public long AtOnce = long.MaxValue;
        /// <summary>For the first second, and in any.</summary>
        const long AtFirst = 4L << 20, Least = 1L << 20;

        /// <summary>How much at once: `server`, one of the two sides is one; `arm`, one is a disk with an arm, or Windows does not know.</summary>
        public void Between(bool server, bool arm)
        {
            const int most = 16, toServer = 8, toDisk = 4;
            // An arm has to show first that more than one file is worth it.
            int beginning = arm ? 1 : server ? toServer : toDisk;
            Pace = delegate { return new MovePace(beginning, most); };
            AtOnce = arm ? 4L << 20 : server ? 32L << 20 : long.MaxValue;
        }

        /// <summary>A folder that is open, and how much of what lies in it is not finished.</summary>
        sealed class Step
        {
            public Entry Of;
            public Step Up;
            public IMoveItem From, To;
            /// <summary>The first thing in it nobody has taken yet; those not finished, and one for whoever has just opened it.</summary>
            public int Next, Left;
        }

        /// <summary>Another thread has failed, so this one need not go on.</summary>
        sealed class Stopped : Exception { }

        /// <summary>Somebody waits for these threads to end.</summary>
        volatile bool halted;

        /// <summary>
        /// One way down and up: `visit` for every entry, `leave` for a folder after all that is in it. `only` = these alone, with
        /// every folder on the way to them; null = all. `ordered`: of more problems the first in the order of the names is the
        /// answer, and what comes before it is looked at to the end; otherwise everybody stops at the first one.
        /// </summary>
        void Walk(Entry from, Func<Entry, Step, Step> visit, Action<Step> leave, HashSet<Entry> only, bool ordered)
        {
            new Round(this, visit, leave, only, ordered).Do(from);
        }

        sealed class Round
        {
            readonly Mover m;
            readonly Func<Entry, Step, Step> visit;
            readonly Action<Step> leave;
            readonly HashSet<Entry> only;
            readonly bool ordered;
            readonly int number;

            readonly object gate = new object();
            readonly MovePace pace;
            readonly Stopwatch clock = Stopwatch.StartNew();
            readonly List<Thread> threads = new List<Thread>();
            /// <summary>
            /// Folders with something in them nobody has taken, the one that comes first in the order of the names at the end: it is
            /// emptied first, so few are open at a time.
            /// </summary>
            readonly List<Step> open = new List<Step>();
            readonly HashSet<Step> alive = new HashSet<Step>();
            /// <summary>The next ones to take, before any other.</summary>
            readonly Queue<KeyValuePair<Entry, Step>> ready = new Queue<KeyValuePair<Entry, Step>>();
            /// <summary>Names of a file whose name before them is not finished.</summary>
            readonly Dictionary<Entry, KeyValuePair<Entry, Step>> waiting = new Dictionary<Entry, KeyValuePair<Entry, Step>>();
            /// <summary>Numbers of the files somebody is at, and their other names that wait: an opening may keep everybody else out.</summary>
            readonly Dictionary<long, Queue<KeyValuePair<Entry, Step>>> taken = new Dictionary<long, Queue<KeyValuePair<Entry, Step>>>();
            int busy;
            /// <summary>The bytes of the files somebody is at; of those done since `since`; and how many that was in a second the last time.</summary>
            long under, carried, since, second = AtFirst;
            /// <summary>Found already, but it has to wait until there is less under way; nothing is begun before it.</summary>
            Entry found;
            Step foundUp;
            bool over;

            Exception failed;
            Entry failedAt;
            Hand failedWith;

            public Round(Mover m, Func<Entry, Step, Step> visit, Action<Step> leave, HashSet<Entry> only, bool ordered)
            {
                this.m = m;
                this.visit = visit;
                this.leave = leave;
                this.only = only;
                this.ordered = ordered;
                number = ++m.rounds;
                pace = m.Pace();
            }

            public void Do(Entry from)
            {
                m.halted = false;
                ready.Enqueue(new KeyValuePair<Entry, Step>(from, null));
                try
                {
                    Work();
                    foreach (Thread t in threads) t.Join();
                }
                finally
                {
                    m.halted = false;
                    foreach (Step s in alive) m.Close(s);
                }
                if (failed == null) return;
                m.about = failedWith.About;
                m.stream = failedWith.Stream;
                m.length = failedWith.Length;
                ExceptionDispatchInfo.Capture(failed).Throw();
            }

            void Work()
            {
                Entry e;
                Step up;
                long size;
                while (Take(out e, out up, out size))
                {
                    Exception bad = null;
                    try { One(e, up); }
                    catch (Exception x) { bad = x; }
                    Back(e, size, bad);
                }
            }

            /// <summary>`size`: how long it was when it was taken; it may be copied again with another length.</summary>
            bool Take(out Entry e, out Step up, out long size)
            {
                e = null;
                up = null;
                size = 0;
                lock (gate)
                    for (; ; )
                    {
                        if (over) return false;
                        if (busy < pace.Threads)
                        {
                            if (found != null || Find(out found, out foundUp))
                            {
                                size = Length(found);
                                if (under == 0 || size <= Room() - under)
                                {
                                    e = found;
                                    up = foundUp;
                                    found = null;
                                    under += size;
                                    busy++;
                                    if (open.Count + ready.Count > 0 && threads.Count + 1 < pace.Threads) Another();
                                    return true;
                                }
                                pace.Enough(clock.ElapsedMilliseconds);
                            }
                            else if (busy == 0)
                            {
                                over = true;
                                Monitor.PulseAll(gate);
                                return false;
                            }
                            else pace.Idle();
                        }
                        Monitor.Wait(gate);
                    }
            }

            long Room() { return m.AtOnce == long.MaxValue ? m.AtOnce : Math.Min(m.AtOnce, Math.Max(Least, second)); }

            /// <summary>Of all its streams; 0 until it has been looked at.</summary>
            static long Length(Entry e)
            {
                long all = 0;
                if (e.Data != null) foreach (DataFacts d in e.Data) all += d.Size;
                return all;
            }

            bool Find(out Entry e, out Step up)
            {
                e = null;
                up = null;
                while (ready.Count > 0)
                {
                    KeyValuePair<Entry, Step> one = ready.Dequeue();
                    if (Needless(one.Key) || Taken(one)) continue;
                    e = one.Key;
                    up = one.Value;
                    return true;
                }
                while (open.Count > 0)
                {
                    Step s = open[open.Count - 1];
                    List<Entry> inside = s.Of.Inside;
                    while (s.Next < inside.Count)
                    {
                        e = inside[s.Next++];
                        if (only != null && !only.Contains(e)) continue;
                        if (Needless(e)) break;
                        if (e.After != null && e.After.Done != number)
                        {
                            waiting[e.After] = new KeyValuePair<Entry, Step>(e, s);
                            continue;
                        }
                        if (Taken(new KeyValuePair<Entry, Step>(e, s))) continue;
                        up = s;
                        return true;
                    }
                    open.RemoveAt(open.Count - 1);
                }
                e = null;
                return false;
            }

            /// <summary>Another name of this file is being looked at, so this one comes after it; otherwise it is taken now.</summary>
            bool Taken(KeyValuePair<Entry, Step> one)
            {
                long number = one.Key.Name.Folder ? 0 : one.Key.Name.Reference;
                if (number == 0) return false;
                Queue<KeyValuePair<Entry, Step>> after;
                if (!taken.TryGetValue(number, out after))
                {
                    taken[number] = null;
                    return false;
                }
                if (after == null) taken[number] = after = new Queue<KeyValuePair<Entry, Step>>();
                after.Enqueue(one);
                return true;
            }

            void Released(Entry e)
            {
                Queue<KeyValuePair<Entry, Step>> after;
                if (e.Name.Folder || e.Name.Reference == 0 || !taken.TryGetValue(e.Name.Reference, out after)) return;
                taken.Remove(e.Name.Reference);
                if (after == null) return;
                // The next of them takes it over and the others wait for that one.
                while (after.Count > 0) ready.Enqueue(after.Dequeue());
                Monitor.PulseAll(gate);
            }

            void Open(Step s)
            {
                int at = open.Count;
                while (at > 0 && Before(open[at - 1].Of, s.Of) && !Within(s, open[at - 1])) at--;
                open.Insert(at, s);
            }

            static bool Within(Step s, Step folder)
            {
                while (s != null && s != folder) s = s.Up;
                return s != null;
            }

            /// <summary>Whatever is found here, the answer is another one.</summary>
            bool Needless(Entry e) { return failed != null && !Before(e, failedAt); }

            void One(Entry e, Step up)
            {
                m.about = Below(e);
                m.stream = "";
                m.length = 0;
                m.Going();
                Step s = visit(e, up);
                if (s != null)
                {
                    s.Of = e;
                    s.Up = up;
                    int inside = e.Inside.Count;
                    if (only != null)
                    {
                        inside = 0;
                        foreach (Entry i in e.Inside) if (only.Contains(i)) inside++;
                    }
                    s.Left = inside + 1;
                }
                lock (gate)
                {
                    bool more = s != null && s.Left > 1;
                    if (s != null) alive.Add(s);
                    if (more) Open(s);
                    e.Done = number;
                    KeyValuePair<Entry, Step> next;
                    if (waiting.TryGetValue(e, out next))
                    {
                        ready.Enqueue(next);
                        more = true;
                    }
                    if (more) Monitor.PulseAll(gate);
                }
                Finished(s ?? up);
            }

            /// <summary>One thing less in this folder; whoever finishes the last one finishes the folder.</summary>
            void Finished(Step s)
            {
                for (; s != null; s = s.Up)
                {
                    lock (gate) if (--s.Left > 0) return;
                    m.about = Below(s.Of);
                    if (leave != null) leave(s);
                    lock (gate) alive.Remove(s);
                    m.Close(s);
                }
            }

            void Back(Entry e, long size, Exception bad)
            {
                lock (gate)
                {
                    busy--;
                    under -= size;
                    Released(e);
                    if (bad != null && !(bad is Stopped) && (failed == null || Before(e, failedAt)))
                    {
                        failed = bad;
                        failedAt = e;
                        failedWith = new Hand();
                        failedWith.About = m.about;
                        failedWith.Stream = m.stream;
                        failedWith.Length = m.length;
                    }
                    if (bad != null && (!ordered || bad is MoveCancelled)) over = m.halted = true;
                    int before = pace.Threads;
                    long now = clock.ElapsedMilliseconds;
                    carried += size;
                    if (now - since >= 1000)
                    {
                        second = carried * 1000 / (now - since);
                        carried = 0;
                        since = now;
                    }
                    pace.Tell(WorkOfOne + Interlocked.Exchange(ref m.moved, 0), now);
                    if (over || busy == 0 || found != null || pace.Threads > before) Monitor.PulseAll(gate);
                }
            }

            void Another()
            {
                try
                {
                    Thread t = new Thread(delegate()
                    {
                        m.Starting();
                        lock (m.spare) if (m.spare.Count > 0) m.hands.Value = m.spare.Pop();
                        Work();
                        lock (m.spare) m.spare.Push(m.hands.Value);
                    });
                    t.IsBackground = true;
                    t.Start();
                    threads.Add(t);
                }
                // Short of memory Windows makes no more of them. Those there are do all of it.
                catch (OutOfMemoryException) { }
                catch (ThreadStartException) { }
            }
        }

        int rounds;
        /// <summary>Bytes since the pace was last told of them.</summary>
        long moved;

        /// <summary>In the order of the names, a folder before what lies in it.</summary>
        static bool Before(Entry x, Entry y)
        {
            int dx = Depth(x), dy = Depth(y), deep = dx - dy;
            for (; dx > dy; dx--) x = x.Up;
            for (; dy > dx; dy--) y = y.Up;
            if (x == y) return deep < 0;
            while (x.Up != y.Up)
            {
                x = x.Up;
                y = y.Up;
            }
            return x.Place < y.Place;
        }

        static int Depth(Entry e)
        {
            int n = 0;
            for (; e.Up != null; e = e.Up) n++;
            return n;
        }

        // ------------------------------------------------------------ long files

        /// <summary>A part of a file that has been read, and how much of it there was.</summary>
        struct Part
        {
            public Span At;
            public Block In;
            public int Got;
        }

        /// <summary>Reads one stream from its beginning to its end on a thread of its own, a few blocks before they are asked for.</summary>
        sealed class Ahead : IDisposable
        {
            readonly Mover m;
            readonly Beside by;
            readonly object gate = new object();
            readonly Queue<Part> ready = new Queue<Part>();
            readonly Stack<Block> empty;
            Exception failed;
            bool over, ended;

            public Ahead(Mover m, IMoveData from, List<Span> pieces, IEnumerable<Block> blocks)
            {
                this.m = m;
                empty = new Stack<Block>(blocks);
                by = m.Somebody();
                by.Do(delegate { Read(from, pieces); });
            }

            void Read(IMoveData from, List<Span> pieces)
            {
                try
                {
                    foreach (Span piece in pieces)
                    {
                        Part p = new Part();
                        p.At = piece;
                        lock (gate)
                        {
                            while (empty.Count == 0 && !over) Monitor.Wait(gate);
                            if (over) return;
                            p.In = empty.Pop();
                        }
                        p.Got = from.Read(piece.From, p.In, (int)piece.Length);
                        lock (gate)
                        {
                            ready.Enqueue(p);
                            Monitor.PulseAll(gate);
                        }
                    }
                }
                catch (Exception e) { failed = e; }
                finally
                {
                    lock (gate)
                    {
                        ended = true;
                        Monitor.PulseAll(gate);
                    }
                }
            }

            /// <summary>False = that was all. What went wrong with a part is thrown in its turn.</summary>
            public bool Next(out Part p)
            {
                lock (gate)
                {
                    while (ready.Count == 0 && !ended) Monitor.Wait(gate);
                    if (ready.Count > 0)
                    {
                        p = ready.Dequeue();
                        return true;
                    }
                }
                p = new Part();
                if (failed != null) ExceptionDispatchInfo.Capture(failed).Throw();
                return false;
            }

            /// <summary>This memory may be read into again.</summary>
            public void Back(Block b)
            {
                lock (gate)
                {
                    empty.Push(b);
                    Monitor.PulseAll(gate);
                }
            }

            /// <summary>Nothing is read any more after this.</summary>
            public void Dispose()
            {
                lock (gate)
                {
                    over = true;
                    Monitor.PulseAll(gate);
                }
                by.Wait();
                m.Free(by);
            }
        }

        /// <summary>A thread that does one thing after another for others.</summary>
        sealed class Beside
        {
            readonly object gate = new object();
            Action job;
            bool over;

            public Beside(Action starting)
            {
                Thread t = new Thread(delegate()
                {
                    starting();
                    for (; ; )
                    {
                        lock (gate)
                        {
                            while (job == null && !over) Monitor.Wait(gate);
                            if (job == null) return;
                        }
                        job();
                        lock (gate)
                        {
                            job = null;
                            Monitor.PulseAll(gate);
                        }
                    }
                });
                t.IsBackground = true;
                t.Start();
            }

            /// <summary>`what` throws nothing.</summary>
            public void Do(Action what)
            {
                lock (gate)
                {
                    job = what;
                    Monitor.PulseAll(gate);
                }
            }

            public void Wait() { lock (gate) while (job != null) Monitor.Wait(gate); }

            public void End()
            {
                lock (gate)
                {
                    over = true;
                    Monitor.PulseAll(gate);
                }
            }
        }

        readonly Stack<Beside> idle = new Stack<Beside>();

        Beside Somebody()
        {
            lock (idle) if (idle.Count > 0) return idle.Pop();
            return new Beside(Starting);
        }

        void Free(Beside b) { lock (idle) idle.Push(b); }

        readonly Stack<Block> blocks = new Stack<Block>();
        int made;

        /// <summary>All of them at once, or two long files could each wait for what the other has.</summary>
        Block[] Borrow(int count)
        {
            Block[] some = new Block[count];
            lock (blocks)
            {
                while (blocks.Count + MostBlocks - made < count) Monitor.Wait(blocks);
                for (; blocks.Count < count; made++) blocks.Push(memory.Take(BlockBytes));
                for (int i = 0; i < count; i++) some[i] = blocks.Pop();
            }
            return some;
        }

        void Return(Block[] some)
        {
            lock (blocks)
            {
                foreach (Block b in some) blocks.Push(b);
                Monitor.PulseAll(blocks);
            }
        }

        /// <summary>The two blocks of this thread for short files.</summary>
        Hand Short()
        {
            Hand h = hands.Value;
            if (h.A == null)
            {
                h.A = memory.Take(Alongside);
                h.B = memory.Take(Alongside);
            }
            return h;
        }
    }
}
