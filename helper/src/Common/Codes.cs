// The codes of the protocol (docs/kontrakty.md 3) and the exit codes of the programs that ask for Windows' consent: the
// agent cannot read the output of an elevated program, so its exit code is the whole answer, turned into a sentence here.
using System;

namespace RegulatedSpace
{
    public static class Codes
    {
        public const string Unknown = "nieznane";
        public const string Argument = "argument";
        public const string Refused = "odmowa";
        public const string RefusedTest = "odmowa-test";
        public const string Busy = "zajete";
        public const string Missing = "brak";
        public const string Consent = "zgoda";
        public const string Failed = "blad";
        /// <summary>A protected program: the sentence says what stops working, and the command waits for `ack`.</summary>
        public const string Warning = "ostrzezenie";
        /// <summary>The thing is no longer as this program left it, or as the scan or the ticket says, so nothing was touched.</summary>
        public const string Changed = "zmienione";
        /// <summary>A tool of Windows is still at work, so there is no result yet.</summary>
        public const string Working = "trwa";
    }

    /// <summary>A refusal with a code and a sentence the window may show.</summary>
    public class Refusal : Exception
    {
        public readonly string Code;

        public Refusal(string code, string message) : base(message)
        {
            Code = code;
        }
    }

    public static class ExitCode
    {
        public const int Ok = 0;
        public const int Unexpected = 1;
        public const int NotElevated = 10;
        public const int Arguments = 11;

        public const int NoOwner = 12;
        public const int DataFolder = 13;
        public const int ProgramFolder = 14;
        public const int ServiceStop = 15;
        public const int Replace = 16;
        public const int ServiceCreate = 17;
        public const int Trial = 18;
        public const int Quarantine = 19;
        public const int Leftovers = 20;
        public const int AlreadyRunning = 21;
        public const int TestRoot = 22;
        public const int Undo = 23;
        public const int LeftoversKept = 24;
        /// <summary>The helper is gone, its journal stays, and nobody can say how many changes are in force.</summary>
        public const int KeptUnknown = 25;
        public const int NewerInstalled = 26;
        /// <summary>A variable that loads foreign code into .NET came in while the consent window waited (AccountTraps).</summary>
        public const int Trapped = 27;
        /// <summary>The helper is gone, and Windows did not let go of the task that measures a start (BootRunTask).</summary>
        public const int TaskLeft = 28;
        public const int TaskLeftKept = 29;

        public const int NoTicket = 30;
        public const int Expired = 31;
        public const int OtherSummary = 32;
        public const int UnknownKind = 33;
        public const int NotFromService = 34;
        public const int OtherVersion = 35;
        public const int ChangedMeanwhile = 36;
        public const int NotAllowed = 37;
        public const int ServiceChange = 38;
        public const int ServiceRuns = 39;

        /// <summary>The service's own exit codes (ERROR_SERVICE_SPECIFIC_ERROR).</summary>
        public const int ServiceFolder = 40;
        public const int ServiceConfig = 41;
        public const int ServicePipe = 42;
        public const int NoSpace = 43;

        /// <summary>As LeftoversKept and TaskLeftKept, only that nobody can say whether any change is in force.</summary>
        public const int LeftoversUnknown = 44;
        public const int TaskLeftUnknown = 45;

        public const int OtherAccount = 60;
        public const int BinChanged = 61;
        public const int NoTool = 62;
        public const int ToolFailed = 63;
        public const int NotAll = 64;
        public const int NothingToClean = 65;
        public const int OldWindowsNew = 66;
        public const int SelectionLeft = 67;
        public const int StillWorking = 68;
        public const int ToolBusy = 69;

        public const int ProcessGone = 70;
        public const int ProcessRefused = 71;
        public const int ProcessLeft = 72;
        public const int ChangeBusy = 73;
        /// <summary>„Windows.old” lies also on another disk: this + the number of its letter, because the window has to name it.</summary>
        const int OldWindowsAlso = 100;
        /// <summary>The helper is gone and its journal stays: Kept + the number of changes in force.</summary>
        public const int Kept = 1000;
        const int MostKept = 999;

        public static int WithKept(int changes) { return Kept + Math.Min(changes, MostKept); }

        public static int OldWindowsOn(string letter) { return OldWindowsAlso + (letter[0] - 'A'); }

        /// <summary>−1 = another code.</summary>
        public static int KeptChanges(int code) { return code >= Kept && code <= Kept + MostKept ? code - Kept : -1; }

        /// <summary>How a removal ended. `files`, `task`: something of them stayed; `changes`: as in SetupNotes.Changes.</summary>
        public static int Removed(bool task, bool files, int changes)
        {
            if (task) return changes == 0 ? TaskLeft : changes > 0 ? TaskLeftKept : TaskLeftUnknown;
            if (files) return changes == 0 ? Leftovers : changes > 0 ? LeftoversKept : LeftoversUnknown;
            return changes == 0 ? Ok : changes > 0 ? WithKept(changes) : KeptUnknown;
        }

        const string LeftFiles = "Pomocnik jest odinstalowany, ale część jego plików była zajęta i została na dysku.";
        const string AlsoKept = " Zmiany w ustawieniach Windowsa, które wprowadził, też zostają: cofniesz je po ponownej instalacji pomocnika.";
        const string AlsoUnknown = " Część zmian w ustawieniach Windowsa też mogła zostać w mocy, ale ich zapisu nie da się odczytać.";
        const string LeftTask = "Pomocnik jest odinstalowany, ale nie wszystko dało się usunąć: w Harmonogramie zadań Windowsa, w folderze „" + Names.Folder + "”, zostało zadanie „Pomiar startu”. Usuń je tam. Inaczej Windows usunie je sam, najpóźniej 30 dni po zamówieniu pomiaru.";

        public static string Text(int code)
        {
            if (KeptChanges(code) >= 0) return "Pomocnik jest odinstalowany. Zmiany w ustawieniach Windowsa, które wprowadził, zostają: cofniesz je po ponownej instalacji pomocnika.";
            if (code >= OldWindowsAlso && code < OldWindowsAlso + 26)
                return "Folder „Windows.old” jest także na dysku " + (char)('A' + code - OldWindowsAlso) + ":, a narzędzie Windowsa usunęłoby oba. Nic nie zostało usunięte. Zmień nazwę tamtego folderu albo usuń go w Eksploratorze i spróbuj jeszcze raz.";
            switch (code)
            {
                case Ok: return "Gotowe.";
                case NotElevated: return "Ten program działa tylko za zgodą Windowsa (konto administratora). Nic nie zostało zmienione.";
                case Arguments: return "Nieznane polecenie. Nic nie zostało zmienione.";
                case NoOwner: return "Nie udało się ustalić, które konto Windowsa instaluje pomocnika. Nic nie zostało zmienione.";
                case DataFolder: return "Folder pomocnika w ProgramData jest zajęty przez inny program. Zamknij go albo uruchom komputer ponownie i spróbuj jeszcze raz.";
                case ProgramFolder: return "Nie udało się przygotować folderu pomocnika w Program Files.";
                case ServiceStop: return "Poprzednia wersja pomocnika nie dała się zatrzymać. Uruchom komputer ponownie i spróbuj jeszcze raz.";
                case Replace: return "Nie udało się podmienić plików pomocnika, bo są używane. Poprzednia wersja działa dalej.";
                case ServiceCreate: return "Windows nie pozwolił utworzyć usługi pomocnika.";
                case Trial: return "Nowy pomocnik nie uruchomił się, więc wszystko jest jak przed instalacją. Sprawdź, czy nie zablokował go antywirus.";
                case Undo: return "Nowy pomocnik nie uruchomił się, a poprzedniego nie udało się przywrócić. Pomocnika teraz nie ma, zainstaluj go jeszcze raz.";
                case Quarantine: return "W kwarantannie coś leży albo nie da się tego sprawdzić na którymś dysku. Pomocnik zostaje: najpierw przywróć albo usuń trwale to, co w niej leży.";
                case Leftovers: return LeftFiles;
                case LeftoversKept: return LeftFiles + AlsoKept;
                case LeftoversUnknown: return LeftFiles + AlsoUnknown;
                case KeptUnknown: return "Pomocnik jest odinstalowany. Część zmian w ustawieniach Windowsa mogła zostać w mocy, ale ich zapisu nie da się odczytać.";
                case TaskLeft: return LeftTask;
                case TaskLeftKept: return LeftTask + AlsoKept;
                case TaskLeftUnknown: return LeftTask + AlsoUnknown;
                case NewerInstalled: return "Na tym komputerze jest już nowszy pomocnik, więc ten go nie zastąpi. Nic nie zostało zmienione. Zaktualizuj program na tym koncie i spróbuj jeszcze raz.";
                case Trapped: return "Pomocnik niczego nie zmienił, bo gdy czekało okno zgody, na koncie pojawiła się zmienna środowiskowa, która wstrzykuje obcy kod do programów .NET. Program, który ją dodał, mógł już dostać uprawnienia administratora. Sprawdź komputer antywirusem.";
                case AlreadyRunning: return "Instalacja pomocnika już trwa.";
                case TestRoot: return "Miejsce testu nie jest zwykłym folderem na stałym dysku NTFS.";
                case NoTicket: return "Nie ma takiej operacji albo została już wykonana.";
                case Expired: return "Od przygotowania operacji minęło ponad 10 minut. Zacznij ją jeszcze raz.";
                case OtherSummary: return "Opis w oknie zgody nie zgadza się z przygotowaną operacją. Nic nie zostało zmienione.";
                case UnknownKind: return "Nieznany rodzaj operacji. Nic nie zostało zmienione.";
                case NotFromService: return "Operacja nie pochodzi od usługi RegulatedSpace. Nic nie zostało zmienione.";
                case OtherVersion: return "Pomocnik jest w połowie aktualizacji. Zainstaluj go jeszcze raz.";
                case ChangedMeanwhile: return "Ustawienie zmieniło się od przygotowania operacji. Nic nie zostało zmienione.";
                case NotAllowed: return "Tej usługi program nie zmienia. Nic nie zostało zmienione.";
                case ServiceChange: return "Windows nie pozwolił zmienić ustawień tej usługi. Zostały takie, jakie były.";
                case ServiceRuns: return "Usługa nadal działa: nie zatrzymała się w 30 sekund albo jej program na to nie pozwala.";
                case ProcessGone: return "Ten proces już się zakończył.";
                case ProcessRefused: return "Tego procesu program nie kończy. Nic się nie zmieniło.";
                case ChangeBusy: return "Trwa inna zmiana. Nic nie zostało zmienione. Spróbuj za chwilę.";
                case ProcessLeft: return "Windows nie zakończył tego procesu.";
                case ServiceFolder: return "Folder pomocnika w ProgramData ma zmienione uprawnienia. Zainstaluj pomocnika jeszcze raz.";
                case ServiceConfig: return "Ustawienia pomocnika są nieczytelne. Zainstaluj pomocnika jeszcze raz.";
                case ServicePipe: return "Inny program zajął połączenie pomocnika. Uruchom komputer ponownie; jeśli to się powtórzy, sprawdź komputer antywirusem.";
                case OtherAccount: return "Zgody udzieliło inne konto Windowsa, więc opróżniłby się jego Kosz. Nic nie zostało usunięte. Opróżnij Kosz na pulpicie.";
                case BinChanged: return "Od skanu do Kosza trafiły nowe rzeczy, których nie ma na liście. Nic nie zostało usunięte. Przeskanuj dysk jeszcze raz.";
                case StillWorking: return "Windows nadal sprząta w tle. Ile zostało, zobaczysz po następnym skanie.";
                case ToolBusy: return "Oczyszczanie dysku już działa, a Windows nie uruchomi drugiego. Poczekaj, aż skończy, albo zamknij jego okno i spróbuj jeszcze raz.";
                case NoTool: return "Ten Windows nie ma narzędzia „Oczyszczanie dysku”. Usuń poprzedniego Windowsa w Ustawieniach: System → Pamięć → Pliki tymczasowe.";
                case ToolFailed: return "Narzędzie Windowsa zgłosiło błąd i mogło nie dokończyć sprzątania. Uruchom komputer ponownie i spróbuj jeszcze raz.";
                case NotAll: return "Windows nie usunął wszystkiego. Reszta została na swoim miejscu, a nowy skan pokaże, ile jej jest.";
                case NothingToClean: return "Na dysku z Windowsem nie ma już poprzedniego Windowsa.";
                case OldWindowsNew: return "Folder „Windows.old” powstał dopiero po skanie, więc na ekranie był inny. Nic nie zostało usunięte. Przeskanuj dysk jeszcze raz.";
                case SelectionLeft: return "Po przerwanym sprzątaniu został w Windowsie jego wybór i nie dał się usunąć. Nic nie zostało usunięte. Uruchom komputer ponownie i spróbuj jeszcze raz.";
                case NoSpace: return "Na dysku z Windowsem nie ma ani trochę miejsca, więc pomocnik nie może ruszyć. Zwolnij kilka megabajtów i spróbuj jeszcze raz.";
                default: return QuarantineExit.Text(code) ?? "Program pomocnika zakończył się błędem (kod " + code.ToString(System.Globalization.CultureInfo.InvariantCulture) + ").";
            }
        }

        public static string ProtocolCode(int code)
        {
            if (code >= OldWindowsAlso && code < OldWindowsAlso + 26) return Codes.Refused;
            switch (code)
            {
                case NoTicket:
                case ProcessGone:
                case NoTool:
                case NothingToClean: return Codes.Missing;
                case ChangedMeanwhile: return Codes.Changed;
                case OtherAccount:
                case BinChanged:
                case OldWindowsNew:
                case NotAllowed:
                case ProcessRefused:
                case Expired:
                case OtherSummary:
                case UnknownKind:
                case NotFromService:
                case NotElevated:
                case NewerInstalled:
                case Trapped:
                case Quarantine: return Codes.Refused;
                case Arguments: return Codes.Argument;
                case ToolBusy:
                case ChangeBusy:
                case AlreadyRunning: return Codes.Busy;
                case StillWorking: return Codes.Working;
                default: return QuarantineExit.ProtocolCode(code) ?? Codes.Failed;
            }
        }
    }

    /// <summary>A failure of rs-setup or rs-admin that ends the program with this exit code.</summary>
    public class Stop : Exception
    {
        public readonly int Code;

        public Stop(int code, string detail) : base(detail)
        {
            Code = code;
        }
    }
}
