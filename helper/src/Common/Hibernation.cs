// Hibernation of Windows: whether its file is there, of what kind, and switching it. Windows keeps the switch in the registry
// even where it cannot make the file, so what counts here is the file the kernel says it has.
using System;
using System.Collections.Generic;
using System.ComponentModel;
using System.IO;
using System.Runtime.InteropServices;
using Microsoft.Win32;

namespace RegulatedSpace
{
    public static class Hibernation
    {
        [DllImport("powrprof.dll")] static extern uint CallNtPowerInformation(int what, byte[] given, int givenSize, byte[] taken, int takenSize);

        const int SystemPowerCapabilities = 4, SystemReserveHiberFile = 10;
        /// <summary>SYSTEM_POWER_CAPABILITIES: its size and where the fields lie.</summary>
        const int CapabilitiesSize = 76, SystemS4 = 6, HiberFilePresent = 8, HiberFileType = 22;
        const string Power = "SYSTEM\\CurrentControlSet\\Control\\Power";
        const int MostSeconds = 60, MostRounds = 3;

        static byte[] Capabilities()
        {
            byte[] b = new byte[CapabilitiesSize];
#if RS_TEST
            if (HibernationStand.There)
            {
                b[SystemS4] = 1;
                b[HiberFilePresent] = (byte)HibernationStand.At(0);
                b[HiberFileType] = (byte)HibernationStand.At(1);
                return b;
            }
#endif
            uint status = CallNtPowerInformation(SystemPowerCapabilities, null, 0, b, b.Length);
            if (status != 0) throw new Win32Exception("stan zasilania, błąd 0x" + status.ToString("X8"));
            return b;
        }

        /// <summary>Whether this computer can hibernate at all; many virtual machines and some boards cannot.</summary>
        public static bool Possible() { return Capabilities()[SystemS4] != 0; }

        public static bool On() { return Capabilities()[HiberFilePresent] != 0; }

        /// <summary>As HibernationState writes it: „wl” alone when Windows does not say which file it has.</summary>
        public static string Now() { return On() ? HibernationState.Text(true, Kind(), Percent()) ?? HibernationState.On : HibernationState.Off; }

        /// <summary>HibernationState.Reduced or Full; anything else = not known.</summary>
        public static int Kind()
        {
            int kind = Capabilities()[HiberFileType];
#if RS_TEST
            if (HibernationStand.There) return kind;
#endif
            // Not every kernel fills the field in; powercfg writes the same number here.
            return kind != 0 ? kind : Number("HiberFileType", 0);
        }

        static int Percent()
        {
#if RS_TEST
            if (HibernationStand.There) return HibernationStand.At(2);
#endif
            return Number("HiberFileSizePercent", 0);
        }

        /// <summary>−1 = it is there and is no number.</summary>
        static int Number(string name, int none)
        {
            using (RegistryKey k = Registry.LocalMachine.OpenSubKey(Power))
            {
                object v = k == null ? "" : k.GetValue(name);
                return v == null ? none : v as int? ?? -1;
            }
        }

        /// <summary>The file as it lies on the disk; null = there is none. Its folder is asked, because nobody may open it.</summary>
        public static long? FileBytes()
        {
            foreach (FileInfo f in new DirectoryInfo(Places.SystemDrive + "\\").GetFiles("hiberfil.sys")) return f.Length;
            return null;
        }

        static uint Reserve(bool on)
        {
#if RS_TEST
            if (HibernationStand.There) return HibernationStand.Put(0, on ? 1 : 0);
#endif
            if (!Hardening.Privilege("SeCreatePagefilePrivilege")) Log.Warn("brak uprawnienia SeCreatePagefilePrivilege");
            return CallNtPowerInformation(SystemReserveHiberFile, new[] { (byte)(on ? 1 : 0) }, 1, null, 0);
        }

        static void Run(string step)
        {
            if (step == "on" || step == "off")
            {
                uint status = Reserve(step == "on");
                if (status == 0) return;
                // Windows writes the switch down before it finds out that it cannot make the file.
                if (step == "on") Reserve(false);
                Log.Warn("hibernacja, " + step + ": 0x" + status.ToString("X8"));
                throw new Refusal(Codes.Failed, step == "on" ? "Windows nie włączył hibernacji. Najczęstszy powód to za mało wolnego miejsca na dysku z Windowsem." : "Windows nie wyłączył hibernacji. Nic się nie zmieniło.");
            }
#if RS_TEST
            int code = HibernationStand.There ? HibernationStand.Step(step) : Programs.HibernationFile(step, MostSeconds);
#else
            int code = Programs.HibernationFile(step, MostSeconds);
#endif
            if (code != 0) throw new Refusal(Codes.Failed, "Hibernacja jest włączona, ale Windows nie przywrócił poprzedniego rodzaju jej pliku.");
        }

        /// <summary>`left`: told what there is after each step.</summary>
        public static void Put(string wanted, Action<string> left)
        {
            for (int round = 0; ; round++)
            {
                List<string> steps = HibernationState.Steps(Now(), wanted);
                if (steps.Count == 0) return;
                if (round == MostRounds) throw new Refusal(Codes.Failed, "Windows przyjął zmianę hibernacji, ale jej stan jest inny, niż miał być.");
                foreach (string s in steps)
                {
                    Run(s);
                    if (left != null) left(Now());
                }
            }
        }
    }

#if RS_TEST
    /// <summary>
    /// A virtual machine cannot hibernate. A file of four numbers in the helper's own folder stands in for what Windows says:
    /// whether hibernation is on, the kind of its file (0 = it does not say), its percent, and 1 when it takes no other kind.
    /// </summary>
    static class HibernationStand
    {
        static string Paper { get { return Places.Data + "\\hibernacja.txt"; } }
        public static bool There { get { return File.Exists(Paper); } }
        static int[] Read() { return Array.ConvertAll<string, int>(File.ReadAllText(Paper).Trim().Split(' '), int.Parse); }
        public static int At(int which) { return Read()[which]; }

        public static uint Put(int which, int value)
        {
            int[] all = Read();
            all[which] = value;
            File.WriteAllText(Paper, string.Join(" ", all));
            return 0;
        }

        /// <summary>What powercfg makes of it: a size of its own is always the full file.</summary>
        public static int Step(string step)
        {
            if (At(3) != 0) return 1;
            int percent;
            if (step.StartsWith("size ", StringComparison.Ordinal) && int.TryParse(step.Substring(5), out percent)) Put(2, percent);
            else Put(1, step == "type reduced" ? HibernationState.Reduced : HibernationState.Full);
            if (At(2) != 0) Put(1, HibernationState.Full);
            return 0;
        }
    }
#endif
}
