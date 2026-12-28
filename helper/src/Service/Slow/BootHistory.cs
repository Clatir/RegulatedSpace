// boot.history: how long Windows' starts took, as Windows itself measured them.
using System;
using System.Collections.Generic;
using System.Diagnostics.Eventing.Reader;
using System.Globalization;

namespace RegulatedSpace
{
    public static class BootHistory
    {
        public const string Performance = "Microsoft-Windows-Diagnostics-Performance/Operational";
        const int Most = 100;

        /// <summary>ms UTC. The log gives a time as a time or as a text, depending on how the event was described.</summary>
        static long Ms(object time)
        {
            DateTime t = time is DateTime ? (DateTime)time : DateTime.Parse((string)time, CultureInfo.InvariantCulture, DateTimeStyles.RoundtripKind);
            return (t.ToUniversalTime().Ticks - 621355968000000000L) / 10000;
        }

        static long Number(object n) { return Convert.ToInt64(n, CultureInfo.InvariantCulture); }

        /// <summary>The newest events first; `take` gets the values of `paths`.</summary>
        static void Read(string log, string query, string[] paths, Action<IList<object>> take)
        {
            EventLogQuery q = new EventLogQuery(log, PathType.LogName, query);
            q.ReverseDirection = true;
            using (EventLogReader reader = new EventLogReader(q))
            using (EventLogPropertySelector values = new EventLogPropertySelector(paths))
            {
                for (int i = 0; i < Most; i++)
                {
                    using (EventLogRecord e = (EventLogRecord)reader.ReadEvent())
                    {
                        if (e == null) return;
                        take(e.GetPropertyValues(values));
                    }
                }
            }
        }

        static List<StartKind> Kinds()
        {
            List<StartKind> kinds = new List<StartKind>();
            Read("System", "*[System[Provider[@Name='Microsoft-Windows-Kernel-Boot'] and EventID=27]]", new[] { "Event/System/TimeCreated/@SystemTime", "Event/EventData/Data[@Name='BootType']" }, delegate(IList<object> v)
            {
                if (v[0] == null || v[1] == null) return;
                StartKind k = new StartKind();
                k.At = Ms(v[0]);
                k.Type = (int)Number(v[1]);
                kinds.Add(k);
            });
            return kinds;
        }

        static List<StartTime> Times()
        {
            List<StartTime> times = new List<StartTime>();
            Read(Performance, "*[System[EventID=100]]", new[] { "Event/EventData/Data[@Name='BootStartTime']", "Event/EventData/Data[@Name='BootTime']", "Event/EventData/Data[@Name='MainPathBootTime']" }, delegate(IList<object> v)
            {
                if (v[0] == null || v[1] == null) return;
                StartTime t = new StartTime();
                t.At = Ms(v[0]);
                t.Ms = Number(v[1]);
                t.MainMs = v[2] == null ? 0 : Number(v[2]);
                times.Add(t);
            });
            return times;
        }

        static List<T> Try<T>(Func<List<T>> read, string otherwise, List<object> gaps)
        {
            try { return read(); }
            catch (EventLogException e) { Log.Warn(otherwise + " " + e.Message); }
            catch (UnauthorizedAccessException e) { Log.Warn(otherwise + " " + e.Message); }
            catch (FormatException e) { Log.Warn(otherwise + " " + e.Message); }
            catch (InvalidCastException e) { Log.Warn(otherwise + " " + e.Message); }
            gaps.Add(otherwise);
            return new List<T>();
        }

        /// <summary>The last start of Windows, ms UTC; null = the log does not say.</summary>
        public static long? Last()
        {
            foreach (StartKind k in Try<StartKind>(Kinds, "Nie udało się odczytać dziennika systemu.", new List<object>())) if (k.Type != 2) return k.At;
            return null;
        }

        public static void Fill(JObj r)
        {
            List<object> rows = new List<object>(), gaps = new List<object>();
            List<StartKind> kinds = Try<StartKind>(Kinds, "Nie udało się odczytać z dziennika systemu, jaki był każdy start Windowsa.", gaps);
            List<StartTime> times = Try<StartTime>(Times, "Dziennik wydajności Windowsa jest wyłączony albo nieczytelny, więc nie wiadomo, ile trwał start.", gaps);
            foreach (WindowsStart s in BootStarts.Join(kinds, times)) rows.Add(new JObj().Set("at", s.At).Set("ms", s.Ms).Set("mainMs", s.MainMs).Set("kind", s.Kind));
            if (times.Count == 0 && gaps.Count == 0) gaps.Add("Windows nie zapisał jeszcze pomiaru żadnego startu. Robi to tylko przy niektórych.");
            r.Set("rows", rows).Set("gaps", gaps);
        }
    }
}
