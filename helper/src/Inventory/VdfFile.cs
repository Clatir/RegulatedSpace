// Steam's own text format. Pure: any text gives an answer or an IOException.
using System;
using System.Collections.Generic;
using System.IO;
using System.Text;

namespace RegulatedSpace
{
    public static class VdfFile
    {
        /// <summary>Steam's text format: names and values in quotes, a name before a brace opens a group.</summary>
        public static Dictionary<string, object> Parse(string text)
        {
            int at = 0;
            return Group(text, ref at, 0);
        }

        static Dictionary<string, object> Group(string t, ref int at, int depth)
        {
            Dictionary<string, object> r = new Dictionary<string, object>(StringComparer.OrdinalIgnoreCase);
            if (depth > 32) throw new IOException("zbyt głęboki plik Steam");
            string name = null;
            while (true)
            {
                while (at < t.Length && char.IsWhiteSpace(t[at])) at++;
                if (at >= t.Length || t[at] == '}') { at++; return r; }
                if (t[at] == '{')
                {
                    at++;
                    Dictionary<string, object> inner = Group(t, ref at, depth + 1);
                    if (name != null) r[name] = inner;
                    name = null;
                }
                else if (t[at] == '"')
                {
                    StringBuilder sb = new StringBuilder();
                    for (at++; at < t.Length && t[at] != '"'; at++)
                    {
                        if (t[at] == '\\' && at + 1 < t.Length) at++;
                        sb.Append(t[at]);
                    }
                    at++;
                    if (name == null) name = sb.ToString();
                    else { r[name] = sb.ToString(); name = null; }
                }
                else at++;
            }
        }
    }
}
