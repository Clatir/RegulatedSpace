// The services of Windows the program may change (D20, docs/uslugi-windowsa.md). The owner approves each one; until then
// the window shows it with its effect and the change is refused. Never here: updates, security, firewall, network, sound, SSH.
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
            new WindowsService("SysMain", "manual", "Windows przestanie wczytywać programy z wyprzedzeniem. Często używane mogą otwierać się wolniej.", false),
            new WindowsService("WSearch", "delayed", "Wyszukiwanie ruszy kilka minut po starcie. Do tego czasu znajdzie mniej.", false),
            new WindowsService("DiagTrack", "manual", "Windows nie wyśle danych diagnostycznych. Funkcje, które od nich zależą, mogą nie działać.", false),
            new WindowsService("MapsBroker", "manual", "Aplikacje z mapami pobranymi do użycia bez internetu mogą ich nie pokazać.", false),
            new WindowsService("PcaSvc", "manual", "Windows nie zaproponuje ustawień zgodności dla starych programów.", false),
            new WindowsService("TrkWks", "manual", "Skrót do przeniesionego pliku może go nie znaleźć.", false),
            new WindowsService("stisvc", "manual", "Skanowanie może wymagać ręcznego uruchomienia usługi.", false),
            new WindowsService("Spooler", "manual", "Do czasu uruchomienia usługi nie da się drukować, także do PDF.", false)
        };

        public static WindowsService Find(string key)
        {
            foreach (WindowsService s in All) if (string.Equals(s.Key, key, StringComparison.OrdinalIgnoreCase)) return s;
            return null;
        }
    }
}
