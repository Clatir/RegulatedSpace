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
        /// <summary>One question, and all the questions of one command together: the window waits 30 s for its answer.</summary>
        const int LongestMs = 3000, AllMs = 20000;

        /// <summary>Windows may end a wait a moment before this clock says so.</summary>
        const int NearlyMs = 100;

        public static LogQuestion Questions()
        {
            Stopwatch clock = Stopwatch.StartNew();
            return delegate(string log, string query, int most, Action<LogEvent> take) { return Ask(log, query, most, Math.Min(LongestMs, AllMs - clock.ElapsedMilliseconds), take); };
        }

        static LogRead Ask(string log, string query, int most, long limit, Action<LogEvent> take)
        {
            LogRead r = new LogRead();
            try { Read(r, log, query, most, limit, take); }
            catch (EventLogException e) { Fail(r, log, e); }
            catch (UnauthorizedAccessException e) { Fail(r, log, e); }
            catch (InvalidOperationException e) { Fail(r, log, e); }
            // What .NET makes of a call that Windows broke off.
            catch (OperationCanceledException e) { Fail(r, log, e); }
            return r;
        }

        static void Fail(LogRead r, string log, Exception e)
        {
            Log.Warn(log + ": " + e.Message);
            r.Failed = true;
        }

        static void Read(LogRead r, string log, string query, int most, long limit, Action<LogEvent> take)
        {
            Stopwatch clock = Stopwatch.StartNew();
            EventLogQuery q = new EventLogQuery(log, PathType.LogName, query);
            q.ReverseDirection = true;
            using (EventLogReader reader = new EventLogReader(q))
            {
                for (int i = 0; ; i++)
                {
                    long left = limit - clock.ElapsedMilliseconds;
                    if (left <= 0) { r.All = false; return; }
                    EventRecord e;
                    try { e = reader.ReadEvent(TimeSpan.FromMilliseconds(left)); }
                    catch (Exception x)
                    {
                        // The wait itself ends as an error too.
                        if (!(x is EventLogException || x is OperationCanceledException) || clock.ElapsedMilliseconds + NearlyMs < limit) throw;
                        r.All = false;
                        return;
                    }
                    if (e == null) return;
                    using (e)
                    {
                        if (i == most) { r.All = false; return; }
                        LogEvent read;
                        // One event nobody can read does not hide the others.
                        try { read = LogEvent.Read(e.ToXml()); }
                        catch (FormatException x) { Skip(r, log, x); continue; }
                        catch (EventLogException x) { Skip(r, log, x); continue; }
                        r.Oldest = read.At;
                        take(read);
                    }
                }
            }
        }

        static void Skip(LogRead r, string log, Exception e)
        {
            if (r.Broken++ == 0) Log.Warn(log + ": " + e.Message);
        }

        /// <summary>ms UTC of the oldest event the log still has; null = it is empty or does not say.</summary>
        public static long? Oldest(string log)
        {
            try
            {
                using (EventLogReader reader = new EventLogReader(new EventLogQuery(log, PathType.LogName)))
                using (EventRecord e = reader.ReadEvent(TimeSpan.FromMilliseconds(LongestMs)))
                    return e == null || e.TimeCreated == null ? null : (long?)((e.TimeCreated.Value.ToUniversalTime().Ticks - 621355968000000000L) / 10000);
            }
            catch (EventLogException e) { Log.Warn(log + ": " + e.Message); }
            catch (UnauthorizedAccessException e) { Log.Warn(log + ": " + e.Message); }
            catch (OperationCanceledException e) { Log.Warn(log + ": " + e.Message); }
            return null;
        }

        /// <summary>A log that is switched off still reads, only nothing new is in it. null = Windows does not say.</summary>
        public static bool? Enabled(string log)
        {
            try { using (EventLogConfiguration c = new EventLogConfiguration(log)) return c.IsEnabled; }
            catch (EventLogException e) { Log.Warn(log + ": " + e.Message); }
            catch (UnauthorizedAccessException e) { Log.Warn(log + ": " + e.Message); }
            catch (OperationCanceledException e) { Log.Warn(log + ": " + e.Message); }
            return null;
        }
    }
}
