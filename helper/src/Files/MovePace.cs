// How many threads two disks are worth, found out while they work. What is right for one is wrong for another: a fast disk of
// this computer, one in a cloud, a server with its own delay, and a disk with one arm that only loses time going to and fro.
// So nobody guesses: for a moment the number is another one, then the old one again, twice, and the quicker one stays.
// No call of Windows and no clock here, so a made-up disk can try it (helper/tests/move-cli).
using System;

namespace RegulatedSpace.Files
{
    public sealed class MovePace
    {
        /// <summary>A moment is at least this long and has at least so many things done in it.</summary>
        const int MomentMs = 50, MomentThings = 16;
        /// <summary>By how much more threads have to be quicker, and fewer: an even result is a reason for neither.</summary>
        const double More = 1.1, Fewer = 1.05;
        /// <summary>How long the number stays before the next trial; each time the trial changed nothing, twice as long.</summary>
        const int FirstRestMs = 1000, LongestRestMs = 16000;
        const int Moments = 4;

        readonly int most;
        /// <summary>The number that has proved itself, and the one being tried; 0 = none is.</summary>
        int settled, tried;
        /// <summary>Both ways are to be tried, the last one first.</summary>
        bool up = true, both = true;
        int moment, things;
        long began, work, rest = FirstRestMs, until;
        bool started, idle;
        readonly double[] done = new double[2], took = new double[2];

        /// <summary>`start` = what to begin with.</summary>
        public MovePace(int start, int most)
        {
            this.most = Math.Max(1, most);
            settled = Math.Min(Math.Max(1, start), this.most);
        }

        public int Threads { get { return tried != 0 && moment % 2 == 1 ? tried : settled; } }

        /// <summary>There was not enough to do for all of them: this moment says nothing of the disks.</summary>
        public void Idle() { idle = true; }

        /// <summary>
        /// The next file has to wait until there is less on its way, so more threads are of no use and nobody can tell what another number
        /// would do. It must not stay in the meantime either.
        /// </summary>
        public void Enough(long now)
        {
            if (tried == 0) return;
            tried = 0;
            until = now + rest;
        }

        /// <summary>So much was done since the last call; `now` in milliseconds.</summary>
        public void Tell(long amount, long now)
        {
            if (most == 1) return;
            if (!started)
            {
                started = true;
                Begin(now);
                Try();
                return;
            }
            if (tried == 0)
            {
                if (now < until) return;
                both = true;
                Try();
                Begin(now);
                return;
            }
            work += amount;
            things++;
            if (now - began < MomentMs || things < MomentThings) return;
            if (!idle)
            {
                done[moment % 2] += work;
                took[moment % 2] += now - began;
                moment++;
            }
            if (moment == Moments) Judge(now);
            Begin(now);
        }

        void Begin(long now)
        {
            began = now;
            work = 0;
            things = 0;
            idle = false;
        }

        /// <summary>Begins with the next number that way, or the other way; with none left it rests.</summary>
        void Try()
        {
            moment = 0;
            done[0] = done[1] = took[0] = took[1] = 0;
            tried = up ? settled * 2 : settled / 2;
            if (tried >= 1 && tried <= most) return;
            tried = 0;
            if (!both) return;
            both = false;
            up = !up;
            Try();
        }

        void Judge(long now)
        {
            double before = done[0] / took[0], then = done[1] / took[1];
            if (then > before * (up ? More : Fewer))
            {
                settled = tried;
                both = false;
                rest = FirstRestMs;
            }
            else
            {
                up = !up;
                if (!both)
                {
                    tried = 0;
                    until = now + rest;
                    rest = Math.Min(LongestRestMs, rest * 2);
                    return;
                }
                both = false;
            }
            Try();
            if (tried != 0) return;
            until = now + rest;
        }
    }
}
