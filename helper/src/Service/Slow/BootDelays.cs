// boot.delays: which programs, drivers, services and devices Windows itself blamed for a slow start, end, sleep or waking.
using System.Collections.Generic;

namespace RegulatedSpace
{
    public static class BootDelays
    {
        const int Most = 300;

        public static void Fill(JObj r)
        {
            List<object> rows = new List<object>(), gaps = new List<object>();
            EventLogs.Try(delegate()
            {
                bool all = EventLogs.Read(BootHistory.Performance, "*[System[(EventID>=101 and EventID<=110) or (EventID>=201 and EventID<=210) or (EventID>=301 and EventID<=399)]]", Most, delegate(LogEvent e)
                {
                    DelayEvent d = DelayEvent.From(e);
                    if (d == null) return;
                    rows.Add(new JObj().Set("at", d.At).Set("phase", d.Phase).Set("kind", d.Kind).Set("name", d.Name).Set("path", d.Path).Set("totalMs", d.TotalMs).Set("extraMs", d.ExtraMs));
                });
                if (!all) gaps.Add("Zapisów o opóźnieniach jest więcej. Pokazane są najnowsze.");
            }, "Dziennik wydajności Windowsa jest wyłączony albo nieczytelny, więc nie wiadomo, co opóźniało start.", gaps);
            r.Set("rows", rows).Set("gaps", gaps);
        }
    }
}
