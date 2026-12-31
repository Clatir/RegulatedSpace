// A ticket is one operation the service has prepared and Windows has to consent to (T4). The service writes it into a folder
// only administrators can open; rs-admin takes it, once and within 10 minutes, when its description is the one the consent
// window showed.
using System;
using System.Collections.Generic;
using System.IO;
using System.Text;
using Microsoft.Win32.SafeHandles;

namespace RegulatedSpace
{
    public class Ticket
    {
        public string Id, Kind, Summary, Version;
        public long CreatedAtMs;
        /// <summary>The whole ticket as read, with what the operation added to it.</summary>
        public Dictionary<string, object> Body;
        public string Text;
    }

    public static class Tickets
    {
        public const long ValidMs = 10 * 60 * 1000;
        const string LocalSystem = "S-1-5-18";
        /// <summary>The ending of a ticket and of the consent rs-admin has turned it into (QuarantineConsent).</summary>
        const string Asked = ".json";
        public const string Allowed = ".allowed";
        /// <summary>What rs-admin signs. A ticket under the name of a consent is none, although the owner of both can be trusted.</summary>
        public const string Consent = "zgoda";

        public static long NowMs()
        {
            return (DateTime.UtcNow.Ticks - 621355968000000000L) / 10000;
        }

        public static bool ValidId(string id)
        {
            if (id == null || id.Length != 32) return false;
            foreach (char c in id) if (!((c >= '0' && c <= '9') || (c >= 'a' && c <= 'f'))) return false;
            return true;
        }

        /// <summary>A text that goes into a command line between quotes unchanged, and into a window without hiding anything.</summary>
        public static bool ValidSummary(string text)
        {
            return QuarantineWords.Valid(text);
        }

        /// <summary>The service's side; the owner of the file (LocalSystem) is the proof that it came from there.</summary>
        public static Ticket Create(string kind, string summary)
        {
            return Create(kind, summary, new JObj());
        }

        /// <summary>`body` = what the operation needs beside its description; its keys must not be those of the ticket itself.</summary>
        public static Ticket Create(string kind, string summary, JObj body)
        {
            if (!ValidSummary(summary)) throw new Refusal(Codes.Argument, "Nieprawidłowy opis operacji.");
            DropExpired();
            Ticket t = new Ticket();
            t.Id = Guid.NewGuid().ToString("N");
            t.Kind = kind;
            t.Summary = summary;
            t.Version = Build.Version;
            t.CreatedAtMs = NowMs();
            byte[] b = Lines.Bytes(Json.Write(body.Set("id", t.Id).Set("kind", kind).Set("summary", summary).Set("version", t.Version).Set("createdAt", t.CreatedAtMs)));
            using (SafeFileHandle folder = Folders.Look(Places.Tickets))
            {
                SafeFileHandle h;
                int status = NtFile.Open(folder, t.Id + Asked, Native.FILE_WRITE_DATA | Native.FILE_READ_ATTRIBUTES, NtFile.FILE_CREATE,
                    NtFile.FILE_NON_DIRECTORY_FILE, 0, Folders.Descriptor("O:SYG:SYD:P(A;;FA;;;SY)(A;;FA;;;BA)"), out h);
                if (status < 0) throw NtFile.Error(status, "bilet");
                using (FileStream f = new FileStream(h, FileAccess.Write, 4096, false))
                {
                    f.Write(b, 0, b.Length);
                    f.Flush(true);
                }
            }
            return t;
        }

        /// <summary>
        /// rs-admin's side: reads and removes the ticket, then checks it. Throws Stop; a taken ticket never comes back.
        /// `summary` null = the command line has numbers instead, and the caller compares them.
        /// </summary>
        public static Ticket Take(string id, string summary)
        {
            Ticket t = Take(id, Asked, delegate(SafeFileHandle h)
            {
                System.Security.Principal.SecurityIdentifier owner = Folders.SecurityOf(h, 1).Owner;
                return owner != null && owner.Value == LocalSystem ? null : "obcy właściciel";
            });
            if (summary != null && !string.Equals(t.Summary, summary, StringComparison.Ordinal)) throw new Stop(ExitCode.OtherSummary, "opis z wiersza poleceń");
            return t;
        }

        /// <summary>The service's side of a consent: the same, for the ticket rs-admin has signed.</summary>
        public static Ticket TakeAllowed(string id)
        {
            return Take(id, Allowed, Folders.DistrustRights);
        }

        static Ticket Take(string id, string ending, Func<SafeFileHandle, string> distrust)
        {
            if (!ValidId(id)) throw new Stop(ExitCode.Arguments, "numer biletu");
            Dictionary<string, object> o;
            string text;
            using (SafeFileHandle folder = Folders.Look(Places.Tickets))
            {
                if (folder == null) throw new Stop(ExitCode.NoTicket, "brak folderu biletów");
                SafeFileHandle h;
                int status = NtFile.Open(folder, id + ending, Native.FILE_READ_DATA | Native.FILE_READ_ATTRIBUTES | Native.READ_CONTROL | Native.DELETE, NtFile.FILE_OPEN,
                    NtFile.FILE_NON_DIRECTORY_FILE | NtFile.FILE_OPEN_REPARSE_POINT, 0, null, out h);
                if (status < 0) throw new Stop(ExitCode.NoTicket, NtFile.Error(status, "bilet").Message);
                using (h)
                {
                    string why = distrust(h);
                    // Opened alone and removed before anything happens: two programs cannot run one ticket.
                    status = NtFile.Delete(h);
                    if (status < 0) throw new Stop(ExitCode.NoTicket, NtFile.Error(status, "zużycie biletu").Message);
                    if (why != null) throw new Stop(ExitCode.NotFromService, "prawa biletu: " + why);
                    using (FileStream f = new FileStream(h, FileAccess.Read, 4096, false))
                    using (StreamReader r = new StreamReader(f, new UTF8Encoding(false, true)))
                    {
                        try
                        {
                            text = r.ReadToEnd().TrimEnd('\n');
                            if (ending == Allowed) text = Json.Str(Signature.Open(Consent, text), "ticket") ?? "";
                            o = Json.ParseObject(text);
                        }
                        catch (FormatException e) { throw new Stop(ExitCode.NotFromService, e.Message); }
                    }
                }
            }
            Ticket t = new Ticket();
            t.Body = o;
            t.Text = text;
            t.Id = Json.Str(o, "id");
            t.Kind = Json.Str(o, "kind");
            t.Summary = Json.Str(o, "summary");
            t.Version = Json.Str(o, "version");
            t.CreatedAtMs = Json.Long(o, "createdAt", 0);
            if (t.Id != id) throw new Stop(ExitCode.NotFromService, "numer w bilecie");
            if (t.Version != Build.Version) throw new Stop(ExitCode.OtherVersion, "bilet wersji " + t.Version);
            long age = NowMs() - t.CreatedAtMs;
            if (age < 0 || age > ValidMs) throw new Stop(ExitCode.Expired, "wiek biletu " + age + " ms");
            return t;
        }

        /// <summary>Tickets nobody used in time and results nobody asked about; also those of a previous run of the service. What rs-admin still works with it holds open, so that stays.</summary>
        public static void DropExpired()
        {
            foreach (string f in Directory.GetFiles(Places.Tickets))
            {
                if (!Array.Exists(new[] { Asked, Allowed, CleanTickets.FreedEnding, PurgeSteps.Going, PurgeSteps.Ending }, delegate(string ending) { return f.EndsWith(ending, StringComparison.OrdinalIgnoreCase); })) continue;
                try { if (File.GetCreationTimeUtc(f) < DateTime.UtcNow.AddMilliseconds(-ValidMs) || File.GetCreationTimeUtc(f) > DateTime.UtcNow.AddMinutes(1)) File.Delete(f); }
                catch (IOException) { }
                catch (UnauthorizedAccessException) { }
            }
        }
    }
}
