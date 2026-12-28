// Is the helper installed, and is it the one this program brings? Read from what an ordinary account can see: the settings
// of the service and the version in the file it runs.
using System;
using System.Diagnostics;
using System.IO;

namespace RegulatedSpace
{
    public static class HelperState
    {
        static string VersionOf(string file)
        {
            return File.Exists(file) ? FileVersionInfo.GetVersionInfo(file).ProductVersion : null;
        }

        /// <summary>Less than zero = `a` is older. Something unreadable is older than everything.</summary>
        static int Compare(string a, string b)
        {
            Version x, y;
            if (!Version.TryParse(a, out x)) return -1;
            if (!Version.TryParse(b, out y)) return 1;
            return x.CompareTo(y);
        }

        public static void Fill(JObj r)
        {
            string bundled = VersionOf(Path.Combine(AppDomain.CurrentDomain.BaseDirectory, Names.SetupExe));
            string installed = VersionOf(Places.ServiceExe), admin = VersionOf(Places.AdminExe);
            ServiceState s = ServiceControl.Look();
            string state, detail = null;
            if (!s.Exists) { state = "missing"; installed = null; }
            else if (!s.Allowed) { state = "error"; detail = "Pomocnika zainstalowało inne konto Windowsa. Instalacja z tego konta przejmie go dla siebie."; }
            else if (installed == null) { state = "error"; detail = "Usługa pomocnika jest, ale brakuje jej programu. Zainstaluj pomocnika jeszcze raz."; }
            else if (s.Command != null && !string.Equals(s.Command, "\"" + Places.ServiceExe + "\"", StringComparison.OrdinalIgnoreCase)) { state = "error"; detail = "Usługa pomocnika uruchamia inny program niż powinna. Zainstaluj pomocnika jeszcze raz."; }
            else if (s.Disabled) { state = "error"; detail = "Usługa pomocnika jest wyłączona w Windowsie. Zainstaluj pomocnika jeszcze raz."; }
            // Two different versions: an update was cut off between the two files.
            else if (admin != installed) { state = "outdated"; detail = ExitCode.Text(ExitCode.OtherVersion); }
            else state = bundled != null && Compare(installed, bundled) < 0 ? "outdated" : "ready";
            r.Set("state", state).Set("installed", installed).Set("bundled", bundled).Set("detail", detail);
        }
    }
}
