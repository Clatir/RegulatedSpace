// system.facts: settings of Windows that explain a slow start or a slow game. Read, never judged and never changed here.
using System;
using System.Collections.Generic;
using System.Reflection;
using System.Runtime.InteropServices;
using System.Text;
using Microsoft.Win32;

namespace RegulatedSpace
{
    public static class SystemFacts
    {
        const int SystemCodeIntegrityInformation = 103;
        const uint HvciRunning = 0x400;

        [DllImport("ntdll.dll")]
        static extern uint NtQuerySystemInformation(int what, uint[] buffer, int size, out int needed);
        [DllImport("powrprof.dll")]
        static extern uint PowerGetActiveScheme(IntPtr root, out IntPtr scheme);
        [DllImport("powrprof.dll", CharSet = CharSet.Unicode)]
        static extern uint PowerReadFriendlyName(IntPtr root, IntPtr scheme, IntPtr group, IntPtr setting, byte[] text, ref uint size);
        [DllImport("kernel32.dll")]
        static extern IntPtr LocalFree(IntPtr memory);

        public static void Fill(JObj r)
        {
            long total, used;
            ProcessTable.Memory(out total, out used);
            r.Set("hypervisor", Hypervisor()).Set("coreIsolation", CoreIsolation()).Set("fastStartup", FastStartup()).Set("powerPlan", PowerPlan())
                .Set("memoryTotal", total).Set("memoryUsed", used).Set("virtualBox", VirtualBox());
        }

        /// <summary>From WMI: Windows itself runs under a hypervisor (Hyper-V, memory integrity, WSL).</summary>
        static object Hypervisor()
        {
            object locator = null;
            try
            {
                locator = Activator.CreateInstance(Type.GetTypeFromProgID("WbemScripting.SWbemLocator"));
                object service = locator.GetType().InvokeMember("ConnectServer", BindingFlags.InvokeMethod, null, locator, new object[] { ".", "root\\cimv2" });
                object found = service.GetType().InvokeMember("ExecQuery", BindingFlags.InvokeMethod, null, service, new object[] { "SELECT HypervisorPresent FROM Win32_ComputerSystem" });
                foreach (object row in (System.Collections.IEnumerable)found)
                    return Convert.ToBoolean(row.GetType().InvokeMember("HypervisorPresent", BindingFlags.GetProperty, null, row, null));
                return null;
            }
            catch (TargetInvocationException) { return null; }
            catch (COMException) { return null; }
            catch (InvalidCastException) { return null; }
            finally { if (locator != null) Marshal.ReleaseComObject(locator); }
        }

        static object CoreIsolation()
        {
            uint[] b = { 8, 0 };
            int needed;
            return NtQuerySystemInformation(SystemCodeIntegrityInformation, b, 8, out needed) == 0 ? (object)((b[1] & HvciRunning) != 0) : null;
        }

        public static object FastStartup()
        {
            using (RegistryKey power = Registry.LocalMachine.OpenSubKey("SYSTEM\\CurrentControlSet\\Control\\Power"))
            using (RegistryKey session = Registry.LocalMachine.OpenSubKey("SYSTEM\\CurrentControlSet\\Control\\Session Manager\\Power"))
            {
                object hibernation = power == null ? null : power.GetValue("HibernateEnabled"), fast = session == null ? null : session.GetValue("HiberbootEnabled");
                // It is made of hibernation, so without it the switch has no effect.
                if (hibernation is int && (int)hibernation == 0 || fast is int && (int)fast == 0) return false;
                return fast is int && hibernation is int ? (object)true : null;
            }
        }

        static string PowerPlan()
        {
            IntPtr scheme;
            if (PowerGetActiveScheme(IntPtr.Zero, out scheme) != 0) return null;
            try
            {
                byte[] text = new byte[2048];
                uint size = (uint)text.Length;
                if (PowerReadFriendlyName(IntPtr.Zero, scheme, IntPtr.Zero, IntPtr.Zero, text, ref size) != 0) return null;
                string s = Encoding.Unicode.GetString(text, 0, (int)size).TrimEnd('\0').Trim();
                return s.Length == 0 ? null : s;
            }
            finally { LocalFree(scheme); }
        }

        /// <summary>Running machines, each a process that may start a second one of the same name: counted by the first.</summary>
        static JObj VirtualBox()
        {
            Dictionary<long, ProcessState> all = ProcessTable.Read();
            long machines = 0, memory = 0;
            foreach (ProcessState p in all.Values)
            {
                if (!Machine(p)) continue;
                memory += p.PrivateBytes;
                ProcessState parent;
                if (!all.TryGetValue(p.Parent, out parent) || !Machine(parent) || parent.Created > p.Created) machines++;
            }
            return machines == 0 ? null : new JObj().Set("running", machines).Set("memoryBytes", memory);
        }

        static bool Machine(ProcessState p)
        {
            return string.Equals(p.Name, "VirtualBoxVM.exe", StringComparison.OrdinalIgnoreCase) || string.Equals(p.Name, "VBoxHeadless.exe", StringComparison.OrdinalIgnoreCase);
        }
    }
}
