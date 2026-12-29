// One place of a change in the system: what is there now, putting the new value and putting the old one back. Every write
// first looks whether the place still holds what the journal says.
using System;
using Microsoft.Win32.SafeHandles;

namespace RegulatedSpace
{
    /// <summary>Whose value is there now.</summary>
    public enum Holds
    {
        After, Before, Other, Unknown,
        /// <summary>„Cofnij” has begun here and is not at its end.</summary>
        Half
    }

    public static class Parts
    {
        public static string Now(ChangePart p, string account)
        {
            switch (p.Kind)
            {
                case ChangePart.Value: return RawKey.Get(p.Place, account, p.Key, p.Name);
                case ChangePart.Service: return ServiceSettings.Now(p.Key);
                case ChangePart.Plan:
                case ChangePart.Mode:
                case ChangePart.Hibernation:
                case ChangePart.Wake: return SystemParts.Now(p);
                default: return Scheduler.Xml(p.Key);
            }
        }

        /// <summary>To the byte. Unknown: it cannot be read just now, `trouble` says why.</summary>
        public static Holds Compare(ChangePart p, string account, out Exception trouble)
        {
            trouble = null;
            string now;
            try { now = Now(p, account); }
            // One broken task or one closed key must not hide the other changes. Not to the log from here: this may run as the
            // client, who cannot write there.
            catch (Exception e)
            {
                trouble = e;
                return Holds.Unknown;
            }
            p.Found = now;
            if (SystemParts.Has(p)) return SystemParts.Compare(p, out trouble);
            return now == p.After ? Holds.After : now == p.Before ? Holds.Before : Holds.Other;
        }

        /// <summary>For the user: what could not be read.</summary>
        public static string Sentence(ChangePart p, Exception trouble)
        {
            if (trouble is Refusal) return trouble.Message;
            if (SystemParts.Has(p)) return "Windows nie odczytał tego ustawienia, więc nie wiadomo, czy ta zmiana jest jeszcze w mocy.";
            string what = p.Kind == ChangePart.Value ? "klucza rejestru „" + p.Key + "”" : p.Kind == ChangePart.Service ? "ustawień usługi „" + p.Key + "”" : "zadania „" + p.Key + "”";
            return "Windows nie odczytał " + what + ", więc nie wiadomo, czy ta zmiana jest jeszcze w mocy.";
        }

        /// <summary>
        /// For an interrupted change: Windows writes tasks and services in its own words, so the journal knows only what was
        /// meant. What is found becomes the value the change has left.
        /// </summary>
        public static Holds Settle(ChangePart p, string account, bool undoing, out Exception trouble)
        {
            Holds h = Compare(p, account, out trouble);
            if (h == Holds.Other && SystemParts.Has(p)) return SystemParts.Settle(p, undoing);
            if (h != Holds.Other || p.Kind == ChangePart.Value) return h;
            string now = Now(p, account);
            if (now == null) return Holds.Other;
            bool done = p.Kind == ChangePart.Task || (p.Kind == ChangePart.Switch ? !Scheduler.Enabled(p.Key) : ServiceSettings.Same(now, p.After));
            if (done)
            {
                p.After = now;
                return Holds.After;
            }
            return p.Kind == ChangePart.Switch || ServiceSettings.Same(now, p.Before) ? Holds.Before : Holds.Other;
        }

        static Refusal Moved() { return new Refusal(Codes.Changed, "To ustawienie właśnie zmienił ktoś inny. Program niczego nie ruszył."); }

        static void Value(ChangePart p, string account, string from, string to)
        {
            using (SafeRegistryHandle k = RawKey.Open(p.Place, account, p.Key, RawKey.Write, to != null))
            {
                if (k == null) throw Moved();
                if (RawKey.Get(k, p.Name) != from) throw Moved();
                RawKey.Set(k, p.Name, to);
            }
        }

        /// <summary>Makes the change; After becomes what is really there.</summary>
        public static void Do(ChangePart p, string account)
        {
            if (p.Kind == ChangePart.Value) { Value(p, account, p.Before, p.After); return; }
            if (Now(p, account) != (p.From ?? p.Before)) throw Moved();
            // What was meant stays: Put has looked whether it is there.
            if (SystemParts.Has(p)) { SystemParts.Put(p, p.After); return; }
            if (p.Kind == ChangePart.Task) Scheduler.Make(p.Key, p.After, p.Place == RawKey.Machine ? null : account);
            else if (p.Kind == ChangePart.Switch) Scheduler.Switch(p.Key, false);
            else ServiceSettings.Put(p.Key, p.After);
            p.After = Now(p, account);
        }

        public static void Undo(ChangePart p, string account, Action<string> left = null)
        {
            if (p.Kind == ChangePart.Value) { Value(p, account, p.After, p.Before); return; }
            string now = Now(p, account);
            if (SystemParts.Has(p) ? !SystemParts.Is(p, now, p.After) : now != p.After) throw Moved();
            if (SystemParts.Has(p)) SystemParts.Put(p, p.From ?? p.Before, left);
            else if (p.Kind == ChangePart.Task) Scheduler.Remove(p.Key);
            else if (p.Kind == ChangePart.Switch) Scheduler.Switch(p.Key, true);
            else ServiceSettings.Put(p.Key, p.Before);
        }
    }

    /// <summary>A test build ends here as if the power went out: between the journal and the system.</summary>
    public static class Breaks
    {
#if RS_TEST
        public static string At;
#endif
        /// <summary>As if Windows had said no after it did what it was asked.</summary>
        [System.Diagnostics.Conditional("RS_TEST")]
        public static void Refuse(string place)
        {
#if RS_TEST
            if (At == "refuse-" + place) throw new Refusal(Codes.Failed, "Windows nie przyjął zmiany.");
#endif
        }

        [System.Diagnostics.Conditional("RS_TEST")]
        public static void Here(string place)
        {
#if RS_TEST
            if (At == place) System.Diagnostics.Process.GetCurrentProcess().Kill();
#endif
        }
    }
}
