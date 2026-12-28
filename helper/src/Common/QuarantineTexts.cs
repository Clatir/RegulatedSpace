// Places other programs write down about themselves: a folder in the registry, the files of Steam. Such a text is only
// compared with paths, so one that lies can protect more, not less. Without any call of Windows:
// tests/unit/quarantine-rules.test.ts.
using System;
using System.Collections.Generic;
using System.Text;
using System.Text.RegularExpressions;

namespace RegulatedSpace
{
    public static class QuarantineTexts
    {
        /// <summary>A full path of a folder without what may stand around it; null = something else.</summary>
        public static string Place(string raw, QuarantineFacts f)
        {
            if (raw == null) return null;
            string p = Expanded(raw.Trim().Trim('"').Replace('/', '\\'), f);
            if (p.StartsWith("\\\\?\\", StringComparison.Ordinal) || p.StartsWith("\\??\\", StringComparison.Ordinal)) p = p.Substring(4);
            if (p.Length < 3 || p[1] != ':' || p[2] != '\\' || p.IndexOf('%') >= 0 || p.IndexOf(':', 2) >= 0 || p.IndexOf("\\..", StringComparison.Ordinal) >= 0) return null;
            while (p.IndexOf("\\\\", StringComparison.Ordinal) >= 0) p = p.Replace("\\\\", "\\");
            return p.TrimEnd('\\', ' ').Length <= 2 ? p.Substring(0, 3) : p.TrimEnd('\\', ' ');
        }

        /// <summary>The variables that name a folder. The service has some of them set to its own folders, so they come from the facts.</summary>
        static string Expanded(string text, QuarantineFacts f)
        {
            string files = f.ProgramFiles.Count > 0 ? f.ProgramFiles[0] : null, files32 = f.ProgramFiles.Count > 1 ? f.ProgramFiles[1] : files;
            string[] known =
            {
                "SystemDrive", f.Windows.Substring(0, 2), "SystemRoot", f.Windows, "windir", f.Windows, "ProgramData", f.ProgramData, "ALLUSERSPROFILE", f.ProgramData,
                "ProgramFiles", files, "ProgramW6432", files, "ProgramFiles(x86)", files32,
                "USERPROFILE", f.Profile, "APPDATA", f.Profile == null ? null : f.Profile + "\\AppData\\Roaming", "LOCALAPPDATA", f.Profile == null ? null : f.Profile + "\\AppData\\Local"
            };
            for (int i = 0; i < known.Length; i += 2)
            {
                if (known[i + 1] == null) continue;
                string name = "%" + known[i] + "%";
                int at = text.IndexOf(name, StringComparison.OrdinalIgnoreCase);
                if (at >= 0) text = text.Substring(0, at) + known[i + 1] + text.Substring(at + name.Length);
            }
            return text;
        }

        static readonly Regex Program = new Regex("(?:[A-Za-z]:|%[^%\"]+%)[\\\\/][^\":<>|*?]*?\\.(?:exe|dll|bat|cmd|ps1|vbs|js|wsf|msi|jar|pyw?)\\b", RegexOptions.IgnoreCase | RegexOptions.CultureInvariant);

        /// <summary>Programs and scripts a command line names after its own program: `cmd /c`, `powershell -File`, `rundll32`.</summary>
        public static List<string> Programs(string arguments)
        {
            List<string> all = new List<string>();
            foreach (Match m in Program.Matches(arguments)) all.Add(m.Value);
            return all;
        }

        /// <summary>Every text that stands behind this key in a file of Steam („"key" "value"”, blocks in braces), however deep.</summary>
        public static List<string> Values(string text, string key)
        {
            List<string> all = new List<string>();
            string last = null;
            for (int i = 0; i < text.Length; i++)
            {
                if (text[i] == '{' || text[i] == '}') last = null;
                if (text[i] != '"') continue;
                StringBuilder s = new StringBuilder();
                for (i++; i < text.Length && text[i] != '"'; i++)
                {
                    if (text[i] == '\\' && i + 1 < text.Length) i++;
                    s.Append(text[i]);
                }
                if (i >= text.Length) break;
                if (last == null) { last = s.ToString(); continue; }
                if (string.Equals(last, key, StringComparison.OrdinalIgnoreCase)) all.Add(s.ToString());
                last = null;
            }
            return all;
        }
    }
}
