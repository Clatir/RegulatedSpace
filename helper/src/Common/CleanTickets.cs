// The three cleanings Windows does with its own tools (docs/kontrakty.md 8). Each needs a ticket and the consent; nothing
// from the ticket reaches a command line.
using System;
using System.Collections.Generic;
using System.IO;
using System.Text;

namespace RegulatedSpace
{
    public static class CleanTickets
    {
        public const string Components = "component-cleanup", OldWindows = "windows-old", Bin = "recycle-bin";

        public static bool Known(string kind) { return kind == Components || kind == OldWindows || kind == Bin; }

        /// <summary>What the consent window shows.</summary>
        static string Summary(string what, string letter, List<BinOfDisk> bins)
        {
            if (what == Components) return "Sprzątanie zastąpionych wersji składników Windowsa, bez cofnięcia";
            if (what == OldWindows) return "Usunięcie poprzedniego Windowsa z dysku " + letter + ":, bez cofnięcia";
            List<string> disks = new List<string>();
            foreach (BinOfDisk b in bins) disks.Add(b.Letter + ":");
            return "Opróżnienie Kosza na dysku " + string.Join(", ", disks.ToArray()) + ", bez cofnięcia";
        }

        /// <summary>The service's side of `clean.ticket`.</summary>
        public static void Create(Dictionary<string, object> args, JObj r)
        {
            string what = Json.Str(args, "what");
            if (!Known(what)) throw new Refusal(Codes.Argument, "Nie ma takiego sprzątania.");
            JObj body = new JObj();
            List<BinOfDisk> bins = null;
            if (what == Bin)
            {
                bins = Bins(args);
                List<object> list = new List<object>();
                foreach (BinOfDisk b in bins)
                {
                    Volumes.NeedInternalNtfs(b.Letter);
                    list.Add(new JObj().Set("letter", b.Letter).Set("seenAt", b.SeenAt));
                }
                body.Set("bins", list);
            }
            string letter = null;
            if (what == OldWindows)
            {
                letter = Json.Str(args, "letter");
                long seenAt = Json.Long(args, "seenAt", 0);
                if (!Volumes.Letter(letter) || seenAt <= 0) throw new Refusal(Codes.Argument, "Brakuje dysku, z którego ma zniknąć poprzedni Windows.");
                int code = CheckOldWindows(letter, seenAt);
                if (code != ExitCode.Ok) throw new Refusal(ExitCode.ProtocolCode(code), ExitCode.Text(code));
                body.Set("letter", letter).Set("seenAt", seenAt);
            }
            if (what != Bin)
            {
                long wait = Json.Long(args, "waitSeconds", 0);
                if (wait < LeastWait || wait > MostWait) throw new Refusal(Codes.Argument, "Nieprawidłowy czas czekania na narzędzie Windowsa.");
                body.Set("waitSeconds", wait);
            }
            string summary = Summary(what, letter, bins);
            r.Set("ticketId", Tickets.Create(what, summary, body).Id).Set("summary", summary);
        }

        // How long the window waits for a tool of Windows. After it the tool works on and the window says so.
        const int LeastWait = 5, MostWait = 60 * 60;

        public static int WaitSeconds(Dictionary<string, object> body) { return (int)Math.Max(LeastWait, Math.Min(MostWait, Json.Long(body, "waitSeconds", LeastWait))); }

        static string OldWindowsOf(string letter) { return letter + ":\\Windows.old"; }

        public static bool HasOldWindows(string letter) { return Directory.Exists(OldWindowsOf(letter)); }

        /// <summary>
        /// Asked by the service before the consent and by rs-admin after it. Disk Cleanup goes through every disk of the
        /// computer, so another „Windows.old” would go with the one the window showed: then nothing is done.
        /// </summary>
        public static int CheckOldWindows(string letter, long seenAt)
        {
            if (!string.Equals(letter + ":", Places.SystemDrive, StringComparison.OrdinalIgnoreCase)) throw new Refusal(Codes.Refused, "Poprzedniego Windowsa program usuwa tylko z dysku z Windowsem.");
            if (!HasOldWindows(letter)) return ExitCode.NothingToClean;
            if ((Directory.GetCreationTimeUtc(OldWindowsOf(letter)).Ticks - 621355968000000000L) / 10000 >= seenAt) return ExitCode.OldWindowsNew;
            foreach (DriveInfo d in DriveInfo.GetDrives())
            {
                string other = d.Name.Substring(0, 1).ToUpperInvariant();
                if (other != letter && (d.DriveType == DriveType.Fixed || d.DriveType == DriveType.Removable) && HasOldWindows(other)) return ExitCode.OldWindowsOn(other);
            }
            return ExitCode.Ok;
        }

        /// <summary>`bins: {letter, seenAt}[]`, each disk once.</summary>
        public static List<BinOfDisk> Bins(Dictionary<string, object> args)
        {
            object v;
            List<object> list = args.TryGetValue("bins", out v) ? v as List<object> : null;
            if (list == null || list.Count == 0 || list.Count > 26) throw new Refusal(Codes.Argument, "Brakuje dysków, których Kosz ma być opróżniony.");
            List<BinOfDisk> bins = new List<BinOfDisk>();
            foreach (object o in list)
            {
                Dictionary<string, object> i = o as Dictionary<string, object>;
                BinOfDisk b = new BinOfDisk();
                b.Letter = i == null ? null : Json.Str(i, "letter");
                b.SeenAt = i == null ? 0 : Json.Long(i, "seenAt", 0);
                if (!Volumes.Letter(b.Letter) || b.SeenAt <= 0) throw new Refusal(Codes.Argument, "Nieprawidłowy dysk Kosza.");
                b.Letter = b.Letter.ToUpperInvariant();
                foreach (BinOfDisk other in bins) if (other.Letter == b.Letter) throw new Refusal(Codes.Argument, "Ten sam dysk jest podany dwa razy.");
                bins.Add(b);
            }
            return bins;
        }

        // How much space was won cannot come back through the consent window (it returns one number, the exit code), so
        // rs-admin leaves it beside the tickets, where only the service and administrators reach.
        public const string FreedEnding = ".freed";

        static string ResultOf(string ticketId) { return Places.Tickets + "\\" + ticketId + FreedEnding; }

        public static void SaveFreed(string ticketId, long freed)
        {
            try { File.WriteAllText(ResultOf(ticketId), freed.ToString(System.Globalization.CultureInfo.InvariantCulture), Encoding.ASCII); }
            catch (IOException e) { Log.Warn("ile się zwolniło: " + e.Message); }
        }

        /// <summary>`clean.result`: read once. No number = nie wiadomo.</summary>
        public static void Freed(Dictionary<string, object> args, JObj r)
        {
            string id = Json.Str(args, "ticketId");
            if (!Tickets.ValidId(id)) throw new Refusal(Codes.Argument, "Nieprawidłowy numer operacji.");
            string file = ResultOf(id);
            if (!File.Exists(file)) return;
            long n;
            if (long.TryParse(File.ReadAllText(file, Encoding.ASCII), System.Globalization.NumberStyles.AllowLeadingSign, System.Globalization.CultureInfo.InvariantCulture, out n)) r.Set("freed", n);
            File.Delete(file);
        }
    }
}
