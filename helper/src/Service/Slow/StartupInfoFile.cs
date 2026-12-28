// The file Windows writes about the first minute and a half after a logon: every process with what it read, wrote and
// computed. Pure (helper/tests/slow-cli). A small reader of its own: one shape of file, and the service has no XML library.
using System;
using System.Collections.Generic;
using System.Globalization;
using System.Text;

namespace RegulatedSpace
{
    public sealed class ProgramStart
    {
        public string Program;
        public long DiskBytes, CpuMicroseconds;
    }

    public static class StartupInfoFile
    {
        public static string Decode(byte[] b)
        {
            if (b.Length >= 2 && b[0] == 0xFF && b[1] == 0xFE) return Encoding.Unicode.GetString(b, 2, (b.Length - 2) & ~1);
            if (b.Length >= 3 && b[0] == 0xEF && b[1] == 0xBB && b[2] == 0xBF) return Encoding.UTF8.GetString(b, 3, b.Length - 3);
            return b.Length >= 2 && b[1] == 0 ? Encoding.Unicode.GetString(b, 0, b.Length & ~1) : Encoding.UTF8.GetString(b);
        }

        /// <summary>One row for each program, the busiest first. Throws FormatException when it is not such a file.</summary>
        public static List<ProgramStart> Read(string xml)
        {
            Dictionary<string, ProgramStart> byName = new Dictionary<string, ProgramStart>(StringComparer.OrdinalIgnoreCase);
            ProgramStart now = null;
            string element = null;
            StringBuilder text = new StringBuilder();
            bool top = false;
            int at = 0;
            while (at < xml.Length)
            {
                int open = xml.IndexOf('<', at);
                if (open < 0) break;
                if (element != null) text.Append(Plain(xml.Substring(at, open - at)));
                if (Starts(xml, open, "<![CDATA["))
                {
                    int close = End(xml, "]]>", open);
                    if (element != null) text.Append(xml, open + 9, close - open - 9);
                    at = close + 3;
                    continue;
                }
                if (Starts(xml, open, "<!--")) { at = End(xml, "-->", open) + 3; continue; }
                int end = TagEnd(xml, open);
                string tag = xml.Substring(open + 1, end - open - 1);
                at = end + 1;
                if (tag.Length == 0 || tag[0] == '?' || tag[0] == '!') continue;
                if (tag[0] == '/')
                {
                    string closed = tag.Substring(1).Trim();
                    if (now != null && closed == element) Take(now, element, text.ToString().Trim());
                    if (closed == "Process") now = null;
                    element = null;
                    continue;
                }
                string name = tag.Split(' ', '\t', '\r', '\n', '/')[0];
                if (name == "StartupData") top = true;
                if (name == "Process")
                {
                    string program = Attribute(tag, "Name");
                    if (!top || string.IsNullOrEmpty(program)) throw new FormatException("proces bez nazwy");
                    if (!byName.TryGetValue(program, out now)) byName[program] = now = new ProgramStart { Program = program };
                    if (tag.EndsWith("/", StringComparison.Ordinal)) now = null;
                    continue;
                }
                element = tag.EndsWith("/", StringComparison.Ordinal) ? null : name;
                text.Length = 0;
            }
            if (!top) throw new FormatException("to nie pomiar startu");
            List<ProgramStart> all = new List<ProgramStart>(byName.Values);
            all.Sort(delegate(ProgramStart a, ProgramStart b)
            {
                int c = b.CpuMicroseconds.CompareTo(a.CpuMicroseconds);
                return c != 0 ? c : b.DiskBytes.CompareTo(a.DiskBytes);
            });
            return all;
        }

        static void Take(ProgramStart p, string element, string text)
        {
            if (element != "DiskUsage" && element != "CpuUsage") return;
            long n;
            if (!long.TryParse(text, NumberStyles.None, CultureInfo.InvariantCulture, out n)) throw new FormatException(element + ": " + text);
            if (element == "DiskUsage") p.DiskBytes += n;
            else p.CpuMicroseconds += n;
        }

        static bool Starts(string s, int at, string what) { return string.CompareOrdinal(s, at, what, 0, what.Length) == 0; }

        static int End(string s, string what, int from)
        {
            int at = s.IndexOf(what, from, StringComparison.Ordinal);
            if (at < 0) throw new FormatException("urwany plik");
            return at;
        }

        /// <summary>The end of a tag; „>” inside quotes belongs to a value.</summary>
        static int TagEnd(string s, int from)
        {
            char quote = '\0';
            for (int i = from; i < s.Length; i++)
            {
                if (quote != '\0') { if (s[i] == quote) quote = '\0'; }
                else if (s[i] == '"' || s[i] == '\'') quote = s[i];
                else if (s[i] == '>') return i;
            }
            throw new FormatException("urwany plik");
        }

        static string Attribute(string tag, string name)
        {
            for (int at = tag.IndexOf(name, StringComparison.Ordinal); at > 0; at = tag.IndexOf(name, at + 1, StringComparison.Ordinal))
            {
                int eq = at + name.Length;
                while (eq < tag.Length && tag[eq] == ' ') eq++;
                if (!char.IsWhiteSpace(tag[at - 1]) || eq + 1 >= tag.Length || tag[eq] != '=') continue;
                int open = eq + 1;
                while (open < tag.Length && tag[open] == ' ') open++;
                if (open >= tag.Length || (tag[open] != '"' && tag[open] != '\'')) return null;
                int close = tag.IndexOf(tag[open], open + 1);
                return close < 0 ? null : Plain(tag.Substring(open + 1, close - open - 1));
            }
            return null;
        }

        static string Plain(string s)
        {
            if (s.IndexOf('&') < 0) return s;
            return s.Replace("&lt;", "<").Replace("&gt;", ">").Replace("&quot;", "\"").Replace("&apos;", "'").Replace("&amp;", "&");
        }
    }
}
