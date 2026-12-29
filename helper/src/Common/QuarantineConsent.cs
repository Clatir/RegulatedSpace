// The consent of Windows to take what the account itself could not move, or to put a thing back where it could not write
// (docs/kontrakty.md 6). The service writes a ticket, rs-admin turns it into this file, and the service moves exactly what it
// names. rs-admin itself moves nothing: one program with one set of rules does that.
using System.Collections.Generic;
using System.IO;
using Microsoft.Win32.SafeHandles;

namespace RegulatedSpace
{
    public static class QuarantineConsent
    {
        public const string Out = "take", Back = "back";
        /// <summary>To remove for good what lies on a network disk: there only the account itself can do it (NetTickets).</summary>
        public const string Net = "net";
        /// <summary>The key of the ticket with the account that asked.</summary>
        public const string Client = "client";
        const string Rights = "O:BAG:BAD:P(A;;FA;;;SY)(A;;FA;;;BA)";

        /// <summary>rs-admin's side: the ticket is genuine and used up by now, so its text goes on, signed, under another name.</summary>
        public static int Give(Ticket t)
        {
            byte[] b = Lines.Bytes(Signature.Seal(Tickets.Consent, new JObj().Set("ticket", t.Text)));
            using (SafeFileHandle folder = Folders.Look(Places.Tickets))
            {
                SafeFileHandle h;
                int status = NtFile.Open(folder, t.Id + Tickets.Allowed, Native.FILE_WRITE_DATA | Native.FILE_READ_ATTRIBUTES, NtFile.FILE_CREATE, NtFile.FILE_NON_DIRECTORY_FILE, 0, Folders.Descriptor(Rights), out h);
                if (status < 0) throw NtFile.Error(status, "zgoda");
                using (FileStream f = new FileStream(h, FileAccess.Write, 4096, false))
                {
                    f.Write(b, 0, b.Length);
                    f.Flush(true);
                }
            }
            return ExitCode.Ok;
        }

        /// <summary>The service's side: used up before anything moves. `kind` = Out, Back or Net, `client` = the account that asks now.</summary>
        public static Ticket Take(string id, string kind, string client)
        {
            try
            {
                Ticket t = Tickets.TakeAllowed(id);
                if (t.Kind != kind) throw new Stop(ExitCode.UnknownKind, t.Kind);
                if (client == null || Json.Str(t.Body, Client) != client) throw new Refusal(Codes.Refused, "Tę operację przygotowano na innym koncie Windowsa. Nic nie zostało zmienione.");
                return t;
            }
            catch (Stop e)
            {
                Log.Warn("zgoda " + e.Code + ": " + e.Message);
                throw new Refusal(ExitCode.ProtocolCode(e.Code), ExitCode.Text(e.Code));
            }
        }
    }
}
