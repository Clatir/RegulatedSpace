// What came out of one question to a log of Windows. Pure, so that the choice of the questions can be tried without one.
using System;
using System.Collections.Generic;

namespace RegulatedSpace
{
    public sealed class LogRead
    {
        /// <summary>false = cut by the number, so there are more such events, or by the time, so nobody knows whether there are.</summary>
        public bool All = true;
        /// <summary>The log did not answer: nothing is known, which is not the same as no events.</summary>
        public bool Failed;
        /// <summary>Events nobody can read.</summary>
        public int Broken;
        /// <summary>ms UTC of the oldest event read; null = none was.</summary>
        public long? Oldest;
    }

    /// <summary>The newest events first, `most` of them at most; never throws because of the log.</summary>
    public delegate LogRead LogQuestion(string log, string query, int most, Action<LogEvent> take);
}
