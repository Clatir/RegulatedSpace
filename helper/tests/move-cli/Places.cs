// Protected.cs asks for the program's own folders; the rules tested here do not depend on them.
namespace RegulatedSpace
{
    public static class Places
    {
        public static string Programs { get { return "C:\\Program Files\\RegulatedSpace"; } }
        public static string Data { get { return "C:\\ProgramData\\RegulatedSpace"; } }
        public static string Windows { get { return "C:\\Windows"; } }
        public static string ProgramData { get { return "C:\\ProgramData"; } }
        public static string Profile(string owner) { return null; }
    }
}
