// The sentences Windows' consent window shows about a service and a process, and the one about a damaged journal.
using System.Globalization;
using System.Text;

namespace RegulatedSpace
{
    public static class ServiceText
    {
        /// <summary>„Usługa Tailscale (Tailscale): start ręczny zamiast automatycznego”, within what Tickets.ValidSummary allows.</summary>
        public static string Ticket(string what, string name, string key, string change)
        {
            return what + " " + Plain(name, 70) + " (" + Plain(key, 60) + ")" + (change == null ? "" : ": " + change);
        }

        /// <summary>The file says what will really end; what the program calls itself could be anything.</summary>
        public static string EndProcess(string program, long pid)
        {
            const string start = "Zakończ program bez zapisywania jego pracy: ";
            string end = " (proces " + pid.ToString(CultureInfo.InvariantCulture) + ")";
            return start + QuarantineWords.Shown(program, 190 - start.Length - end.Length) + end;
        }

        public static string Unreadable(int entries)
        {
            return entries == 1
                ? "Jednego wpisu w dzienniku zmian nie da się odczytać. Nie wiadomo, co wtedy zmieniono, więc nie ma tego na liście i nie da się tego stąd cofnąć."
                : "Nieczytelne wpisy w dzienniku zmian: " + entries.ToString(CultureInfo.InvariantCulture) + ". Nie wiadomo, co wtedy zmieniono, więc nie ma ich na liście i nie da się ich stąd cofnąć.";
        }

        public static string NotTaken(string folder)
        {
            return "Wcześniejszych zmian zapisanych w folderze „" + folder + "” nie udało się jeszcze odzyskać, więc może ich brakować na liście. Nie kasuj tego folderu i zainstaluj pomocnika ponownie.";
        }

        static string Plain(string text, int longest)
        {
            StringBuilder sb = new StringBuilder();
            foreach (char c in text)
            {
                if (sb.Length == longest) break;
                sb.Append(c != '\\' && Tickets.ValidSummary(c.ToString()) ? c : '?');
            }
            return sb.ToString().Trim();
        }
    }
}
