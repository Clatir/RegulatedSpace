// What „Przenieś” does not take and where it does not put anything (docs/kontrakty.md 9): only the user's own files move,
// because a program or Windows would not find its own. Decided from the full name read back from the open file and from
// facts about this computer; no call of Windows here.
using System;
using System.Collections.Generic;

namespace RegulatedSpace.Files
{
    public sealed class MovePlace
    {
        public readonly string Path, Name;

        public MovePlace(string path, string name)
        {
            Path = path.TrimEnd('\\');
            Name = name;
        }
    }

    /// <summary>What is known about this computer. Every path is full, without a backslash at the end.</summary>
    public sealed class MovePlaces
    {
        public string Windows, ProgramData, Users, Profile;
        public readonly List<string> ProgramFiles = new List<string>();
        /// <summary>The desktop, documents, downloads … wherever this account keeps them.</summary>
        public readonly List<string> Known = new List<string>();
        /// <summary>The folders a cloud keeps in step.</summary>
        public readonly List<string> Synced = new List<string>();
        /// <summary>Folders of installed programs; files of services and drivers; files of the programs that run now.</summary>
        public readonly List<MovePlace> Programs = new List<MovePlace>(), Services = new List<MovePlace>(), Running = new List<MovePlace>();
    }

    public static class MoveRules
    {
        static readonly string[] Repository = { ".git", ".hg", ".svn" };
        static readonly string[] Code = { "node_modules", ".venv", "__pycache__" };
        /// <summary>Left by programs that keep a folder in step with other computers without telling Windows.</summary>
        static readonly string[] SyncMarks = { ".dropbox", ".dropbox.cache", ".stfolder", ".owncloudsync.log", ".nextcloudsync.log" };

        const string SyncedWhy = "To folder synchronizowany z chmurą albo innym komputerem. Zabranie stąd plików usunęłoby je także tam.";

        static bool Listed(string name, string[] list)
        {
            foreach (string s in list) if (string.Equals(name, s, StringComparison.OrdinalIgnoreCase)) return true;
            return false;
        }

        static bool Within(string path, string top) { return top != null && Protected.Within(path, top); }

        static string Parent(string file)
        {
            int cut = file.LastIndexOf('\\');
            return cut < 0 ? file : file.Substring(0, cut);
        }

        /// <summary>
        /// A place that holds much more than one program: a careless installer writes „C:\” or the desktop as its folder, and
        /// that must not turn everything there into a part of it.
        /// </summary>
        static bool Wide(string place, MovePlaces p)
        {
            if (place.Length <= 3 || Within(p.Profile, place) || Within(p.Users, place)) return true;
            foreach (string k in p.Known) if (Within(k, place)) return true;
            return false;
        }

        /// <summary>null = this may be moved, as far as its place says; otherwise a sentence for the window.</summary>
        public static string SourceReason(string path, MovePlaces p)
        {
            string why = Common(path, p);
            if (why != null) return why;
            if (Within(p.Profile, path) || Within(p.Users, path)) return "To cały folder konta Windowsa. Wybierz coś w środku.";
            if (Within(path, p.Profile + "\\AppData") || Within(p.Profile + "\\AppData", path)) return "To dane programów. Po przeniesieniu programy by ich nie znalazły.";
            foreach (string k in p.Known) if (Within(k, path)) return "Windows i programy oczekują folderu „" + k + "” w tym miejscu. Wybierz coś w środku.";
            if (string.Equals(Parent(path), p.Profile, StringComparison.OrdinalIgnoreCase) && path.Substring(p.Profile.Length + 1).StartsWith("ntuser.", StringComparison.OrdinalIgnoreCase))
                return "To ustawienia Twojego konta Windowsa. Bez nich się nie zalogujesz.";
            foreach (string s in p.Synced) if (Within(path, s) || Within(s, path)) return SyncedWhy;
            foreach (MovePlace m in p.Programs)
                if (Within(m.Path, path) || (Within(path, m.Path) && !Wide(m.Path, p))) return "Tu jest zainstalowany program „" + m.Name + "”. Po przeniesieniu przestałby działać.";
            foreach (MovePlace m in p.Services)
            {
                string folder = Parent(m.Path);
                if (Within(m.Path, path) || (Within(path, folder) && !Wide(folder, p))) return "Stąd działa usługa albo sterownik „" + m.Name + "”. Po przeniesieniu przestałyby działać.";
            }
            foreach (MovePlace m in p.Running) if (Within(m.Path, path)) return "Stąd działa teraz program „" + m.Name + "”. Zamknij go i spróbuj jeszcze raz.";
            return null;
        }

        /// <summary>null = the copy may be put into this folder; „D:\” is a folder too.</summary>
        public static string TargetReason(string folder, MovePlaces p)
        {
            string path = folder.TrimEnd('\\');
            string why = path.Length <= 2 ? null : Common(path, p);
            if (why != null) return why + " Wybierz inne miejsce docelowe.";
            if (Within(path, p.Profile + "\\AppData")) return "To folder z danymi programów. Wybierz inne miejsce docelowe.";
            foreach (string s in p.Synced) if (Within(path, s)) return "To miejsce synchronizuje się z chmurą, więc plik zostałby tam wysłany. Wybierz inne miejsce docelowe.";
            return null;
        }

        static string Common(string path, MovePlaces p)
        {
            string first = path.Substring(3).Split('\\')[0];
            if (first.StartsWith("$", StringComparison.Ordinal)) return "To folder systemowy („" + first + "”).";
            if (Within(path, p.Windows) || Within(p.Windows, path)) return "To folder Windowsa.";
            foreach (string f in p.ProgramFiles) if (Within(path, f) || Within(f, path)) return "To folder zainstalowanych programów. Po przeniesieniu przestałyby działać.";
            if (Within(path, p.ProgramData) || Within(p.ProgramData, path)) return "To dane programów wspólne dla całego komputera. Po przeniesieniu programy by ich nie znalazły.";
            // Whatever is in „Users” and not in the own folder; the public folder belongs to everybody.
            if (Within(path, p.Users) && path.Length > p.Users.Length && !Within(path, p.Profile) && !Within(path, p.Users + "\\Public")) return "To folder innego konta Windowsa.";
            return null;
        }

        /// <summary>A mark beside or above the thing: it lies in a repository of code, or in a folder another program keeps in step.</summary>
        public static string AboveReason(string mark)
        {
            return Listed(mark, Repository) ? "To leży w repozytorium kodu. Program nigdy go nie rusza." : SyncedWhy;
        }

        public static IEnumerable<string> MarksAbove()
        {
            foreach (string s in Repository) yield return s;
            foreach (string s in SyncMarks) yield return s;
        }

        /// <summary>Whether a name inside the folder keeps all of it where it is.</summary>
        public static string InsideReason(string name)
        {
            if (Listed(name, Repository)) return "W środku jest repozytorium kodu. Program nigdy go nie rusza.";
            if (Listed(name, Code)) return "To folder z kodem. Program nigdy go nie rusza.";
            if (Listed(name, SyncMarks)) return SyncedWhy;
            return PlainName(name) ? null : "Nazwy pliku w środku Windows nie umie otworzyć, więc nie da się go skopiować.";
        }

        static bool PlainName(string name)
        {
            for (int i = 0; i < name.Length; i++)
            {
                char c = name[i];
                if (c < 32 || c == '\\' || c == '/' || c == ':' || c == '*' || c == '?' || c == '"' || c == '<' || c == '>' || c == '|') return false;
                if (!char.IsSurrogate(c)) continue;
                if (!char.IsHighSurrogate(c) || i + 1 == name.Length || !char.IsLowSurrogate(name[i + 1])) return false;
                i++;
            }
            return name.Length > 0;
        }

        /// <summary>The name the copy gets: one that Explorer and every program can open too.</summary>
        public static string NameReason(string name)
        {
            if (!PlainName(name) || name.Length > 255) return "Tej nazwy Windows nie przyjmuje: „" + name + "”.";
            if (name.EndsWith(".", StringComparison.Ordinal) || name.EndsWith(" ", StringComparison.Ordinal)) return "Nazwa nie może kończyć się kropką ani spacją.";
            string bare = name.Split('.')[0].TrimEnd(' ').ToUpperInvariant();
            bool device = bare == "CON" || bare == "PRN" || bare == "AUX" || bare == "NUL" || (bare.Length == 4 && (bare.StartsWith("COM", StringComparison.Ordinal) || bare.StartsWith("LPT", StringComparison.Ordinal)) && bare[3] >= '1' && bare[3] <= '9');
            return device ? "Nazwa „" + name + "” jest zastrzeżona przez Windows." : null;
        }

        /// <summary>A kind of file whose copy would not be the same thing.</summary>
        public static string KindReason(uint attributes, uint tag)
        {
            if (ItemFacts.Cloud(attributes, tag)) return "To plik albo folder z chmury. Przeniesienie usunęłoby go stamtąd albo pobrało na dysk.";
            if ((attributes & ItemFacts.Reparse) != 0) return (tag & 0x20000000) != 0
                ? "To dowiązanie do innego miejsca. Po przeniesieniu mogłoby prowadzić donikąd."
                : "To plik szczególnego rodzaju, którego program nie umie wiernie skopiować.";
            if ((attributes & ItemFacts.Encrypted) != 0) return "To jest zaszyfrowane przez Windows (EFS). Kopia nie miałaby tej ochrony.";
            return null;
        }
    }
}
