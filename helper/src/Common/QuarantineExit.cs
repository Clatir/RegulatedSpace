// The codes and exit codes that only the quarantine has; ExitCode (Codes.cs) asks here for those it does not know.
namespace RegulatedSpace
{
    public static class QuarantineExit
    {
        /// <summary>A program has it open.</summary>
        public const string InUse = "uzywane";
        /// <summary>The account itself could not move it, or not put it there, so Windows has to consent (q.allow, q.allowBack).</summary>
        public const string Rights = "uprawnienia";
        /// <summary>Its disk has not one free block, so nothing can be written there (DiskFull).</summary>
        public const string Full = "pelny";
        /// <summary>Nobody can say where the thing is; the window then says neither that it stayed nor that it is gone (src/shared/bin.ts, UNKNOWN).</summary>
        public const string Unknown = "nie-wiadomo";
        /// <summary>Some of it is gone for good and the rest lies in the quarantine.</summary>
        public const string Partly = "czesciowo";
        /// <summary>The person has ended it; the same word as in src/shared/bin.ts (STOPPED).</summary>
        public const string Ended = "przerwane";

        public const int OtherContent = 50;
        public const int PartlyRemoved = 51;
        public const int Busy = 52;
        /// <summary>The quarantine of a share that is a disk of this computer (NetKept).</summary>
        public const int OnShare = 53;
        public const int Stopped = 54;

        /// <summary>null = not one of these.</summary>
        public static string Text(int code)
        {
            switch (code)
            {
                case OtherContent: return "Zawartość kwarantanny zmieniła się od przygotowania operacji. Nic nie zostało usunięte. Zacznij jeszcze raz.";
                case PartlyRemoved: return "Części rzeczy nie udało się usunąć i nadal leżą w kwarantannie. Możesz je przywrócić albo usunąć jeszcze raz.";
                case Stopped: return "Przerwano. To, co nie zdążyło zniknąć, nadal leży w kwarantannie.";
                case OnShare: return "Na dysku tego komputera, udostępnionym w sieci, leży kwarantanna, a w niej Twoje rzeczy (folder „" + Names.NetQuarantine + "”). Pomocnik zostaje: najpierw przywróć je albo usuń trwale na ekranie „Kwarantanna”. Jeśli ich tam nie widzisz, podłącz ten dysk w Windowsie jako dysk sieciowy.";
                case Busy: return "Trwa inna operacja na kwarantannie. Nic nie zostało usunięte. Spróbuj za chwilę.";
                default: return null;
            }
        }

        public static string ProtocolCode(int code)
        {
            switch (code)
            {
                case OtherContent: return Codes.Changed;
                case PartlyRemoved: return Partly;
                case Busy: return Codes.Busy;
                case OnShare: return Codes.Refused;
                case Stopped: return Ended;
                default: return null;
            }
        }
    }
}
