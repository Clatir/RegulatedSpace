// startup.impact: what each program used of the last start, from the file Windows keeps for the client's account. An older
// measurement is not passed off as the last one.
using System;
using System.Collections.Generic;
using System.IO;

namespace RegulatedSpace
{
    public static class StartupImpact
    {
        const long MaxFile = 16 * 1024 * 1024;

        public static void Fill(Client c, Dictionary<string, object> args, JObj r)
        {
            List<object> rows = new List<object>(), gaps = new List<object>();
            r.Set("rows", rows).Set("gaps", gaps);
            string sid = Changes.SidOf(c), folder = Places.System32 + "\\wdi\\LogFiles\\StartupInfo";
            FileInfo newest = null;
            if (Directory.Exists(folder))
                foreach (FileInfo f in new DirectoryInfo(folder).GetFiles(sid + "_StartupInfo*.xml"))
                    if (newest == null || f.LastWriteTimeUtc > newest.LastWriteTimeUtc) newest = f;
            if (newest == null)
            {
                gaps.Add("Windows nie zapisał pomiaru programów przy starcie dla tego konta.");
                return;
            }
            long? last = BootHistory.Last();
            if (last == null)
            {
                gaps.Add("Nie wiadomo, z którego startu Windowsa jest ostatni pomiar programów.");
                return;
            }
            if (Tickets.NowMs() - (long)(DateTime.UtcNow - newest.LastWriteTimeUtc).TotalMilliseconds < last.Value)
            {
                gaps.Add("Windows nie zapisał pomiaru programów przy ostatnim starcie.");
                return;
            }
            try
            {
                if (newest.Length > MaxFile) throw new FormatException("za duży plik");
                foreach (ProgramStart p in StartupInfoFile.Read(StartupInfoFile.Decode(File.ReadAllBytes(newest.FullName))))
                    rows.Add(new JObj().Set("program", p.Program).Set("diskBytes", p.DiskBytes).Set("cpuMs", (p.CpuMicroseconds + 500) / 1000));
            }
            catch (FormatException e)
            {
                Log.Warn(newest.Name + ": " + e.Message);
                gaps.Add("Pomiar programów przy ostatnim starcie jest nieczytelny.");
            }
            catch (IOException e)
            {
                Log.Warn(newest.Name + ": " + e.Message);
                gaps.Add("Windows właśnie zapisuje pomiar programów. Spróbuj za chwilę.");
            }
        }
    }
}
