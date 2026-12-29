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
                default: return (p.Armed ?? WakeLook.Now(WakeDevices.InTurnMs).Armed)(p.Key) ? Yes : No;
            }
        }

        /// <summary>Throws when the value is not there afterwards. `left`: told what there is after each step, where there are several.</summary>
        public static void Put(ChangePart p, string value, Action<string> left = null)
        {
            // What was seen before it is good no longer.
            p.Armed = null;
            switch (p.Kind)
            {
                case ChangePart.Plan:
                    if (!Can(p, value)) throw new Refusal(Codes.Changed, "Tego planu zasilania nie ma już w Windowsie, więc nie da się go włączyć.");
                    PowerSettings.SetPlan(value);
                    break;
                case ChangePart.Mode: PowerSettings.SetMode(p.Key == Battery, value); break;
                case ChangePart.Hibernation: Hibernation.Put(value, left); break;
                default: WakeDevices.Set(p.Key, value == Yes); break;
            }
        }

        /// <summary>Whether it can still be made `value`: a plan may have been removed.</summary>
        public static bool Can(ChangePart p, string value) { return p.Kind != ChangePart.Plan || PowerSettings.Plans().Exists(delegate(PowerPlan x) { return x.Id == value; }); }

        /// <summary>For hibernation „on” is as good as any file of it.</summary>
        public static bool Is(ChangePart p, string now, string value) { return p.Kind == ChangePart.Hibernation ? HibernationState.Is(now, value) : now == value; }

        /// <summary>Of p.Found, which was just read.</summary>
        public static Holds Compare(ChangePart p, out Exception trouble)
        {
            trouble = null;
            if (Is(p, p.Found, p.After)) return Holds.After;
            if (Is(p, p.Found, p.Before)) return Holds.Before;
            if (p.Kind != ChangePart.Hibernation || p.Found != HibernationState.On || !HibernationState.IsOn(p.Before)) return Holds.Other;
            trouble = new Refusal(Codes.Changed, "Hibernacja jest włączona, ale Windows nie podał, jaki ma teraz plik, więc nie wiadomo, czy jest taka jak przed zmianą.");
            return Holds.Unknown;
        }

        /// <summary>Of an interrupted change, when the value is neither the one before nor the one meant. Only read here: what is left to do waits for „Cofnij”, or for the start of the service when nobody has touched it since.</summary>
        public static Holds Settle(ChangePart p, bool undoing)
        {
            // The second change of the same thing never came, so what the first one has left is still there.
            if (!undoing) return p.Found == p.From ? Holds.Before : Holds.Other;
            // Hibernation is on again, and the next step would have been the kind of its file.
            return p.Kind == ChangePart.Hibernation && HibernationState.IsOn(p.Found) && HibernationState.IsOn(p.Before) ? Holds.Half : Holds.Other;
        }
    }
}
