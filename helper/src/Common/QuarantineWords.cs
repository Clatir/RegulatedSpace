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

        /// <summary>
        /// Letters and signs that show nothing: fillers of Korean, the empty sign of Braille, the joiner of marks, two vowels of
        /// Khmer, and what only picks a variant of the sign before.
        /// </summary>
        const string Blank = "\u115F\u1160\u3164\uFFA0\u2800\u034F\u17B4\u17B5\u180B\u180C\u180D\u180F\uFE00\uFE01\uFE02\uFE03\uFE04\uFE05\uFE06\uFE07\uFE08\uFE09\uFE0A\uFE0B\uFE0C\uFE0D\uFE0E\uFE0F";

        /// <summary>A character that says in a window no more than it is: nothing that hides, turns the text around or ends a line.</summary>
        static bool Plain(char c)
        {
            if (c == '"' || char.IsControl(c) || char.IsSurrogate(c) || Blank.IndexOf(c) >= 0) return false;
            UnicodeCategory kind = char.GetUnicodeCategory(c);
            // Any space but the common one: with a few wide ones a name ends where the next thing seems to begin.
            return (c == ' ' || kind != UnicodeCategory.SpaceSeparator) && kind != UnicodeCategory.Format && kind != UnicodeCategory.LineSeparator && kind != UnicodeCategory.ParagraphSeparator && kind != UnicodeCategory.PrivateUse;
        }

        /// <summary>A text that goes into a command line between quotes unchanged, and into a window without hiding anything.</summary>
        public static bool Valid(string text)
        {
            if (string.IsNullOrEmpty(text) || text.Length > MostText || text[text.Length - 1] == '\\') return false;
            // The numbers have it.
            foreach (char c in text) if (!Plain(c) && c != NoBreak) return false;
            return true;
        }

        /// <summary>The beginning of a consent to take what belongs to an administrator, and to put it back.</summary>
        public const string Out = "Do kwarantanny: ", Back = "Powrót z kwarantanny: ";
        /// <summary>Room for „999 999 999 plików, 1 023 TB: ”.</summary>
        const int MostNumbers = 32;
        /// <summary>So many things of one folder still get their names.</summary>
        const int MostNamed = 3;

        /// <summary>The things of one folder in a consent.</summary>
        sealed class Group
        {
            public string Folder;
            public readonly List<string> Names = new List<string>();

            public string Counted { get { return Clean(Folder) + (Names.Count == 1 ? Clean(Names[0]) : " (" + Grouped(Names.Count) + NoBreak + "rzeczy)"); } }
            public string Named { get { return Clean(Folder) + " (" + Clean(string.Join(", ", Names.ToArray())) + ")"; } }
        }

        static string FolderOf(string path) { return path.Substring(0, path.LastIndexOf('\\') + 1); }

        static List<Group> Groups(IList<string> paths)
        {
            List<Group> all = new List<Group>();
            Dictionary<string, Group> known = new Dictionary<string, Group>(System.StringComparer.OrdinalIgnoreCase);
            foreach (string p in paths)
            {
                string folder = FolderOf(p);
                Group g;
                if (!known.TryGetValue(folder, out g))
                {
                    known[folder] = g = new Group();
                    g.Folder = folder;
                    all.Add(g);
                }
                g.Names.Add(p.Substring(folder.Length));
            }
            return all;
        }

        /// <summary>
        /// Which of `paths` one consent can be about: it names every folder, because a big heap of rubbish could hide a small one
        /// that matters, so it is about the first folder and as many others as its text has room for, each with all its things.
        /// </summary>
        public static List<int> Fit(string what, IList<string> paths)
        {
            int room = MostText - what.Length - MostNumbers;
            HashSet<string> named = new HashSet<string>(System.StringComparer.OrdinalIgnoreCase);
            foreach (Group g in Groups(paths))
            {
                int needs = g.Counted.Length + (named.Count > 0 ? 2 : 0);
                if (named.Count > 0 && needs > room) continue;
                named.Add(g.Folder);
                room -= needs;
            }
            List<int> all = new List<int>();
            for (int i = 0; i < paths.Count; i++) if (named.Contains(FolderOf(paths[i]))) all.Add(i);
            return all;
        }

        /// <summary>The text of a consent about `paths`, which `Fit`. Only a folder too long for any text is shortened, and then it is alone.</summary>
        public static string Consent(string what, long files, long bytes, IList<string> paths)
        {
            string start = what + Files(files) + ", " + Size(bytes) + ": ";
            List<Group> groups = Groups(paths);
            List<string> texts = groups.ConvertAll<string>(delegate(Group g) { return g.Counted; });
            int left = MostText - start.Length - string.Join("; ", texts.ToArray()).Length;
            if (groups.Count == 1 && left < 0) return start + Cut(texts[0], MostText - start.Length);
            for (int i = 0; i < groups.Count; i++)
            {
                int more = groups[i].Named.Length - texts[i].Length;
                if (groups[i].Names.Count == 1 || groups[i].Names.Count > MostNamed || more > left) continue;
                texts[i] = groups[i].Named;
                left -= more;
            }
            return start + string.Join("; ", texts.ToArray());
        }

        /// <summary>A path in a sentence, no longer than `room`. Where it lies and what it is called say the most, so the middle goes.</summary>
        public static string Shown(string path, int room) { return Cut(Clean(path), room); }

        /// <summary>With a „?” for each character that could make it look like another one.</summary>
        static string Clean(string path)
        {
            char[] shown = path.ToCharArray();
            for (int i = 0; i < shown.Length; i++) if (!Plain(shown[i])) shown[i] = '?';
            return new string(shown);
        }

        static string Cut(string text, int room)
        {
            return text.Length <= room ? text : text.Substring(0, room / 2) + "…" + text.Substring(text.Length - (room - room / 2 - 1));
        }

        public static string Summary(long files, long bytes)
        {
            return "Usuń trwale: " + Files(files) + ", " + Size(bytes);
        }

        public static string NetSummary(long files, long bytes)
        {
            return "Usuń trwale z dysku sieciowego: " + Files(files) + ", " + Size(bytes);
        }
    }
}
