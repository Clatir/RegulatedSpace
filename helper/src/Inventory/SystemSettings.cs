// system.settings (docs/kontrakty.md 10): Windows' own settings the program can change, as they are now and what they can be.
// Only read. What cannot be read is null and a sentence, and it does not hide the rest.
using System;
using System.Collections.Generic;

namespace RegulatedSpace
{
    public static class SystemSettings
    {
        /// <summary>`only` = „displays”: nothing else is asked, which takes a moment.</summary>
        public static void Fill(JObj r, string only)
        {
            List<object> gaps = new List<object>();
            r.Set("displays", Part(Monitors, "Nie udało się odczytać ustawień monitora.", gaps));
            if (only != "displays")
                r.Set("plans", Part(Plans, "Nie udało się odczytać planów zasilania.", gaps))
                    .Set("mode", Part(Mode, "Nie udało się odczytać trybu zasilania.", gaps))
                    .Set("hibernation", Part(Sleep, "Nie udało się odczytać, czy hibernacja jest włączona.", gaps))
                    .Set("wake", Part(Wake, "Nie udało się odczytać, które urządzenia mogą obudzić komputer.", gaps));
            r.Set("gaps", gaps);
        }

        static object Part(Func<object> read, string otherwise, List<object> gaps)
        {
            try { return read(); }
            catch (Exception e)
            {
                Log.Warn(otherwise + " " + e);
                gaps.Add(otherwise);
                return null;
            }
        }

        static object Monitors()
        {
            List<object> all = new List<object>();
            foreach (DisplayNow d in Displays.All())
            {
                List<object> choices = new List<object>();
                foreach (long hz in d.Choices) choices.Add(hz);
                all.Add(new JObj().Set("id", d.Id).Set("device", d.Device).Set("name", d.Name).Set("width", (long)d.Mode.Width).Set("height", (long)d.Mode.Height)
                    .Set("hz", d.Hz == 0 ? null : (object)d.Hz).Set("choices", choices).Set("dynamic", d.Dynamic));
            }
            return all;
        }

        static object Plans()
        {
            string now = PowerSettings.Plan();
            List<object> all = new List<object>();
            foreach (PowerPlan p in PowerSettings.Plans()) all.Add(new JObj().Set("id", p.Id).Set("name", p.Name).Set("active", p.Id == now));
            return all;
        }

        /// <summary>Of the two modes the one in use now, as Settings shows it; `other` is the one that waits.</summary>
        static object Mode()
        {
            bool battery = PowerSettings.OnBattery() == true, two = PowerSettings.HasBattery() != false;
            string id = PowerSettings.Mode(battery);
            bool counts = id != null && PowerSettings.Plan() == PowerSettings.Balanced;
            string other = counts && two ? PowerSettings.Mode(!battery) : null;
            return new JObj().Set("now", counts ? PowerSettings.ModeWord(id) : null).Set("choices", counts ? PowerSettings.ModeWords() : new List<object>())
                .Set("source", !two ? null : battery ? "bateria" : "prad").Set("other", other == null ? null : PowerSettings.ModeWord(other));
        }

        static object Sleep()
        {
            bool on = Hibernation.On();
            long? bytes = Hibernation.FileBytes();
            int kind = on ? Hibernation.Kind() : 0;
            return new JObj().Set("on", on).Set("possible", on || Hibernation.Possible()).Set("fileBytes", bytes == null ? null : (object)bytes.Value).Set("fastStart", on ? SystemFacts.FastStartup() : false)
                .Set("file", !on || (kind != HibernationState.Reduced && kind != HibernationState.Full) ? null : kind == HibernationState.Full ? "pelny" : "maly");
        }

        static object Wake()
        {
            List<object> all = new List<object>();
            foreach (WakeDevice d in WakeDevices.All()) all.Add(new JObj().Set("id", d.Id).Set("name", d.Name).Set("model", d.Model).Set("armed", d.Armed));
            return all;
        }
    }
}
