// What became of the measurement of a start, from what the scheduler says about its task (docs/kontrakty.md 10, D51). Pure
// (helper/tests/slow-cli).
using System.Globalization;

namespace RegulatedSpace
{
    public enum BootRunStep { Waits, Runs, Over }

    public static class BootRunFate
    {
        const string Again = " Możesz zmierzyć następny start jeszcze raz.";
        public const string Expired = "Przez 30 dni od kliknięcia nie było nowego zalogowania, więc pomiar startu stracił ważność." + Again;
        public const string Gone = "Zadanie pomiaru zniknęło z Harmonogramu zadań Windowsa, więc start nie został zmierzony." + Again;
        public const string SwitchedOff = "Zadanie pomiaru zostało wyłączone w Harmonogramie zadań Windowsa, więc start nie został zmierzony." + Again;
        public const string Cut = "Pomiar startu urwał się przed końcem, na przykład przez wylogowanie albo wyłączenie komputera, więc nie ma z niego wyniku." + Again;
        public const string NoPlace = "Wyniku pomiaru startu nie udało się zapisać w folderze danych programu. Sprawdź, czy na dysku z Windowsem jest wolne miejsce." + Again;
        public const string Broken = "Pomiar startu przerwał błąd, więc nie ma z niego wyniku." + Again;
        public const string Unreadable = "Zapisu o zamówionym pomiarze startu nie da się odczytać, więc pomiar został anulowany." + Again;
        /// <summary>STATUS_CONTROL_C_EXIT: Windows closed the program because the person was signing out.</summary>
        const int Closed = unchecked((int)0xC000013A);

        /// <summary>
        /// `state` and `result`: null = there is no such task. `trouble`: null = nothing has to be said. A measurement that ended
        /// and has not told the service about it (a shutdown, a service that did not start) leaves the exit code of the agent.
        /// </summary>
        public static BootRunStep Of(int? state, int? result, bool late, out string trouble)
        {
            trouble = null;
            if (state == null || result == null) trouble = late ? Expired : Gone;
            else if (state == TaskRun.Running || state == TaskRun.Queued) return BootRunStep.Runs;
            else if (result != TaskRun.Never) trouble = Ended(result.Value);
            else if (late) trouble = Expired;
            else if (state == TaskRun.Disabled) trouble = SwitchedOff;
            else return BootRunStep.Waits;
            return BootRunStep.Over;
        }

        /// <summary>
        /// null = the result is there, so nothing has to be said. A negative number is not the agent's own: an error of Windows
        /// (0x8…), which did not start it, or what a program killed by an error leaves behind (0xC…, 0xE…).
        /// </summary>
        public static string Ended(int code)
        {
            if (code < 0 && code != Closed)
            {
                string number = " (0x" + code.ToString("X8", CultureInfo.InvariantCulture) + ")";
                return ((uint)code >> 28) == 8 ? "Windows nie uruchomił programu, który mierzy start" + number + ", więc nie ma wyniku." + Again : "Program, który mierzył start, przerwał błąd" + number + ", więc nie ma wyniku." + Again;
            }
            return code == BootRunTask.CodeSaved ? null : code == BootRunTask.CodeNoPlace ? NoPlace : code == BootRunTask.CodeBroken ? Broken : Cut;
        }
    }
}
