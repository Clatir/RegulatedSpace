// The scheduled task that starts a program some minutes after the logon instead of at once (D19). Pure text
// (helper/tests/slow-cli); Scheduler.cs hands it to Windows.
using System;
using System.Text;

namespace RegulatedSpace
{
    public static class DelayTask
    {
        /// <summary>The group of all accounts of this computer.</summary>
        const string Users = "S-1-5-32-545";

        /// <summary>A name the scheduler takes, with a part of the change's number: nobody can have taken it before.</summary>
        public static string NameFor(string shown, string changeId)
        {
            StringBuilder sb = new StringBuilder();
            foreach (char c in shown)
            {
                if (sb.Length == 60) break;
                sb.Append(char.IsControl(c) || char.IsSurrogate(c) || "\\/:*?\"<>|".IndexOf(c) >= 0 ? ' ' : c);
            }
            string plain = sb.ToString().Trim(' ', '.');
            return (plain.Length == 0 ? "Program" : plain) + " (" + changeId.Substring(0, 8) + ")";
        }

        /// <summary>Text for people: a sign XML cannot hold becomes a space.</summary>
        static string Shown(string s)
        {
            StringBuilder sb = new StringBuilder();
            foreach (char c in s) sb.Append(c < ' ' || char.IsSurrogate(c) || c == '\uFFFE' || c == '\uFFFF' ? ' ' : c);
            return Escape(sb.ToString());
        }

        /// <summary>Text for Windows: one that would have to be changed is refused (FormatException).</summary>
        static string Escape(string s)
        {
            StringBuilder sb = new StringBuilder();
            for (int i = 0; i < s.Length; i++)
            {
                char c = s[i];
                bool pair = char.IsHighSurrogate(c) && i + 1 < s.Length && char.IsLowSurrogate(s[i + 1]);
                if ((c < ' ' && c != '\t') || c == '\uFFFE' || c == '\uFFFF' || (char.IsSurrogate(c) && !pair)) throw new FormatException("znak, którego nie da się zapisać w XML");
                if (pair) sb.Append(c).Append(s[++i]);
                else if (c == '&') sb.Append("&amp;");
                else if (c == '<') sb.Append("&lt;");
                else if (c == '>') sb.Append("&gt;");
                else if (c == '"') sb.Append("&quot;");
                else sb.Append(c);
            }
            return sb.ToString();
        }

        /// <summary>
        /// On the account of `sid` (null = on each account that signs in, also when another one is still signed in and its program
        /// works), without elevation, in its own session, at the priority of an ordinary program. Never a
        /// shortcut as `program`: the scheduler would start its target without the shortcut's arguments. `folder`: null = none.
        /// </summary>
        public static string Xml(string sid, string description, string program, string arguments, string folder, int minutes)
        {
            string user = sid == null ? "" : "      <UserId>" + Escape(sid) + "</UserId>\r\n";
            return "<?xml version=\"1.0\" encoding=\"UTF-16\"?>\r\n"
                + "<Task version=\"1.2\" xmlns=\"http://schemas.microsoft.com/windows/2004/02/mit/task\">\r\n"
                + "  <RegistrationInfo>\r\n    <Author>RegulatedSpace</Author>\r\n    <Description>" + Shown(description) + "</Description>\r\n  </RegistrationInfo>\r\n"
                + "  <Triggers>\r\n    <LogonTrigger>\r\n      <Enabled>true</Enabled>\r\n" + user + "      <Delay>PT" + minutes.ToString(System.Globalization.CultureInfo.InvariantCulture) + "M</Delay>\r\n    </LogonTrigger>\r\n  </Triggers>\r\n"
                + "  <Principals>\r\n    <Principal id=\"Author\">\r\n" + (sid == null ? "      <GroupId>" + Users + "</GroupId>\r\n" : user + "      <LogonType>InteractiveToken</LogonType>\r\n") + "      <RunLevel>LeastPrivilege</RunLevel>\r\n    </Principal>\r\n  </Principals>\r\n"
                + "  <Settings>\r\n    <MultipleInstancesPolicy>" + (sid == null ? "Parallel" : "IgnoreNew") + "</MultipleInstancesPolicy>\r\n    <DisallowStartIfOnBatteries>false</DisallowStartIfOnBatteries>\r\n    <StopIfGoingOnBatteries>false</StopIfGoingOnBatteries>\r\n"
                + "    <AllowHardTerminate>false</AllowHardTerminate>\r\n    <StartWhenAvailable>false</StartWhenAvailable>\r\n    <Enabled>true</Enabled>\r\n    <Hidden>false</Hidden>\r\n    <ExecutionTimeLimit>PT0S</ExecutionTimeLimit>\r\n    <Priority>5</Priority>\r\n  </Settings>\r\n"
                + "  <Actions Context=\"Author\">\r\n    <Exec>\r\n      <Command>" + Escape(program) + "</Command>\r\n" + (arguments.Length == 0 ? "" : "      <Arguments>" + Escape(arguments) + "</Arguments>\r\n")
                + (folder == null ? "" : "      <WorkingDirectory>" + Escape(folder) + "</WorkingDirectory>\r\n") + "    </Exec>\r\n  </Actions>\r\n</Task>";
        }

        /// <summary>The definition of a task as it will be when switched off: for the journal, before Windows writes its own.</summary>
        public static string SwitchedOff(string xml)
        {
            int from = xml.IndexOf("<Settings>", StringComparison.Ordinal), to = from < 0 ? -1 : xml.IndexOf("</Settings>", from, StringComparison.Ordinal);
            if (to < 0)
            {
                int end = xml.LastIndexOf("</Task>", StringComparison.Ordinal);
                return end < 0 ? xml : xml.Insert(end, "<Settings><Enabled>false</Enabled></Settings>");
            }
            const string on = "<Enabled>true</Enabled>", off = "<Enabled>false</Enabled>";
            int at = xml.IndexOf(on, from, to - from, StringComparison.Ordinal);
            return at < 0 ? xml.Insert(from + "<Settings>".Length, off) : xml.Substring(0, at) + off + xml.Substring(at + on.Length);
        }
    }
}
