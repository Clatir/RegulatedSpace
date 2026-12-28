// The power mode of Settings (not the power plan, which is another switch) and whether the computer runs from its battery.
using System;
using System.Runtime.InteropServices;
using System.Threading;

namespace RegulatedSpace
{
    public static class PowerMode
    {
        delegate void Told(int mode, IntPtr context);

        [DllImport("powrprof.dll")] static extern int PowerRegisterForEffectivePowerModeNotifications(uint version, Told told, IntPtr context, out IntPtr handle);
        [DllImport("powrprof.dll")] static extern int PowerUnregisterFromEffectivePowerModeNotifications(IntPtr handle);
        [DllImport("kernel32.dll")] static extern bool GetSystemPowerStatus(byte[] status);

        const uint V2 = 2;
        const int WaitMs = 2000;

        /// <summary>EFFECTIVE_POWER_MODE as a word of ours; null = Windows does not say (a server never does).</summary>
        public static string Read()
        {
            int mode = -1;
            IntPtr handle;
            using (ManualResetEvent said = new ManualResetEvent(false))
            {
                // Windows calls once right after the registration, from a thread of its own.
                Told told = delegate(int m, IntPtr context)
                {
                    mode = m;
                    said.Set();
                };
                try { if (PowerRegisterForEffectivePowerModeNotifications(V2, told, IntPtr.Zero, out handle) != 0) return null; }
                catch (EntryPointNotFoundException) { return null; }
                said.WaitOne(WaitMs);
                // Waits for a call under way, so `told` and `said` are not used after this.
                PowerUnregisterFromEffectivePowerModeNotifications(handle);
                GC.KeepAlive(told);
            }
            switch (mode)
            {
                case 0: return "oszczedzanie-baterii";
                case 1: return "oszczedny";
                case 2: return "zrownowazony";
                case 3: case 4: return "wydajny";
                case 5: return "gra";
                default: return null;
            }
        }

        /// <summary>null = Windows does not know.</summary>
        public static bool? OnBattery()
        {
            byte[] s = new byte[12];
            return !GetSystemPowerStatus(s) || s[0] > 1 ? null : (bool?)(s[0] == 0);
        }
    }
}
