// Whether this computer tells which frames reached the screen. In a virtual machine or over a remote desktop it may not, and
// PresentMon then waits for that word for ever and writes nothing at all; asked not to follow frames to the screen, it writes
// them. But silence alone proves nothing: on a still desktop nobody shows frames either.
using System;

namespace RegulatedSpace
{
    public sealed class ScreenProbe
    {
        const long FirstWaitMs = 4000, LongestWaitMs = 64000, TryMs = 2000;

        long wait = FirstWaitMs;
        bool plainWorked;

        /// <summary>Follow the frames to the screen; false = only until they are handed over.</summary>
        public bool Screen { get; private set; }
        /// <summary>It is known which of the two works here.</summary>
        public bool Settled { get; private set; }

        public ScreenProbe() { Screen = true; }

        /// <summary>
        /// Asked every now and then: how long the program has worked this way and whether it has written any frame, of whatever
        /// process. true = start it anew the other way.
        /// </summary>
        public bool Turn(long ms, bool frames)
        {
            if (Settled) return false;
            if (Screen)
            {
                if (frames) { Settled = true; return false; }
                if (ms < wait) return false;
                Screen = false;
                // Silent, then not, then silent again: it is not that somebody began to show frames just in time.
                Settled = plainWorked;
                return true;
            }
            if (!frames && ms < TryMs) return false;
            plainWorked = frames;
            wait = frames ? FirstWaitMs : Math.Min(2 * wait, LongestWaitMs);
            Screen = true;
            return true;
        }
    }
}
