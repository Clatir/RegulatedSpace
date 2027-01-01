// The cleanings Windows does with its own tools, as the consent window and the journal say them. Without any call of
// Windows: tests/unit/quarantine-journal.test.ts.
using System;
using System.Collections.Generic;

namespace RegulatedSpace
{
    public static class CleanWords
    {
        public const string Components = "component-cleanup", OldWindows = "windows-old", Bin = "recycle-bin";

        static string Disks(List<string> letters, string one, string many) { return (letters.Count == 1 ? one : many) + string.Join(", ", letters.ConvertAll<string>(delegate(string l) { return l + ":"; }).ToArray()); }

        static string On(List<string> letters) { return Disks(letters, " na dysku ", " na dyskach "); }

        static string From(List<string> letters) { return Disks(letters, " z dysku ", " z dysków "); }

        /// <summary>What the consent window shows.</summary>
        public static string Asked(string kind, List<string> letters)
        {
            const string end = ", bez cofnięcia";
            if (kind == Components) return "Sprzątanie zastąpionych wersji składników Windowsa" + end;
            if (kind == OldWindows) return "Usunięcie poprzedniego Windowsa" + From(letters) + end;
            return "Opróżnienie Kosza" + Disks(letters, " na dysku ", " na dysku ") + end;
        }

        /// <summary>The sentence of the journal, once Windows has worked; `code` = how it ended (ExitCode).</summary>
        public static string Done(string kind, List<string> letters, int code)
        {
            if (code == ExitCode.Ok) return kind == Components ? "Posprzątano zastąpione wersje składników Windowsa" + On(letters) : kind == OldWindows ? "Usunięto poprzedniego Windowsa" + From(letters) : "Opróżniono Kosz" + On(letters);
            string what = kind == Components ? "Sprzątanie zastąpionych wersji składników Windowsa" + On(letters) : kind == OldWindows ? "Usuwanie poprzedniego Windowsa" + From(letters) : "Opróżnianie Kosza" + On(letters);
            return what + (code == ExitCode.StillWorking ? " (Windows jeszcze pracował, gdy program przestał czekać)" : " nie udało się w całości");
        }

        /// <summary>What Windows has not finished has not failed: only the summary says that it still works.</summary>
        public static bool Well(int code) { return code == ExitCode.Ok || code == ExitCode.StillWorking; }

        /// <summary>false = it ended before any tool of Windows was started, so there is nothing to put into the journal.</summary>
        public static bool Worked(int code) { return code != ExitCode.NoTool && code != ExitCode.ToolBusy && code != ExitCode.SelectionLeft; }
    }
}
