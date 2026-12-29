// The parts of a change of Windows' own settings (docs/kontrakty.md 10): each is one value, read and put back whole.
using System;

namespace RegulatedSpace
{
    public static class SystemParts
    {
        public const string Mains = "prad", Battery = "bateria", Yes = "tak", No = "nie";

        public static bool Has(ChangePart p) { return p.Kind == ChangePart.Plan || p.Kind == ChangePart.Mode || p.Kind == ChangePart.Hibernation || p.Kind == ChangePart.Wake; }

        public static string Now(ChangePart p)
        {
            switch (p.Kind)
            {
                case ChangePart.Plan: return PowerSettings.Plan();
                case ChangePart.Mode:
                    string mode = PowerSettings.Mode(p.Key == Battery);
                    if (mode == null) throw new Refusal(Codes.Refused, "Ten Windows nie ma trybu zasilania, który program umie zmienić.");
                    return mode;
                case ChangePart.Hibernation: return Hibernation.Now();
                default: return WakeDevices.Armed(p.Key) ? Yes : No;
            }
        }

        public static void Put(ChangePart p, string value)
        {
            switch (p.Kind)
            {
                case ChangePart.Plan:
                    if (!PowerSettings.Plans().Exists(delegate(PowerPlan x) { return x.Id == value; })) throw new Refusal(Codes.Changed, "Tego planu zasilania nie ma już w Windowsie, więc nie da się go włączyć.");
                    PowerSettings.SetPlan(value);
                    break;
                case ChangePart.Mode: PowerSettings.SetMode(p.Key == Battery, value); break;
                case ChangePart.Hibernation: Hibernation.Put(value); break;
                default: WakeDevices.Set(p.Key, value == Yes); break;
            }
        }

        /// <summary>
        /// Of an interrupted change, when the value is neither the one before nor the one meant. Only hibernation takes more than
        /// one step: what is there may be the middle of it, and then the rest is done now.
        /// </summary>
        public static Holds Settle(ChangePart p, bool undoing, out Exception trouble)
        {
            trouble = null;
            if (p.Kind != ChangePart.Hibernation || !HibernationState.IsOn(p.Found)) return Holds.Other;
            if (!undoing)
            {
                // Meant was only „on”; the file is what Windows made of it.
                if (p.After != HibernationState.On) return Holds.Other;
                p.After = p.Found;
                return Holds.After;
            }
            if (!HibernationState.IsOn(p.Before)) return Holds.Other;
            try { Hibernation.Put(p.Before); }
            catch (Exception e)
            {
                trouble = e;
                return Holds.Unknown;
            }
            return Holds.Before;
        }
    }
}
