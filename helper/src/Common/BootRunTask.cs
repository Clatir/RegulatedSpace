// The one task that measures the next start of Windows (docs/kontrakty.md 10, D51): its name, and its definition as text. Pure
// (helper/tests/slow-cli); Scheduler.cs hands it to Windows.
using System;
using System.Globalization;
using System.Security;

namespace RegulatedSpace
{
    public static class BootRunTask
    {
        /// <summary>The first word rs-agent.exe is started with; the second is the number of the measurement.</summary>
        public const string Argument = "boot-run";
        public const string Prefix = "Pomiar startu (";

        /// <summary>
        /// What the agent tells the service at the end (`bootrun.done`). `Second`: this measurement has begun once and was cut
        /// off, so this sign-in is not measured.
        /// </summary>
        public const string Saved = "zapisany", Second = "drugi-raz", NoPlace = "bez-miejsca", Broken = "blad";

        /// <summary>The exit codes of the agent in this mode: the scheduler remembers them when the service could not be told.</summary>
        public const int CodeSaved = 0, CodeSecond = 3, CodeNoPlace = 4, CodeBroken = 5;

        /// <summary>The longest measurement. The build for tests must not take minutes.</summary>
#if RS_TEST
        public const int MostMs = 20000;
#else
        public const int MostMs = 5 * 60000;
#endif

        public static string NameFor(string id) { return Prefix + id.Substring(0, 8) + ")"; }

        public static int CodeOf(string outcome) { return outcome == Saved ? CodeSaved : outcome == Second ? CodeSecond : outcome == NoPlace ? CodeNoPlace : CodeBroken; }

        /// <summary>
        /// At the next sign-in of this account alone, without elevation, also on battery; a second one beside it is not started.
        /// Whatever happens to this program, Windows ends the measurement after ten minutes and removes the task after `until`.
        /// </summary>
        public static string Xml(string sid, string program, string id, DateTime until)
        {
            string user = "      <UserId>" + SecurityElement.Escape(sid) + "</UserId>\r\n";
            return "<?xml version=\"1.0\" encoding=\"UTF-16\"?>\r\n"
                + "<Task version=\"1.2\" xmlns=\"http://schemas.microsoft.com/windows/2004/02/mit/task\">\r\n"
                + "  <RegistrationInfo>\r\n    <Author>RegulatedSpace</Author>\r\n    <Description>Jednorazowy pomiar startu Windowsa, zamówiony w programie RegulatedSpace. Po pomiarze to zadanie znika.</Description>\r\n  </RegistrationInfo>\r\n"
                + "  <Triggers>\r\n    <LogonTrigger>\r\n      <Enabled>true</Enabled>\r\n      <EndBoundary>" + until.ToUniversalTime().ToString("yyyy-MM-ddTHH:mm:ssZ", CultureInfo.InvariantCulture) + "</EndBoundary>\r\n" + user + "    </LogonTrigger>\r\n  </Triggers>\r\n"
                + "  <Principals>\r\n    <Principal id=\"Author\">\r\n" + user + "      <LogonType>InteractiveToken</LogonType>\r\n      <RunLevel>LeastPrivilege</RunLevel>\r\n    </Principal>\r\n  </Principals>\r\n"
                + "  <Settings>\r\n    <MultipleInstancesPolicy>IgnoreNew</MultipleInstancesPolicy>\r\n    <DisallowStartIfOnBatteries>false</DisallowStartIfOnBatteries>\r\n    <StopIfGoingOnBatteries>false</StopIfGoingOnBatteries>\r\n"
                + "    <AllowHardTerminate>true</AllowHardTerminate>\r\n    <StartWhenAvailable>false</StartWhenAvailable>\r\n    <Enabled>true</Enabled>\r\n    <Hidden>false</Hidden>\r\n    <DeleteExpiredTaskAfter>PT0S</DeleteExpiredTaskAfter>\r\n    <ExecutionTimeLimit>PT10M</ExecutionTimeLimit>\r\n    <Priority>5</Priority>\r\n  </Settings>\r\n"
                + "  <Actions Context=\"Author\">\r\n    <Exec>\r\n      <Command>" + SecurityElement.Escape(program) + "</Command>\r\n      <Arguments>" + Argument + " " + id + "</Arguments>\r\n    </Exec>\r\n  </Actions>\r\n</Task>";
        }
    }
}
