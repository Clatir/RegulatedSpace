// The line of the journal about a cleaning Windows did after its consent (docs/kontrakty.md 6). The space is won by then, so
// nothing here may fail the cleaning or make the window wait: when the service is at work on the quarantine, the line waits
// beside the tickets, and the service takes it with the next thing it does there.
using System;
using System.Collections.Generic;
using System.IO;
using System.Text;

namespace RegulatedSpace
{
    public static class CleanJournal
    {
        const string Waiting = ".cleaned";
        const int WaitMs = 2000;

        /// <summary>`freed` = what clean.result says as well; null = nobody knows.</summary>
        public static void Add(string ticketId, string kind, List<string> letters, long? freed, int code)
        {
            try
            {
                JObj line = QuarantineJournal.Cleaned(CleanWords.Done(kind, letters, code), freed, CleanWords.Well(code));
                using (QuarantineLock held = QuarantineLock.ForJournal(WaitMs)) if (held != null && QuarantineJournal.TryAddCleaned(line)) return;
                File.WriteAllText(Places.Tickets + "\\" + ticketId + Waiting, Json.Write(line), new UTF8Encoding(false));
            }
            catch (Exception e) { Log.Error("dziennik po sprzątaniu: " + e.Message); }
        }

        /// <summary>For the service, which holds the lock.</summary>
        public static void Collect()
        {
            try
            {
                List<string> told = null;
                foreach (string f in Directory.GetFiles(Places.Tickets, "*" + Waiting))
                {
                    Dictionary<string, object> line = null;
                    try { line = Json.ParseObject(File.ReadAllText(f, Encoding.UTF8)); }
                    catch (FormatException e) { Log.Warn("wpis o sprzątaniu: " + e.Message); }
                    // One that cannot be read will not get better.
                    string id = line == null ? null : Json.Str(line, "id");
                    if (id != null && told == null) told = QuarantineJournal.Read();
                    // The program may have ended after the line was written and before its file was gone.
                    if (id == null || Said(told, id) || QuarantineJournal.TryAddCleaned(line)) File.Delete(f);
                }
            }
            catch (IOException e) { Log.Warn("wpis o sprzątaniu: " + e.Message); }
            catch (UnauthorizedAccessException e) { Log.Warn("wpis o sprzątaniu: " + e.Message); }
        }

        static bool Said(List<string> lines, string id) { return lines.Exists(delegate(string line) { return line.Contains("\"id\":\"" + id + "\""); }); }
    }
}
