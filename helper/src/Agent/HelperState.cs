// Is the helper installed, and is it the one this program brings? Read from what an ordinary account can see: the settings
// of the service and the version in the file it runs.
using System;
using System.IO;

namespace RegulatedSpace
{
    public static class HelperState
    {
        public static void Fill(JObj r)
        {
            string bundled = HelperVersion.Of(Path.Combine(AppDomain.CurrentDomain.BaseDirectory, Names.SetupExe));
            string installed = HelperVersion.Of(Places.ServiceExe), admin = HelperVersion.Of(Places.AdminExe);
            ServiceState s = ServiceControl.Look();
            string state, detail = null;
            if (!s.Exists) { state = "missing"; installed = null; }
            else if (!s.Allowed) { state = "error"; detail = "Pomocnika zainstalowało inne konto Windowsa. Instalacja z tego konta przejmie go dla siebie."; }
            else if (installed == null) { state = "error"; detail = "Usługa pomocnika jest, ale brakuje jej programu. Zainstaluj pomocnika jeszcze raz."; }
            else if (s.Command != null && !string.Equals(s.Command, "\"" + Places.ServiceExe + "\"", StringComparison.OrdinalIgnoreCase)) { state = "error"; detail = "Usługa pomocnika uruchamia inny program niż powinna. Zainstaluj pomocnika jeszcze raz."; }
            else if (s.Disabled) { state = "error"; detail = "Usługa pomocnika jest wyłączona w Windowsie. Zainstaluj pomocnika jeszcze raz."; }
            // Two different versions: an update was cut off between the two files.
            else if (admin != installed) { state = "outdated"; detail = ExitCode.Text(ExitCode.OtherVersion); }
            else state = bundled != null && HelperVersion.Compare(installed, bundled) < 0 ? "outdated" : "ready";
            // rs-setup of this program would refuse, so nobody is sent to it. The account that has the helper goes on working with a
            // newer one that is whole: commands are only added, and what one side does not know it refuses.
            string lowest = HelperVersion.Lowest();
            if (s.Exists && state != "ready" && bundled != null && HelperVersion.Compare(lowest, bundled) > 0)
            {
                state = "newer";
                detail = s.Allowed
                    ? "Pomocnik nie działa, a jego pliki są nowsze (wersja " + lowest + ") niż ten program, więc ten program go nie naprawi. Zaktualizuj program."
                    : "Na tym komputerze jest już nowszy pomocnik (wersja " + lowest + "), zainstalowany przez inne konto Windowsa. Zaktualizuj program na tym koncie.";
            }
            if (state == "ready" && installed == Build.Version && !MeasuresFrames())
                detail = "Programu mierzącego klatki gier (PresentMon) brakuje albo został zmieniony, więc nagrania nie mają klatek. Zainstaluj pomocnika ponownie.";
            r.Set("state", state).Set("installed", installed).Set("bundled", bundled).Set("detail", detail);
        }

        /// <summary>Everything else of the helper works without it. One of another version has another file, which this one does not know.</summary>
        static bool MeasuresFrames()
        {
            try
            {
                using (PresentMonFile.Hold(Places.PresentMon)) return true;
            }
            catch (IOException) { return false; }
        }
    }
}
