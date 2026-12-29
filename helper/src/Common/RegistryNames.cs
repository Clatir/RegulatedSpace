// The names in a registry key somebody else writes to. .NET counts them first and then reads that many, so one that goes
// in between ends the whole reading with „No more data is available”.
using System;
using System.IO;
using System.Threading;
using Microsoft.Win32;

namespace RegulatedSpace
{
    public static class RegistryNames
    {
        const int NoMoreItems = 259, Tries = 50;

        public static string[] Keys(RegistryKey k) { return Steady(k.GetSubKeyNames); }

        public static string[] Values(RegistryKey k) { return Steady(k.GetValueNames); }

        /// <summary>The first reading nothing has gone from. The pause is for a program that removes many names one after another.</summary>
        public static string[] Steady(Func<string[]> read)
        {
            for (int left = Tries; ; left--)
            {
                try { return read(); }
                catch (IOException e) { if (e.HResult != NoMoreItems || left == 1) throw; }
                Thread.Sleep(1);
            }
        }
    }
}
