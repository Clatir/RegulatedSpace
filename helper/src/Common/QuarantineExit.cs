// The codes and exit codes that only the quarantine has. ExitCode.Text (Codes.cs) does not know them yet: until it asks here,
// the window gets the number alone.
namespace RegulatedSpace
{
    public static class QuarantineExit
    {
        /// <summary>The disk no longer says what the scan or the ticket says; nothing was done.</summary>
        public const string Changed = "zmienione";
        /// <summary>A program has it open.</summary>
        public const string InUse = "uzywane";

        public const int OtherContent = 50;
        public const int PartlyRemoved = 51;
        public const int Busy = 52;

        /// <summary>null = not one of these.</summary>
        public static string Text(int code)
        {
            switch (code)
            {
                case OtherContent: return "Zawartość kwarantanny zmieniła się od przygotowania operacji. Nic nie zostało usunięte. Zacznij jeszcze raz.";
                case PartlyRemoved: return "Części rzeczy nie udało się usunąć i nadal leżą w kwarantannie. Możesz je przywrócić albo usunąć jeszcze raz.";
                case Busy: return "Trwa inna operacja na kwarantannie. Nic nie zostało usunięte. Spróbuj za chwilę.";
                default: return null;
            }
        }

        public static string ProtocolCode(int code)
        {
            switch (code)
            {
                case OtherContent: return Changed;
                case PartlyRemoved: return Codes.Failed;
                case Busy: return Codes.Busy;
                default: return null;
            }
        }
    }
}
