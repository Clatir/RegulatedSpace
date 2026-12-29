// What the journal remembers of hibernation, and the way from one state to another. No Windows here: Hibernation.cs asks and
// tells it.
using System;
using System.Collections.Generic;
using System.Globalization;

namespace RegulatedSpace
{
    /// <summary>
    /// Written as „wyl”, or „wl rodzaj=2 rozmiar=0”: which kind of file Windows keeps and what part of the memory it is made
    /// for in percent (0 = as Windows likes). Both go back with „Cofnij”.
    /// </summary>
    public static class HibernationState
    {
        public const string Off = "wyl";
        /// <summary>On, with whatever file Windows makes. Read back it means that Windows does not say which one.</summary>
        public const string On = "wl";
        /// <summary>The first is only for the fast startup, the second also for hibernation itself.</summary>
        public const int Reduced = 1, Full = 2;

        public static bool IsOn(string state) { return state != null && (state == On || state.StartsWith(On + " ", StringComparison.Ordinal)); }

        /// <summary>Whether `now` is what was meant by `value`: „on” is any file of it.</summary>
        public static bool Is(string now, string value) { return now == value || (value == On && IsOn(now)); }

        /// <summary>null = it cannot be remembered, because Windows does not say which file it is.</summary>
        public static string Text(bool file, int type, int percent)
        {
            if (!file) return Off;
            if ((type != Reduced && type != Full) || percent < 0 || percent > 100) return null;
            return On + " rodzaj=" + type.ToString(CultureInfo.InvariantCulture) + " rozmiar=" + percent.ToString(CultureInfo.InvariantCulture);
        }

        static int Part(string state, string name)
        {
            foreach (string p in state.Split(' '))
            {
                int n;
                if (p.StartsWith(name + "=", StringComparison.Ordinal) && int.TryParse(p.Substring(name.Length + 1), NumberStyles.None, CultureInfo.InvariantCulture, out n)) return n;
            }
            throw new FormatException("stan hibernacji: " + state);
        }

        /// <summary>
        /// What is left to do from `now` to `wanted`, one after another; the state is to be read again after each. Windows keeps
        /// the kind and the size while hibernation is off, so mostly the first step is the only one.
        /// </summary>
        public static List<string> Steps(string now, string wanted)
        {
            List<string> all = new List<string>();
            if (Is(now, wanted)) return all;
            if (!IsOn(wanted)) { all.Add("off"); return all; }
            if (!IsOn(now)) { all.Add("on"); return all; }
            int type = Part(wanted, "rodzaj"), percent = Part(wanted, "rozmiar");
            // A size of its own always means the full file, and the small one is only made without it.
            // „on” alone: nothing is known of the file it has now, so both are set anew.
            if (now == On || Part(now, "rozmiar") != percent || (percent != 0 && type == Full)) all.Add("size " + percent.ToString(CultureInfo.InvariantCulture));
            if (percent == 0 || type == Reduced) all.Add(type == Reduced ? "type reduced" : "type full");
            return all;
        }
    }
}
