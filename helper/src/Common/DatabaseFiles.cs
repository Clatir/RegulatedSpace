// The files SQLite keeps beside a database: what it has not written into it yet. A cleaning takes them with it or not at all, so
// for `files.measure` a folder is listed once, and nothing but such names is told of it.
using System;
using System.Collections.Generic;

namespace RegulatedSpace
{
    public sealed class DatabaseFiles
    {
        static readonly string[] Ends = { "-wal", "-shm", "-journal" };
        /// <summary>The answer is one line, together with the numbers of two hundred things.</summary>
        const int MostText = 200 * 1024;

        int text;

        public static bool Is(string name)
        {
            foreach (string end in Ends) if (name.Length > end.Length && name.EndsWith(end, StringComparison.OrdinalIgnoreCase)) return true;
            return false;
        }

        /// <summary>Those of the names, for one more folder of the same answer.</summary>
        public List<object> Of(IEnumerable<string> names)
        {
            List<object> all = new List<object>();
            foreach (string name in names)
            {
                if (!Is(name)) continue;
                text += 3 * name.Length;
                if (text > MostText) throw new Refusal(Codes.Failed, "Obok leży za dużo plików baz danych, żeby je sprawdzić.");
                all.Add(name);
            }
            return all;
        }
    }
}
