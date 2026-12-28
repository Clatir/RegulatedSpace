// What follows a change of a service: stopping it at once, and starting it again after „Cofnij” when it had been running. Done
// by whoever made the change, the service or rs-admin; what did not work stays in the journal as the note of the change.
using System;
using System.ComponentModel;

namespace RegulatedSpace
{
    public static class ServiceFollow
    {
        static ChangePart Of(ChangeRecord r) { return r.Parts.Count == 1 && r.Parts[0].Kind == ChangePart.Service ? r.Parts[0] : null; }

        /// <summary>Before the change is written down. Whatever breaks off later, the note is true as long as this process runs.</summary>
        public static void Expect(ChangeRecord r)
        {
            ChangePart p = Of(r);
            uint pid = ServicePower.Pid(p.Key);
            p.Running = pid != 0;
            r.Note = r.StopNow && pid != 0 ? "Usługa nadal działa. Zatrzyma się najpóźniej przy wyłączeniu komputera." : null;
            r.NotePid = pid;
        }

        public static bool Stops(ChangeRecord r) { return r.StopNow && Of(r) != null; }

        /// <summary>The note for the change once it is made: null = the service does not run.</summary>
        public static void Stop(ChangeRecord r)
        {
            ChangePart p = Of(r);
            string why = ServicePower.Stop(p.Key);
            r.Note = why == null ? null : why + " Zmiana jej startu jest zapisana.";
            r.NotePid = why == null ? 0 : ServicePower.Pid(p.Key);
        }

        public static bool Starts(ChangeRecord r) { return Of(r) != null && Of(r).Running; }

        /// <summary>The note for the change once it is undone: null = the service runs as it did.</summary>
        public static void Start(ChangeRecord r)
        {
            r.Note = ServicePower.Start(Of(r).Key);
            r.NotePid = 0;
        }

        /// <summary>The note when it is still true; null = there is nothing to say.</summary>
        public static string NoteNow(ChangeRecord r)
        {
            if (r.Note == null || Of(r) == null) return null;
            try { return ServicePower.Pid(Of(r).Key) == r.NotePid ? r.Note : null; }
            // The service is gone, and with it what the note says.
            catch (Win32Exception) { return null; }
        }
    }
}
