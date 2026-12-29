// Which questions troubles.list asks the logs. Pure (helper/tests/slow-cli). Each source has a question and a limit of its
// own: a fault the hardware mends by itself may be written down many times a second and must not push out a blue screen.
using System;
using System.Collections.Generic;

namespace RegulatedSpace
{
    public static class TroubleList
    {
        public const int Days = 30, Most = 500;
        const long Day = 24L * 60 * 60 * 1000;
        const string Hardware = "Provider[@Name='Microsoft-Windows-WHEA-Logger'] and ";

        sealed class Source
        {
            public readonly string Id, Log, About, What;
            public Source(string id, string log, string about, string what) { Id = id; Log = log; About = about; What = what; }
        }

        /// <summary>The rarest first: when the time runs out, it is a flood that is cut.</summary>
        static readonly Source[] Sources =
        {
            new Source("wylaczenie", "System", "nagłych wyłączeniach i niebieskich ekranach", "Provider[@Name='Microsoft-Windows-Kernel-Power'] and EventID=41"),
            // The same split as in TroubleEvent.
            new Source("sprzet", "System", "błędach sprzętu", Hardware + "(Level=1 or Level=2 or (Level=3 and EventID=29))"),
            new Source("pamiec", "System", "braku pamięci", "Provider[@Name='Microsoft-Windows-Resource-Exhaustion-Detector'] and EventID=2004"),
            new Source("powtorka", "System", "kłopotach dysków", "Provider[@Name='disk'] and EventID=153"),
            // Every controller has a driver of another name; Windows' clock uses the number too.
            new Source("reset", "System", "kłopotach dysków", "EventID=129 and Provider[@Name!='Microsoft-Windows-Time-Service']"),
            new Source("karta", "System", "sterowniku karty graficznej", "Provider[@Name='Display'] and EventID=4101"),
            new Source("awaria", "Application", "awariach programów", "Provider[@Name='Application Error'] and EventID=1000"),
            new Source("zawieszenie", "Application", "zawieszeniach programów", "Provider[@Name='Application Hang'] and EventID=1002"),
            new Source("sprzet-naprawiony", "System", "błędach sprzętu", Hardware + "Level=3 and EventID!=17 and EventID!=29"),
            // Corrected errors of the bus, the usual flood.
            new Source("sprzet-naprawiony", "System", "błędach sprzętu", Hardware + "Level=3 and EventID=17")
        };

        static string Query(Source s) { return "*[System[" + s.What + " and TimeCreated[timediff(@SystemTime) <= " + Days * Day + "]]]"; }

        /// <summary>`oldest`: ms UTC of the oldest event a log has, null = it does not say, so it does not move the date.</summary>
        public static void Fill(JObj r, LogQuestion ask, Func<string, long?> oldest, long now)
        {
            List<object> rows = new List<object>(), gaps = new List<object>();
            Dictionary<string, long> partial = new Dictionary<string, long>();
            List<string> order = new List<string>(), unread = new List<string>();
            int broken = 0;
            foreach (Source s in Sources)
            {
                int before = rows.Count;
                LogRead got = ask(s.Log, Query(s), Most, delegate(LogEvent e)
                {
                    JObj row = TroubleEvent.From(e);
                    if (row != null) rows.Add(row);
                });
                broken += got.Broken;
                // Cut before anything of its own: what else it wrote down says nothing about it.
                if (got.Failed || !got.All && rows.Count == before)
                {
                    if (!unread.Contains(s.About)) unread.Add(s.About);
                }
                else if (!got.All)
                {
                    long was;
                    if (!partial.TryGetValue(s.Id, out was)) order.Add(s.Id);
                    partial[s.Id] = Math.Max(was, got.Oldest.Value);
                }
            }
            if (unread.Count > 0) gaps.Add("Nie udało się odczytać z dziennika Windowsa zapisów o: " + string.Join(", ", unread.ToArray()) + ".");
            if (broken > 0) gaps.Add("Części zapisów w dzienniku Windowsa nie da się odczytać: " + broken + ".");
            long since = now - Days * Day;
            foreach (string log in new[] { "Application", "System" }) since = Math.Max(since, oldest(log) ?? 0);
            List<object> cut = new List<object>();
            foreach (string id in order) cut.Add(new JObj().Set("id", id).Set("since", partial[id]));
            r.Set("rows", rows).Set("since", since).Set("partial", cut).Set("gaps", gaps);
        }
    }
}
