// Who made a program, as its file says. Not proof (no signature is checked), so it only describes, warns and refuses.
namespace RegulatedSpace
{
    /// <summary>
    /// Three answers: a name, nobody (the file was read and names no one, or there is no file) and not known. A file that could
    /// not be read may be security all the same, so the third one never passes for the second.
    /// </summary>
    public sealed class Maker
    {
        public static readonly Maker Nobody = new Maker(null, null), Unread = new Maker(null, null);

        /// <summary>null = nobody, or not known.</summary>
        public readonly string Name;
        /// <summary>Built together with Windows, wherever it lies.</summary>
        public readonly bool OfWindows;

        public Maker(string name, string version)
        {
            Name = name;
            OfWindows = version != null && version.IndexOf("WinBuild", System.StringComparison.OrdinalIgnoreCase) >= 0;
        }
    }
}
