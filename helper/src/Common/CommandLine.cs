// A command line cut into the program and the rest, the way Windows looks for the program in it. Pure: whether a file is
// there is asked through `find` (helper/tests/slow-cli).
using System;

namespace RegulatedSpace
{
    public static class CommandLine
    {
        /// <summary>`find` turns a text into the full path of a file that is there, or null. false = no program was found.</summary>
        public static bool Split(string command, Func<string, string> find, out string program, out string arguments)
        {
            program = null;
            arguments = "";
            string c = command == null ? "" : command.Trim();
            if (c.Length == 0) return false;
            if (c[0] == '"')
            {
                int end = c.IndexOf('"', 1);
                if (end < 0) return false;
                program = find(c.Substring(1, end - 1));
                arguments = c.Substring(end + 1).Trim();
                return program != null;
            }
            for (int at = c.IndexOf(' '); at >= 0; at = c.IndexOf(' ', at + 1))
            {
                program = find(c.Substring(0, at));
                if (program == null) continue;
                arguments = c.Substring(at + 1).Trim();
                return true;
            }
            program = find(c);
            return program != null;
        }

        /// <summary>
        /// The program a command names even when its file is not there: a guess, only for recognising a protected one. A
        /// command nobody can resolve must not pass as an ordinary program.
        /// </summary>
        public static string Named(string command)
        {
            string c = command == null ? "" : command.Trim();
            if (c.Length > 0 && c[0] == '"')
            {
                int end = c.IndexOf('"', 1);
                return end < 0 ? c.Substring(1) : c.Substring(1, end - 1);
            }
            int exe = c.IndexOf(".exe", StringComparison.OrdinalIgnoreCase);
            if (exe >= 0) return c.Substring(0, exe + 4);
            int space = c.IndexOf(' ');
            return space < 0 ? c : c.Substring(0, space);
        }
    }
}
