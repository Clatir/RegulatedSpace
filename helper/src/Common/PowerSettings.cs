// The power plan of the Control Panel and the power mode of Settings: two switches of Windows, each with a value of its own.
// The agent reads them for the window, the service reads them again before it changes one.
using System;
using System.Collections.Generic;
using System.ComponentModel;
using System.Runtime.InteropServices;
using System.Text;

namespace RegulatedSpace
{
    public sealed class PowerPlan
    {
        /// <summary>Its GUID, in small letters and without braces, as everywhere here.</summary>
        public string Id;
        public string Name;
    }

    public static class PowerSettings
    {
        [DllImport("powrprof.dll")] static extern uint PowerEnumerate(IntPtr root, IntPtr scheme, IntPtr group, uint access, uint index, byte[] found, ref uint size);
        [DllImport("powrprof.dll")] static extern uint PowerReadFriendlyName(IntPtr root, ref Guid scheme, IntPtr group, IntPtr setting, byte[] text, ref uint size);
        [DllImport("powrprof.dll")] static extern uint PowerGetActiveScheme(IntPtr root, out IntPtr scheme);
        [DllImport("powrprof.dll")] static extern uint PowerSetActiveScheme(IntPtr root, ref Guid scheme);
        // Windows 11 keeps one mode for the mains and one for the battery; an older Windows has none of these four.
        [DllImport("powrprof.dll")] static extern uint PowerGetUserConfiguredACPowerMode(out Guid mode);
        [DllImport("powrprof.dll")] static extern uint PowerGetUserConfiguredDCPowerMode(out Guid mode);
        [DllImport("powrprof.dll")] static extern uint PowerSetUserConfiguredACPowerMode(ref Guid mode);
        [DllImport("powrprof.dll")] static extern uint PowerSetUserConfiguredDCPowerMode(ref Guid mode);
        [DllImport("kernel32.dll")] static extern bool GetSystemPowerStatus(byte[] status);
        [DllImport("kernel32.dll")] static extern IntPtr LocalFree(IntPtr memory);

        const uint AccessScheme = 16, ByPolicy = 1260, NoMoreItems = 259;
        /// <summary>More than anybody has; Windows would have to go on for ever.</summary>
        const int MostPlans = 100;

        /// <summary>The plan the modes are made for: with another one Settings offers no mode.</summary>
        public const string Balanced = "381b4222-f694-41f0-9685-ff5bb260df2e";

        /// <summary>The words of the protocol and what Windows calls them.</summary>
        static readonly string[][] Modes =
        {
            new[] { "oszczedny", "961cc777-2547-4f9d-8174-7d86181b8a7a" },
            new[] { "zrownowazony", "00000000-0000-0000-0000-000000000000" },
            new[] { "wydajny", "ded574b5-45a0-4f42-8737-46345c09c238" }
        };

        public static List<object> ModeWords()
        {
            List<object> all = new List<object>();
            foreach (string[] m in Modes) all.Add(m[0]);
            return all;
        }

        /// <summary>null = a word that is none of ours.</summary>
        public static string ModeId(string word)
        {
            foreach (string[] m in Modes) if (m[0] == word) return m[1];
            return null;
        }

        /// <summary>null = a mode this program does not know.</summary>
        public static string ModeWord(string id)
        {
            foreach (string[] m in Modes) if (m[1] == id) return m[0];
            return null;
        }

        static string Text(Guid g) { return g.ToString("D"); }

        static void Need(uint error, string what)
        {
            if (error == ByPolicy) throw new Refusal(Codes.Refused, what + " ustawia administrator tego komputera (zasady grupy), więc program go nie zmieni.");
            if (error != 0) throw new Win32Exception((int)error);
        }

#if RS_TEST
        /// <summary>For the test: a plan Windows does not list.</summary>
        public static string Hidden;
#endif

        /// <summary>In the order Windows lists them.</summary>
        public static List<PowerPlan> Plans()
        {
            List<PowerPlan> all = new List<PowerPlan>();
            for (uint i = 0; i < MostPlans; i++)
            {
                byte[] b = new byte[16];
                uint size = (uint)b.Length;
                uint error = PowerEnumerate(IntPtr.Zero, IntPtr.Zero, IntPtr.Zero, AccessScheme, i, b, ref size);
                if (error == NoMoreItems) break;
                if (error != 0) throw new Win32Exception((int)error);
                Guid id = new Guid(b);
                PowerPlan p = new PowerPlan();
                p.Id = Text(id);
                p.Name = NameOf(id) ?? p.Id;
#if RS_TEST
                if (p.Id == Hidden) continue;
#endif
                all.Add(p);
            }
            return all;
        }

        static string NameOf(Guid id)
        {
            byte[] text = new byte[2048];
            uint size = (uint)text.Length;
            if (PowerReadFriendlyName(IntPtr.Zero, ref id, IntPtr.Zero, IntPtr.Zero, text, ref size) != 0) return null;
            string s = Encoding.Unicode.GetString(text, 0, (int)Math.Min(size, (uint)text.Length)).TrimEnd('\0').Trim();
            return s.Length == 0 ? null : s;
        }

        /// <summary>The plan in use.</summary>
        public static string Plan()
        {
            IntPtr scheme;
            uint error = PowerGetActiveScheme(IntPtr.Zero, out scheme);
            if (error != 0) throw new Win32Exception((int)error);
            try { return Text((Guid)Marshal.PtrToStructure(scheme, typeof(Guid))); }
            finally { LocalFree(scheme); }
        }

        /// <summary>What Windows does not take in full is no change: the plan is read once more.</summary>
        public static void SetPlan(string id)
        {
            Guid g = new Guid(id);
            Need(PowerSetActiveScheme(IntPtr.Zero, ref g), "Plan zasilania");
            if (Plan() != id) throw new Refusal(Codes.Failed, "Windows przyjął plan zasilania, ale nadal używa innego.");
        }

        /// <summary>null = Windows does not know.</summary>
        public static bool? OnBattery()
        {
            byte[] s = new byte[12];
            return !GetSystemPowerStatus(s) || s[0] > 1 ? null : (bool?)(s[0] == 0);
        }

        /// <summary>Whether there is a battery at all, so that the second mode ever counts; null = not known.</summary>
        public static bool? HasBattery()
        {
            const byte none = 128, unknown = 255;
            byte[] s = new byte[12];
            return !GetSystemPowerStatus(s) || s[1] == unknown ? null : (bool?)((s[1] & none) == 0);
        }

        /// <summary>What the person chose for the mains or for the battery; null = this Windows has no such switch.</summary>
        public static string Mode(bool battery)
        {
            Guid g;
            uint error;
            try { error = battery ? PowerGetUserConfiguredDCPowerMode(out g) : PowerGetUserConfiguredACPowerMode(out g); }
            catch (EntryPointNotFoundException) { return null; }
            if (error != 0) throw new Win32Exception((int)error);
            return Text(g);
        }

        public static void SetMode(bool battery, string id)
        {
            Guid g = new Guid(id);
            Need(battery ? PowerSetUserConfiguredDCPowerMode(ref g) : PowerSetUserConfiguredACPowerMode(ref g), "Tryb zasilania");
            if (Mode(battery) != id) throw new Refusal(Codes.Failed, "Windows przyjął tryb zasilania, ale nadal używa innego.");
        }
    }
}
