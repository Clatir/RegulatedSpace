// boot.delays: which programs, drivers, services and devices Windows itself blamed for a slow start, end, sleep or waking.
using System.Collections.Generic;

namespace RegulatedSpace
{
    public static class BootDelays
    {
        const int Most = 300;

        public static void Fill(JObj r, OtherAccounts accounts)
        {
            List<object> rows = new List<object>(), gaps = new List<object>();
            LogRead got = EventLogs.Questions()(BootHistory.Performance, "*[System[(EventID>=101 and EventID<=110) or (EventID>=201 and EventID<=210) or (EventID>=301 and EventID<=399)]]", Most, delegate(LogEvent e)
            {
                DelayEvent d = DelayEvent.From(e, accounts);
                if (d != null) rows.Add(new JObj().Set("at", d.At).Set("phase", d.Phase).Set("kind", d.Kind).Set("name", d.Name).Set("path", d.Path).Set("totalMs", d.TotalMs).Set("extraMs", d.ExtraMs));
            });
            if (got.Failed || !got.All && rows.Count == 0) gaps.Add("Dziennik wydajności Windowsa jest wyłączony albo nieczytelny, więc nie wiadomo, co opóźniało start.");
            else
            {
                if (EventLogs.Enabled(BootHistory.Performance) == false) gaps.Add("Dziennik wydajności Windowsa jest wyłączony, więc nie wiadomo, co ostatnio opóźniało start.");
                if (!got.All) gaps.Add("Pokazane są najnowsze zapisy o opóźnieniach. Wcześniejsze mogły zostać pominięte.");
            }
            if (got.Broken > 0) gaps.Add("Części zapisów o opóźnieniach nie da się odczytać: " + got.Broken + ".");
            r.Set("rows", rows).Set("gaps", gaps);
        }
    }
}
