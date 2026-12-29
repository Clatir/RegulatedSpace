// Questions to a part of Windows that may take a minute or never answer: one at a time, on a thread of its own, and whoever
// asks waits only as long as they like. No Windows here (tests/unit/slow-helper.test.ts).
using System;
using System.Collections.Generic;
using System.Diagnostics;
using System.Threading;

namespace RegulatedSpace
{
    public enum Told
    {
        Here, Reading,
        /// <summary>The one under way has taken longer than anybody should hope for.</summary>
        Silent
    }

    public sealed class OneByOne<T> where T : class
    {
        public sealed class Question
        {
            /// <summary>Later ones have a higher number, and it is never 0.</summary>
            public long Number;
            /// <summary>Once it is Here: what was found, or what went wrong.</summary>
            public T Found;
            public Exception Trouble;
            internal Func<T> Work;
            internal bool Shared, Over;
            /// <summary>Its beginning, and once it is over, its end.</summary>
            internal Stopwatch Since;
        }

        readonly object gate = new object();
        readonly long most;
        readonly List<Question> line = new List<Question>();
        Question now, last;
        long numbers, changed;

        /// <summary>`most`: ms after which the one under way counts as silent.</summary>
        public OneByOne(long most) { this.most = most; }

        /// <summary>
        /// What there is from now on. One that has already begun may have looked before a change, so it will not do, nor one that
        /// stands before a change in the line; but all who come while it lasts share the next one.
        /// </summary>
        public Question Read(Func<T> work)
        {
            lock (gate) return line.Find(delegate(Question q) { return q.Shared && q.Number > changed; }) ?? Put(work, true);
        }

        /// <summary>
        /// The answer to that very question (Number), or to a later one. Not one from before a change, nor one that has lain for
        /// longer than `most`: the computer may have slept in between.
        /// </summary>
        public Question Read(Func<T> work, long number)
        {
            lock (gate)
            {
                number = Math.Max(number, changed);
                if (last != null && last.Number >= number && last.Since.ElapsedMilliseconds < most) return last;
                if (now != null && now.Shared && now.Number >= number) return now;
                return Read(work);
            }
        }

        /// <summary>A change: nobody else's question will do for it.</summary>
        public Question Do(Func<T> work)
        {
            lock (gate)
            {
                Question q = Put(work, false);
                changed = q.Number;
                return q;
            }
        }

        Question Put(Func<T> work, bool shared)
        {
            Question q = new Question();
            q.Number = ++numbers;
            q.Work = work;
            q.Shared = shared;
            line.Add(q);
            if (now == null)
            {
                Next();
                Thread t = new Thread(Go);
                t.IsBackground = true;
                t.Start();
            }
            return q;
        }

        void Next()
        {
            now = line.Count == 0 ? null : line[0];
            if (now == null) return;
            line.RemoveAt(0);
            now.Since = Stopwatch.StartNew();
        }

        void Go()
        {
            while (true)
            {
                Question q;
                lock (gate) q = now;
                if (q == null) return;
                T found = null;
                Exception trouble = null;
                try { found = q.Work(); }
                catch (Exception e) { trouble = e; }
                lock (gate)
                {
                    q.Found = found;
                    q.Trouble = trouble;
                    q.Over = true;
                    q.Since = Stopwatch.StartNew();
                    if (q.Shared) last = q;
                    Next();
                    Monitor.PulseAll(gate);
                    if (now == null) return;
                }
            }
        }

        public Told Wait(Question q, long ms)
        {
            Stopwatch w = Stopwatch.StartNew();
            lock (gate)
                while (!q.Over)
                {
                    long hope = now == null ? 0 : most - now.Since.ElapsedMilliseconds, left = ms - w.ElapsedMilliseconds;
                    if (hope <= 0) return Told.Silent;
                    if (left <= 0) return Told.Reading;
                    Monitor.Wait(gate, (int)Math.Min(hope, left));
                }
            return Told.Here;
        }

        /// <summary>True: it had not begun, and now it never will.</summary>
        public bool Withdraw(Question q)
        {
            lock (gate) return line.Remove(q);
        }
    }
}
