// What Windows wrote down as the reason of a slow start, end, sleep or waking (Microsoft-Windows-Diagnostics-Performance).
// Pure (helper/tests/slow-cli): the number of the event says when and what, its values say who and for how long.
using System;

namespace RegulatedSpace
{
    public sealed class DelayEvent
    {
        public long At;
        public string Phase, Kind, Name, Path;
        public long? TotalMs, ExtraMs;

        /// <summary>Longer than this is a counter gone wrong, not a delay somebody waited for.</summary>
        const long LongestMs = 24L * 60 * 60 * 1000;

        /// <summary>The start of Windows is written down minutes later; its end only at the next start.</summary>
        const long Hour = 60L * 60 * 1000, StartWithin = 24 * Hour, OtherWithin = 365 * 24 * Hour;

        const string Cut = "… (Windows zapisał tylko początek nazwy)", Another = "Program innego konta Windowsa", Somebody = "Program z folderu konta, którego nie da się ustalić";

        /// <summary>null = not an event about one culprit (100, 200 and 300 sum up the whole).</summary>
        public static DelayEvent From(LogEvent e, OtherAccounts accounts)
        {
            DelayEvent d = new DelayEvent();
            d.Phase = e.Id > 100 && e.Id <= 110 ? "start" : e.Id > 200 && e.Id <= 210 ? "zamykanie" : e.Id > 300 && e.Id < 350 ? "usypianie" : e.Id >= 350 && e.Id < 400 ? "wybudzanie" : null;
            if (d.Phase == null) return null;
            d.Kind = KindOf(e.Id);
            // A part of Windows is there under an inner name, like SmssInit. The product of a file is no better: for every file of
            // Windows it is Windows.
            d.Name = Part(e.Id) ?? e.Text("FriendlyName") ?? e.Text("Name");
            if (d.Name == null) return null;
            // One driver may serve ten devices; only this one was slow.
            string device = e.Text("DeviceFriendlyName");
            if (device != null) d.Name += " (" + device + ")";
            d.Path = e.Text("Path");
            bool cut = d.Kind == "program" && BreaksOff(d.Path);
            Whose whose = accounts.Of(d.Path);
            if (whose == Whose.Open) whose = accounts.Of(e.Text("Name"));
            if (whose != Whose.Open)
            {
                d.Name = whose == Whose.Another ? Another : Somebody;
                d.Path = null;
            }
            else if (cut)
            {
                if (e.Text("FriendlyName") == null) d.Name += Cut;
                d.Path = null;
            }
            d.TotalMs = Time(e, "TotalTime");
            d.ExtraMs = Time(e, "DegradationTime");
            long start = e.Time("StartTime") ?? e.At;
            // Early in a start the clock may still be wrong.
            d.At = start > e.At + Hour || start < e.At - (d.Phase == "start" ? StartWithin : OtherWithin) ? e.At : start;
            return d;
        }

        /// <summary>Windows sometimes writes only the first letters of a path. A program always has an extension of three.</summary>
        static bool BreaksOff(string path)
        {
            if (path == null || path.IndexOf('\\') < 0) return false;
            string file = path.Substring(path.LastIndexOf('\\') + 1);
            int dot = file.LastIndexOf('.');
            return dot < 0 || file.Length - dot - 1 < 3;
        }

        static long? Time(LogEvent e, string name)
        {
            long? n = e.Number(name);
            return n == null || n < 0 || n > LongestMs ? null : n;
        }

        static string KindOf(int id)
        {
            switch (id)
            {
                case 101: case 201: case 301: return "program";
                case 102: case 302: case 351: return "sterownik";
                case 103: case 203: case 303: return "usluga";
                case 109: case 202: return "urzadzenie";
                default: return "inne";
            }
        }

        /// <summary>null = the event is about a file, not about a part of Windows.</summary>
        static string Part(int id)
        {
            switch (id)
            {
                case 104: return "Rozruch samego Windowsa";
                case 105: return "Wczytywanie plików potrzebnych do startu";
                case 106: return "Porządkowanie plików startu w tle";
                case 107: return "Zasady komputera ustawione przez administratora";
                case 108: return "Zasady konta ustawione przez administratora";
                case 110: return "Przygotowanie sesji (Session Manager)";
                case 304: return "Tworzenie pliku hibernacji";
                case 305: return "Zapis pamięci podręcznej na dysk";
                case 306: return "Przygotowanie obrazu do uśpienia";
                case 307: return "Przygotowanie ekranu logowania do uśpienia";
                case 308: return "Przygotowanie pamięci do uśpienia";
                case 309: case 310: return "Przygotowanie Windowsa do uśpienia";
                case 350: return "BIOS";
                case 352: return "Odczyt pliku hibernacji";
                default: return null;
            }
        }
    }
}
