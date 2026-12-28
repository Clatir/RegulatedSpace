// The sentence Windows' consent window shows about a change of a service.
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
