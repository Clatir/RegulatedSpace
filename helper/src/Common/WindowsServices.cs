// The services of Windows the program may change (D20, docs/uslugi-windowsa.md). The owner approves each one (these eight: D56); one
// that waits is shown with its effect and its change is refused. Never here: updates, security, firewall, network, sound, SSH.
using System;

namespace RegulatedSpace
{
    public sealed class WindowsService
    {
        public readonly string Key, Start, Effect;
        public readonly bool Approved;

        WindowsService(string key, string start, string effect, bool approved)
        {
            Key = key;
            Start = start;
            Effect = effect;
            Approved = approved;
        }

        public static readonly WindowsService[] All =
        {
            new WindowsService("SysMain", "manual", "Często używane programy mogą otwierać się wolniej. Windows przestanie też zapisywać, kiedy ostatnio używano programów, więc RegulatedSpace będzie wiedzieć o tym mniej.", true),
            new WindowsService("WSearch", "delayed", "Wyszukiwanie ruszy kilka minut po starcie. Do tego czasu znajdzie mniej.", true),
            new WindowsService("DiagTrack", "manual", "Dopóki coś jej nie uruchomi, Windows nie wysyła danych diagnostycznych. Funkcje, które od nich zależą, mogą nie działać.", true),
            new WindowsService("MapsBroker", "manual", "Aplikacje z mapami pobranymi do użycia bez internetu mogą ich nie pokazać.", true),
            new WindowsService("PcaSvc", "manual", "Windows nie zaproponuje ustawień zgodności dla starych programów.", true),
            new WindowsService("TrkWks", "manual", "Skrót do przeniesionego pliku może go nie znaleźć.", true),
            new WindowsService("stisvc", "manual", "Skanowanie może wymagać ręcznego uruchomienia usługi.", true),
            new WindowsService("Spooler", "manual", "Do czasu uruchomienia usługi nie da się drukować, także do PDF.", true)
        };

        public static WindowsService Find(string key)
        {
            foreach (WindowsService s in All) if (string.Equals(s.Key, key, StringComparison.OrdinalIgnoreCase)) return s;
            return null;
        }
    }
}
