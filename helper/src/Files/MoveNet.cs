// What is different when one side of a move is a shared folder of another computer (docs/kontrakty.md 10): what nobody takes
// from a server, when two ways lead to one place, and what the window says before the start. No call of Windows here.
using System;
using System.Collections.Generic;

namespace RegulatedSpace.Files
{
    public static class MoveNet
    {
        /// <summary>In the root of a disk with Windows, whoever serves it.</summary>
        static readonly string[] OfWindows = { "Windows", "Windows.old", "Program Files", "Program Files (x86)", "ProgramData", "Boot", "EFI", "Recovery", "PerfLogs", "Documents and Settings", "bootmgr", "bootmgr.efi", "BOOTNXT", "BOOTSECT.BAK", "pagefile.sys", "hiberfil.sys", "swapfile.sys" };

        static bool Listed(string name, string[] list)
        {
            foreach (string s in list) if (string.Equals(name, s, StringComparison.OrdinalIgnoreCase)) return true;
            return false;
        }

        /// <summary>`rest`: the path below the root of the network disk. `windows`: a Windows starts from that disk.</summary>
        public static string SourceReason(string rest, bool windows)
        {
            if (rest.Length == 0) return "To cały dysk sieciowy. Wybierz coś w środku.";
            string why = Common(rest, windows);
            if (why != null || !windows) return why;
            string[] parts = rest.Split('\\');
            if (!Listed(parts[0], new[] { "Users" })) return null;
            if (parts.Length <= 2) return "To cały folder konta Windowsa. Wybierz coś w środku.";
            return Listed(parts[2], new[] { "AppData" }) ? "To dane programów. Po przeniesieniu programy by ich nie znalazły." : null;
        }

        public static string TargetReason(string rest, bool windows)
        {
            string why = rest.Length == 0 ? null : Common(rest, windows);
            return why == null ? null : why + " Wybierz inne miejsce docelowe.";
        }

        static string Common(string rest, bool windows)
        {
            string[] parts = rest.Split('\\');
            if (parts[0].StartsWith("$", StringComparison.Ordinal) || Listed(parts[0], new[] { "System Volume Information" })) return "To folder systemowy („" + parts[0] + "”).";
            // A shared folder may begin above the root of a disk, so at any depth. One list for all: the quarantine and the window have it too.
            foreach (string p in parts) if (NetRules.OfServer(p)) return "To folder, który serwer prowadzi sam dla siebie („" + p + "”).";
            return windows && Listed(parts[0], OfWindows) ? "To folder Windowsa albo jego programów na tamtym komputerze." : null;
        }

        /// <summary>
        /// The places of this account as addresses in the network, for MoveRules: a folder „Dokumenty” that lies on a server is
        /// the same one under every letter. Those on disks of this computer are left out, and those that are a whole shared folder.
        /// </summary>
        public static MovePlaces OnNetwork(MovePlaces p, IEnumerable<string> known, Func<string, NetPlace> of)
        {
            MovePlaces r = new MovePlaces();
            r.Windows = p.Windows;
            r.ProgramData = p.ProgramData;
            r.Users = p.Users;
            r.Profile = p.Profile;
            r.ProgramFiles.AddRange(p.ProgramFiles);
            foreach (string k in known) Add(r.Known, k, of, true);
            foreach (string s in p.Synced) Add(r.Synced, s, of, false);
            Add(r.Programs, p.Programs, of);
            Add(r.Services, p.Services, of);
            Add(r.Running, p.Running, of);
            return r;
        }

        static void Add(List<string> to, string path, Func<string, NetPlace> of, bool whole)
        {
            NetPlace n = of(path);
            if (n != null && (whole || n.Rest.Length > 0)) to.Add(n.Unc);
        }

        static void Add(List<MovePlace> to, List<MovePlace> from, Func<string, NetPlace> of)
        {
            foreach (MovePlace m in from)
            {
                NetPlace n = of(m.Path);
                if (n != null && n.Rest.Length > 0) to.Add(new MovePlace(n.Unc, m.Name));
            }
        }

        /// <summary>What the journal of moves writes for the disk of a copy: the shared folder, whatever letter it has today.</summary>
        public static string VolumeOf(NetPlace p) { return p.Share.Length > 0 ? p.Share : p.Root; }

        /// <summary>null = a name can be looked for under this path; the rules of the guard of paths for a disk of this computer.</summary>
        public static string PathReason(string rest)
        {
            if (rest.Length > 32000) return "Ścieżka jest za długa.";
            foreach (char c in rest)
            {
                if (c == ':') return "Dodatkowe strumienie danych (plik:strumień) są niedozwolone.";
                if (c < 32 || c == '/' || c == '"' || c == '<' || c == '>' || c == '|' || c == '*' || c == '?') return "Ścieżka zawiera niedozwolony znak.";
            }
            if (rest.Length == 0) return null;
            foreach (string p in rest.Split('\\'))
            {
                if (p.Length == 0) return "Ścieżka ma pusty człon.";
                if (p == "." || p == "..") return "Ścieżka z „.” albo „..” jest niedozwolona.";
                if (p[p.Length - 1] == '.' || p[p.Length - 1] == ' ') return "Nazwa zakończona kropką albo spacją jest niedozwolona.";
            }
            return null;
        }

        // ------------------------------------------------------------ why the trial did not work

        /// <summary>The words of Windows about it, for the end of a sentence; they end with a full stop.</summary>
        public static string Said(string message) { return message.Length == 0 ? "" : " Odpowiedź serwera: " + message; }

        /// <summary>Why a file of the trial did not get another name. `message`: what Windows says of this error.</summary>
        public static string RenameReason(int error, string message)
        {
            const int denied = 5, writeProtected = 19, sharing = 32, locked = 33, deletePending = 303;
            const string named = "a kopia dostaje swoją nazwę dopiero po sprawdzeniu";
            switch (error)
            {
                case denied:
                case writeProtected: return "Serwer nie pozwala Twojemu kontu zmieniać nazw w tym folderze, " + named + ". Wybierz inne miejsce docelowe.";
                case sharing:
                case locked:
                case deletePending: return "Serwer nie zmienił nazwy pliku próbnego, bo coś w tym folderze jest teraz otwarte w innym programie. Spróbuj jeszcze raz za chwilę albo wybierz inne miejsce docelowe.";
                default: return "Serwer nie zmienił nazwy pliku próbnego, " + named + "." + Said(message) + " Wybierz inne miejsce docelowe.";
            }
        }

        /// <summary>The same of a name the server did not take.</summary>
        public static string NameReason(string name, int error, string message)
        {
            const int invalid = 123;
            return "Serwer nie przyjmuje takiej nazwy: „" + name + "”." + (error == invalid ? "" : Said(message));
        }

        // ------------------------------------------------------------ one place by two ways

        /// <summary>
        /// Whether these can be one folder. A number from a server proves nothing: two computers set up from one copy of a disk
        /// have the same ones, with the same dates. A server that gives none leaves every pair possible.
        /// </summary>
        public static bool MayBeOne(ItemFacts a, ItemFacts b)
        {
            return a.Reference == 0 || b.Reference == 0 || (a.Reference == b.Reference && a.Created == b.Created);
        }

        /// <summary>Two ways into one shared folder. A letter may stand for a folder deep in it, and it is still the same disk.</summary>
        public static bool OneShare(NetPlace a, NetPlace b)
        {
            return a.SameRoot(b) || (a.Share.Length > 0 && string.Equals(a.Share, b.Share, StringComparison.OrdinalIgnoreCase));
        }

        /// <summary>
        /// null = Windows talks with the server itself. `told`: it says anything of the way there; `offline`: it shows its own copy;
        /// `smb`: it is the one that does the talking. A copy has to reach the server while this program looks; for an original it
        /// is enough that it is not an old copy.
        /// </summary>
        public static string DoubtReason(bool told, bool offline, bool smb, bool copy, string whyOffline)
        {
            if (told && offline) return whyOffline;
            if (told && (smb || !copy)) return null;
            return copy
                ? "Ten dysk sieciowy pokazuje inny program, a nie Windows (tak działają na przykład dyski z chmury). Kopia mogłaby zostać tylko na tym komputerze i nie dotrzeć na serwer, a stąd tego nie widać. Wybierz inne miejsce docelowe."
                : "Windows nie wie, czy to, co pokazuje ten dysk sieciowy, jest prosto z serwera, czy ze starej kopii na tym komputerze. Kopia mogłaby być nieaktualna, więc nic nie zostało przeniesione.";
        }

        public const string MaybeLinks = "Ten serwer nie mówi, gdzie naprawdę leżą jego foldery, więc nie wiadomo, czy w środku są skróty do innych miejsc. Program skopiowałby to, do czego prowadzą, jak zwykłą zawartość.";
        public const string Opened = "Data ostatniego otwarcia folderów może się zmienić na dzisiejszą, i w kopii, i na serwerze. Pozostałe daty zostają.";
        public const string OnlyRead = "Twoje konto może z tego dysku sieciowego tylko czytać. Po skopiowaniu oryginał musiałby tam zostać, więc nic nie zostało przeniesione. Zwykłą kopię zrobisz w Eksploratorze.";
        public const string NoRoot = "Oryginał idzie po skopiowaniu do kwarantanny w głównym folderze tego dysku sieciowego, a Twoje konto nie może tam tworzyć folderów. Nic nie zostało przeniesione.";
        public const string TooLong = "Dysk serwera nie przyjmuje plików od 4 GB (tak jest w formacie FAT32), a ten jest dłuższy.";
        public const string Itself = "Miejsce docelowe leży w tym, co chcesz przenieść, więc kopia trafiłaby do samej siebie. Wybierz inne miejsce.";
        public const string SameDisk = "To ten sam dysk. Przeniesienie nie zwolniłoby na nim miejsca.";

        /// <summary>
        /// `from`: every folder from the root of its network disk down to the thing; `to`: the same down to the chosen folder.
        /// `reaches(f, t)`: what this program has just put into
        /// the chosen folder is seen from `from[f]` too, by the rest of the way below `to[t]`. Only that is a proof.
        /// </summary>
        public static string SameReason(IList<ItemFacts> from, IList<ItemFacts> to, Func<int, int, bool> reaches)
        {
            int thing = from.Count - 1;
            for (int f = thing; f >= 0; f--)
                for (int t = 0; t < to.Count; t++)
                {
                    // Two roots, or a root inside of the other disk; two folders further down say nothing their roots do not.
                    if (f != thing && f != 0 && t != 0) continue;
                    if (!from[f].Folder || !MayBeOne(from[f], to[t]) || !reaches(f, t)) continue;
                    return f == thing ? Itself : SameDisk;
                }
            return null;
        }

        // ------------------------------------------------------------ what to know before the start

        const long Second = 10000000;
        /// <summary>The moment the attempt gives to a date: an odd second and a tail in which every rounding shows.</summary>
        public const long TrialDate = 130000000019876543;

        public const long TenMilliseconds = 100000;

        /// <summary>
        /// Whether the numbers of files last as long as a move does. FAT and exFAT have none: Windows makes them out of the place
        /// of a file, and a small network disk gives a new one once it has forgotten the file. Such a server may well call its
        /// disk „NTFS”, but its dates of writing are rounded to ten milliseconds or more.
        /// </summary>
        public static bool Lasting(long written)
        {
            return written != MoveLimits.Own && written < TenMilliseconds;
        }

        /// <summary>How exact the server keeps a date, from what came back for TrialDate; further than two seconds = it put its own there.</summary>
        public static long StepOf(long given, long back)
        {
            long off = Math.Abs(given - back);
            foreach (long step in new long[] { 0, 10, 10000, 100000, 2 * Second }) if (off <= step) return step;
            return MoveLimits.Own;
        }

        static string And(List<string> words)
        {
            if (words.Count == 1) return words[0];
            return string.Join(", ", words.GetRange(0, words.Count - 1).ToArray()) + " i " + words[words.Count - 1];
        }

        /// <summary>The marks a person can see in Explorer and the server does not keep.</summary>
        static List<string> Marks(uint kept)
        {
            List<string> marks = new List<string>();
            if ((kept & ItemFacts.ReadOnly) == 0) marks.Add("„tylko do odczytu”");
            if ((kept & ItemFacts.Hidden) == 0) marks.Add("„ukryty”");
            if ((kept & ItemFacts.SystemFile) == 0) marks.Add("„systemowy”");
            return marks;
        }

        /// <summary>For the window, about a server that is to get the copy. `attributes`: of the thing itself, a folder or a file.</summary>
        public static List<string> TargetNotes(MoveLimits l, uint attributes, bool space, bool sameDisk)
        {
            bool folder = (attributes & ItemFacts.Directory) != 0;
            List<string> notes = new List<string>();
            if (sameDisk) notes.Add("Oba miejsca wyglądają na ten sam dysk serwera. Jeśli tak jest, przeniesienie nie zwolni na nim miejsca.");
            notes.Add("O tym, kto otworzy te pliki na nowym miejscu, decyduje serwer. Prawa dostępu z tego komputera tam nie przechodzą.");
            if (!l.Streams) notes.Add("Serwer nie przechowuje dodatkowych danych dołączonych do plików (strumieni). Znacznik „pobrane z internetu” zniknie, a jeśli jakiś plik ma w nich coś więcej, nic nie zostanie przeniesione.");
            List<string> lost = new List<string>();
            if (l.Created == MoveLimits.Own) lost.Add("utworzenia");
            if (l.Written == MoveLimits.Own) lost.Add("zmiany");
            if (l.Accessed == MoveLimits.Own) lost.Add("ostatniego otwarcia");
            if (lost.Count > 0) notes.Add("Serwer nie zachowa daty " + And(lost) + ". W tych miejscach wpisze własną.");
            if ((l.Created != MoveLimits.Own && l.Created >= Second) || (l.Written != MoveLimits.Own && l.Written >= Second)) notes.Add("Serwer zaokrągla daty plików, więc daty kopii mogą się różnić od dat oryginału o 1–2 sekundy.");
            List<string> marks = Marks(l.Attributes), ofFolders = folder ? Marks(l.OfFolders) : new List<string>();
            bool same = folder && string.Join(" ", marks.ToArray()) == string.Join(" ", ofFolders.ToArray());
            if (marks.Count > 0) notes.Add("Serwer nie zachowa oznaczeń plików" + (same ? " i folderów: " : ": ") + And(marks) + ".");
            if (ofFolders.Count > 0 && !same) notes.Add("Serwer nie zachowa oznaczeń folderów: " + And(ofFolders) + ".");
            if (!l.Links && folder) notes.Add("Jeśli jakiś plik ma w tym folderze kilka nazw, na serwerze każda z nich będzie osobnym plikiem i kopia zajmie więcej miejsca.");
            if (!l.Sparse && (folder || (attributes & ItemFacts.Sparse) != 0)) notes.Add("Serwer nie umie pomijać pustych miejsc w plikach, więc pliki, które tutaj oszczędzają na nich miejsce, zajmą tam pełny rozmiar.");
            if (!l.LetterCase && folder) notes.Add("Jeśli jakiś folder rozróżnia wielkie i małe litery w nazwach (ustawia to głównie podsystem Linuksa), na serwerze przestanie.");
            if (l.Largest != long.MaxValue && folder) notes.Add("Dysk serwera nie przyjmuje plików od 4 GB. Jeśli taki jest w środku, nic nie zostanie przeniesione.");
            if (l.Unpacks && (attributes & ItemFacts.Compressed) != 0) notes.Add("Windows trzyma to tutaj skompresowane, a serwer tego nie umie, więc kopia zajmie na nim więcej miejsca.");
            if (!space) notes.Add("Serwer nie podaje, ile ma wolnego miejsca. Jeśli go zabraknie, przenoszenie się nie uda, a oryginał zostanie na swoim miejscu.");
            return notes;
        }

        public const string RightsOfFolder = "Pliki dostaną prawa dostępu nowego folderu, a nie te z serwera.";
    }
}
