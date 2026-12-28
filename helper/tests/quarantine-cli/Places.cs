// The places of a made-up computer in place of helper/src/Common/Places.cs, which asks Windows: with them the first guard
// (Protected) is tested on Linux too.
namespace RegulatedSpace
{
    public static class Places
    {
        public const string Windows = "C:\\Windows", ProgramData = "C:\\ProgramData", Programs = "C:\\Program Files\\RegulatedSpace", Data = "C:\\ProgramData\\RegulatedSpace";
        public static string Profile(string sid) { return "C:\\Users\\Test"; }
    }
}
