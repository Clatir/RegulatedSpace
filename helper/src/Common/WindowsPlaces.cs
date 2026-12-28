// The only places inside the Windows folder from which things may go to the quarantine: those of the cleaning catalog
// (src/shared/catalog, checked by a test). The folder itself always stays; WinSxS is never among them, Windows cleans it.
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

        /// <summary>`path` is a full path, already without „..” and short names (PathGuard).</summary>
        public static bool Allowed(string path)
        {
            string windows = Places.Windows + "\\";
            if (!path.StartsWith(windows, StringComparison.OrdinalIgnoreCase)) return false;
            string below = path.Substring(windows.Length);
            foreach (string f in Files) if (string.Equals(below, f, StringComparison.OrdinalIgnoreCase)) return true;
            foreach (string f in Folders)
                if (below.Length > f.Length + 1 && below.StartsWith(f + "\\", StringComparison.OrdinalIgnoreCase)) return true;
            return false;
        }
    }
}
