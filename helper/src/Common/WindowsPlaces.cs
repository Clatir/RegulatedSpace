// The only places inside the Windows folder, and in its data in ProgramData, from which things may go to the quarantine and
// come back: those of the cleaning catalog (src/shared/catalog, checked by a test). The folder itself always stays; WinSxS is
// never among them, Windows cleans it. No call of Windows: tests/unit/quarantine-rules.test.ts.
using System;

namespace RegulatedSpace
{
    public static class WindowsPlaces
    {
        /// <summary>Below the Windows folder; what lies in them may go.</summary>
        static readonly string[] Folders =
        {
            "Temp",
            "ServiceProfiles\\NetworkService\\AppData\\Local\\Microsoft\\Windows\\DeliveryOptimization\\Cache",
            "SoftwareDistribution\\DeliveryOptimization\\Cache",
            "SoftwareDistribution\\Download",
            "Minidump",
            "LiveKernelReports",
            "Logs\\CBS",
            "Logs\\DISM"
        };

        static readonly string[] Files = { "MEMORY.DMP" };

        /// <summary>Below ProgramData: the reports about errors of programs, the only data of Windows there that may go.</summary>
        static readonly string[] Reports = { "Microsoft\\Windows\\WER\\ReportArchive", "Microsoft\\Windows\\WER\\ReportQueue" };

        /// <summary>`path` is a full path, already without „..” and short names (PathGuard).</summary>
        public static bool Allowed(string path, string windows, string programData)
        {
            foreach (string f in Files) if (string.Equals(path, windows + "\\" + f, StringComparison.OrdinalIgnoreCase)) return true;
            return In(path, windows, Folders) || In(path, programData, Reports);
        }

        /// <summary>Below one of the folders; the folder itself stays.</summary>
        static bool In(string path, string top, string[] folders)
        {
            foreach (string f in folders)
            {
                string folder = top + "\\" + f + "\\";
                if (path.Length > folder.Length && path.StartsWith(folder, StringComparison.OrdinalIgnoreCase)) return true;
            }
            return false;
        }
    }
}
