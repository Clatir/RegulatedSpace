// troubles.list: what the logs of Windows say went wrong in the last 30 days.
using System;
using System.Collections.Generic;

namespace RegulatedSpace
{
    public static class Troubles
    {
        const int Days = 30, Most = 1000;

        static readonly string Programs = "*[System[((Provider[@Name='Application Error'] and EventID=1000) or (Provider[@Name='Application Hang'] and EventID=1002)) and " + EventLogs.Within(Days) + "]]";
        static readonly string Machine = "*[System[((Provider[@Name='Microsoft-Windows-Kernel-Power'] and EventID=41) or (Provider[@Name='Display'] and EventID=4101) or Provider[@Name='Microsoft-Windows-WHEA-Logger'] or (Provider[@Name='Microsoft-Windows-Resource-Exhaustion-Detector'] and EventID=2004) or EventID=129 or (Provider[@Name='disk'] and EventID=153)) and " + EventLogs.Within(Days) + "]]";

        public static void Fill(JObj r)
        {
            List<object> rows = new List<object>(), gaps = new List<object>();
            long since = (DateTime.UtcNow.AddDays(-Days).Ticks - 621355968000000000L) / 10000;
            since = Math.Max(since, From("Application", Programs, "awariach programów", rows, gaps));
            since = Math.Max(since, From("System", Machine, "kłopotach komputera", rows, gaps));
            r.Set("rows", rows).Set("since", since).Set("gaps", gaps);
        }

        /// <summary>ms UTC of the oldest event the log has; 0 = unknown, so it does not move the date.</summary>
        static long From(string log, string query, string about, List<object> rows, List<object> gaps)
        {
            long? oldest = null;
            EventLogs.Try(delegate()
            {
                oldest = EventLogs.Oldest(log);
                bool all = EventLogs.Read(log, query, Most, delegate(LogEvent e)
                {
                    JObj row = TroubleEvent.From(e);
                    if (row != null) rows.Add(row);
                });
                if (!all) gaps.Add("Zapisów o " + about + " jest więcej. Pokazane są najnowsze.");
            }, "Nie udało się odczytać z dziennika Windowsa zapisów o " + about + ".", gaps);
            return oldest ?? 0;
        }
    }
}
