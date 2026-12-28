// All services as Windows' service manager has them right now: their state and the process each lives in.
using System;
using System.Collections.Generic;
using System.ComponentModel;
using System.Runtime.InteropServices;

namespace RegulatedSpace
{
    public sealed class ServiceNow
    {
        public string Key, Name;
        public uint Type, State, Pid;

        /// <summary>A copy Windows makes of a user's service at every logon, with a number in its name.</summary>
        public bool Copy { get { return (Type & 0x80) != 0; } }
    }

    public static class ServiceTable
    {
        const uint ENUMERATE = 4, WIN32 = 0x30, ALL_STATES = 3, ACTIVE = 1, ENUMERATE_DEPENDENTS = 8;
        const int MoreData = 234;

        [DllImport("advapi32.dll", SetLastError = true, CharSet = CharSet.Unicode)]
        static extern bool EnumServicesStatusEx(ServiceHandle manager, int level, uint type, uint state, IntPtr buffer, int size, out int needed, out int count, ref int resume, string group);
        [DllImport("advapi32.dll", SetLastError = true, CharSet = CharSet.Unicode)]
        static extern bool EnumDependentServices(ServiceHandle service, uint state, IntPtr buffer, int size, out int needed, out int count);

        /// <summary>ENUM_SERVICE_STATUS(_PROCESS): two pointers and the numbers, padded to the size of a pointer.</summary>
        static void Take(IntPtr buffer, int count, int numbers, List<ServiceNow> all)
        {
            int step = (2 * IntPtr.Size + 4 * numbers + IntPtr.Size - 1) / IntPtr.Size * IntPtr.Size, first = 2 * IntPtr.Size;
            for (int i = 0; i < count; i++)
            {
                IntPtr at = new IntPtr(buffer.ToInt64() + (long)i * step);
                ServiceNow s = new ServiceNow();
                s.Key = Marshal.PtrToStringUni(Marshal.ReadIntPtr(at));
                s.Name = Marshal.PtrToStringUni(Marshal.ReadIntPtr(at, IntPtr.Size));
                if (string.IsNullOrEmpty(s.Name)) s.Name = s.Key;
                s.Type = (uint)Marshal.ReadInt32(at, first);
                s.State = (uint)Marshal.ReadInt32(at, first + 4);
                if (numbers > 7) s.Pid = (uint)Marshal.ReadInt32(at, first + 28);
                all.Add(s);
            }
        }

        public static List<ServiceNow> All()
        {
            List<ServiceNow> all = new List<ServiceNow>();
            using (ServiceHandle manager = ServiceControl.OpenSCManager(null, null, ServiceControl.SC_MANAGER_CONNECT | ENUMERATE))
            {
                if (manager.IsInvalid) throw new Win32Exception();
                int size = 256 * 1024, resume = 0;
                IntPtr b = Marshal.AllocHGlobal(size);
                try
                {
                    while (true)
                    {
                        int needed, count;
                        bool last = EnumServicesStatusEx(manager, 0, WIN32, ALL_STATES, b, size, out needed, out count, ref resume, null);
                        if (!last && Marshal.GetLastWin32Error() != MoreData) throw new Win32Exception();
                        Take(b, count, 9, all);
                        if (last) return all;
                    }
                }
                finally { Marshal.FreeHGlobal(b); }
            }
        }

        /// <summary>The services that need this one and are not stopped, also those that need it only through another.</summary>
        public static List<string> Needing(ServiceHandle manager, string key)
        {
            List<ServiceNow> all = new List<ServiceNow>();
            using (ServiceHandle s = ServiceControl.OpenService(manager, key, ENUMERATE_DEPENDENTS))
            {
                if (s.IsInvalid) throw new Win32Exception();
                int needed, count;
                if (EnumDependentServices(s, ACTIVE, IntPtr.Zero, 0, out needed, out count)) return new List<string>();
                while (true)
                {
                    if (Marshal.GetLastWin32Error() != MoreData) throw new Win32Exception();
                    int size = needed + 4096;
                    IntPtr b = Marshal.AllocHGlobal(size);
                    try
                    {
                        if (!EnumDependentServices(s, ACTIVE, b, size, out needed, out count)) continue;
                        Take(b, count, 7, all);
                        return all.ConvertAll(delegate(ServiceNow x) { return x.Name; });
                    }
                    finally { Marshal.FreeHGlobal(b); }
                }
            }
        }
    }
}
