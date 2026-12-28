// Reads the logs of Windows: the newest events first, never more than asked for and never longer than a few seconds. A log
// is only read; nothing is subscribed to and nothing is written.
using System;
using System.Collections.Generic;
using System.Diagnostics;
using System.Diagnostics.Eventing.Reader;

namespace RegulatedSpace
{
    public static class EventLogs
    {
        const int LongestMs = 8000;

        /// <summary>`TimeCreated` of the last so many days, for a query.</summary>
        public static string Within(int days) { return "TimeCreated[timediff(@SystemTime) <= " + (long)days * 24 * 60 * 60 * 1000 + "]"; }

        /// <summary>false = there are more events than were read.</summary>
        public static bool Read(string log, string query, int most, Action<LogEvent> take)
        {
            Stopwatch clock = Stopwatch.StartNew();
            EventLogQuery q = new EventLogQuery(log, PathType.LogName, query);
            q.ReverseDirection = true;
            using (EventLogReader reader = new EventLogReader(q))
            {
                for (int i = 0; ; i++)
                {
                    using (EventRecord e = reader.ReadEvent())
                    {
                        if (e == null) return true;
                        if (i == most || clock.ElapsedMilliseconds > LongestMs) return false;
                        LogEvent read;
                        try { read = LogEvent.Read(e.ToXml()); }
                        // One event nobody can read does not hide the others.
                        catch (FormatException x) { Log.Warn(log + ": " + x.Message); continue; }
                        take(read);
                    }
                }
            }
        }

        /// <summary>ms UTC of the oldest event the log still has; null = it is empty.</summary>
        public static long? Oldest(string log)
        {
            using (EventLogReader reader = new EventLogReader(new EventLogQuery(log, PathType.LogName)))
            using (EventRecord e = reader.ReadEvent())
                return e == null || e.TimeCreated == null ? null : (long?)((e.TimeCreated.Value.ToUniversalTime().Ticks - 621355968000000000L) / 10000);
        }

        /// <summary>Runs `read`; false and a sentence in `gaps` when the log cannot be read.</summary>
        public static bool Try(Action read, string otherwise, List<object> gaps)
        {
            try { read(); return true; }
            catch (EventLogException e) { Log.Warn(otherwise + " " + e.Message); }
            catch (UnauthorizedAccessException e) { Log.Warn(otherwise + " " + e.Message); }
            catch (FormatException e) { Log.Warn(otherwise + " " + e.Message); }
            catch (InvalidOperationException e) { Log.Warn(otherwise + " " + e.Message); }
            gaps.Add(otherwise);
            return false;
        }
    }
}
