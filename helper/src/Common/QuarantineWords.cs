// The description of a removal, for the consent window of Windows and the ticket: written as the window writes numbers and
// sizes (src/shared/format.ts), so that both say the same. Compared in tests/unit/quarantine-rules.test.ts.
using System.Collections.Generic;
using System.Globalization;
using System.Text;

namespace RegulatedSpace
{
    public static class QuarantineWords
    {
        const char NoBreak = '\u00a0';
        const int MostText = 200;
        static readonly string[] Units = { "B", "KB", "MB", "GB", "TB" };

        static string Grouped(long n)
        {
            string digits = n.ToString(CultureInfo.InvariantCulture);
            StringBuilder sb = new StringBuilder();
            for (int i = 0; i < digits.Length; i++)
            {
                if (i > 0 && (digits.Length - i) % 3 == 0) sb.Append(NoBreak);
                sb.Append(digits[i]);
            }
            return sb.ToString();
        }

        /// <summary>The half goes up.</summary>
        static long Rounded(long bytes, long one)
        {
            return bytes / one + (one > 1 && bytes % one * 2 >= one ? 1 : 0);
        }

        public static string Size(long bytes)
        {
            long one = 1;
            int unit = 0;
            while (unit < Units.Length - 1 && Rounded(bytes, one) >= 1024)
            {
                one *= 1024;
                unit++;
            }
            long tenths = bytes / one * 10 + (bytes % one * 10 * 2 + one) / (one * 2);
            string number = unit > 0 && tenths < 1000 ? Grouped(tenths / 10) + "," + (tenths % 10).ToString(CultureInfo.InvariantCulture) : Grouped(Rounded(bytes, one));
            return number + NoBreak + Units[unit];
        }

        static string Files(long n)
        {
            long tens = n % 100;
            string word = n == 1 ? "plik" : n % 10 >= 2 && n % 10 <= 4 && !(tens >= 12 && tens <= 14) ? "pliki" : "plików";
            return Grouped(n) + NoBreak + word;
        }

        /// <summary>A character that says in a window no more than it is: nothing that hides, turns the text around or ends a line.</summary>
        static bool Plain(char c)
        {
            if (c == '"' || char.IsControl(c) || char.IsSurrogate(c)) return false;
            UnicodeCategory kind = char.GetUnicodeCategory(c);
            return kind != UnicodeCategory.Format && kind != UnicodeCategory.LineSeparator && kind != UnicodeCategory.ParagraphSeparator && kind != UnicodeCategory.PrivateUse;
        }

        /// <summary>A text that goes into a command line between quotes unchanged, and into a window without hiding anything.</summary>
        public static bool Valid(string text)
        {
            if (string.IsNullOrEmpty(text) || text.Length > MostText || text[text.Length - 1] == '\\') return false;
            foreach (char c in text) if (!Plain(c)) return false;
            return true;
        }

        /// <summary>For the consent to take what the account could not move itself; `paths` are what the ticket names.</summary>
        public static string Allow(long files, long bytes, IList<string> paths)
        {
            string start = "Przeniesienie do kwarantanny rzeczy należących do administratora: " + Files(files) + ", " + Size(bytes) + ": ";
            string end = paths.Count > 1 ? " i jeszcze " + Grouped(paths.Count - 1) : "";
            return start + Shown(paths[0], MostText - start.Length - end.Length) + end;
        }

        /// <summary>A path in a sentence, no longer than `room`. Where it lies and what it is called say the most, so the middle goes.</summary>
        public static string Shown(string path, int room)
        {
            char[] shown = path.ToCharArray();
            for (int i = 0; i < shown.Length; i++) if (!Plain(shown[i])) shown[i] = '?';
            string text = new string(shown);
            return text.Length <= room ? text : text.Substring(0, room / 2) + "…" + text.Substring(text.Length - (room - room / 2 - 1));
        }

        public static string Summary(long files, long bytes)
        {
            return "Usuń trwale: " + Files(files) + ", " + Size(bytes);
        }
    }
}
