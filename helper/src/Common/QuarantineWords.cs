// The description of a removal, for the consent window of Windows and the ticket: written as the window writes numbers and
// sizes (src/shared/format.ts), so that both say the same. Compared in tests/unit/quarantine-rules.test.ts.
using System.Globalization;
using System.Text;

namespace RegulatedSpace
{
    public static class QuarantineWords
    {
        const char NoBreak = '\u00a0';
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

        public static string Summary(long files, long bytes)
        {
            return "Usuń trwale: " + Files(files) + ", " + Size(bytes);
        }
    }
}
