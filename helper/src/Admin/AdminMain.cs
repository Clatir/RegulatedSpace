// rs-admin.exe: one operation Windows has to consent to every time (D24). What to do is in the ticket the service wrote;
// this program only checks that the ticket is genuine, fresh and the one the consent window described.
using System;
using System.IO;

namespace RegulatedSpace
{
    public static class AdminProgram
    {
        public static int Main(string[] args)
        {
            int code;
            try
            {
                Hardening.Apply();
                code = Run(args);
            }
            catch (Stop e)
            {
                Log.Error(e.Code + ": " + e.Message);
                code = e.Code;
            }
            catch (Exception e)
            {
                Log.Error(e.ToString());
                code = ExitCode.Unexpected;
            }
            try
            {
                byte[] b = Lines.Bytes(Json.Write(new JObj().Set("code", code).Set("text", ExitCode.Text(code))));
                using (Stream o = Console.OpenStandardOutput()) o.Write(b, 0, b.Length);
            }
            catch (IOException) { }
            return code;
        }

        static int Run(string[] args)
        {
            if (!Hardening.Elevated()) return ExitCode.NotElevated;
            if (AccountTraps.Inside() != null) return ExitCode.Trapped;
            bool purge = args.Length > 0 && args[0] == QuarantinePurge.Kind;
            if (!purge && (args.Length != 5 || args[0] != "run" || args[1] != "--ticket" || args[3] != "--summary")) return ExitCode.Arguments;
            string why = Folders.Hold();
            if (why != null) return ExitCode.NotFromService;
            Log.Init(Places.LogFolder + "\\admin.log");
            if (purge) return QuarantinePurge.Run(args);
            Ticket ticket = Tickets.Take(args[2], args[4]);
            Log.Info("bilet " + ticket.Id + ", rodzaj " + ticket.Kind);
            switch (ticket.Kind)
            {
                case QuarantinePurge.Kind: return QuarantinePurge.Run(ticket);
                case CleanTickets.Components:
                case CleanTickets.OldWindows:
                case CleanTickets.Bin: return WindowsCleanup.Run(ticket);
                case "service.set": return ServiceChange.Set(ticket);
                case "service.undo": return ServiceChange.Undo(ticket);
                case "service.stop": return ServiceChange.OnlyStop(ticket);
                case "process.end": return ProcessEnd.Run(ticket);
                case QuarantineConsent.Out:
                case QuarantineConsent.Back: return QuarantineConsent.Give(ticket);
                case QuarantineConsent.Net: return QuarantineConsent.Give(ticket);
#if RS_TEST
                case "test":
                    return ExitCode.Ok;
#endif
                default:
                    return ExitCode.UnknownKind;
            }
        }
    }
}
