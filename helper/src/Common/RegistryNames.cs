// The names in a registry key somebody else writes to. .NET counts them first and then reads that many, so one that goes
// in between ends the whole reading with „No more data is available”.
using System;
using System.IO;
using Microsoft.Win32;

namespace RegulatedSpace
{
    public static class RegistryNames
    {
        const int Tries = 10;

        public static string[] Keys(RegistryKey k) { return Steady(k.GetSubKeyNames); }

        public static string[] Values(RegistryKey k) { return Steady(k.GetValueNames); }

        /// <summary>The first reading nothing has gone from.</summary>
        public static string[] Steady(Func<string[]> read)
        {
            for (int left = Tries; ; left--)
            {
                try { return read(); }
                catch (IOException) { if (left == 1) throw; }
            }
        }
    }
}
