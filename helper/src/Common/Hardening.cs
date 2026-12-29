// The first lines of every program with rights: nothing is loaded from the folder of the program, the current folder or
// PATH, and no text depends on the regional settings of the account.
using System;
using System.Globalization;
using System.Runtime.InteropServices;
using System.Security.Principal;
using System.Threading;

namespace RegulatedSpace
{
    public static class Hardening
    {
        const uint LOAD_LIBRARY_SEARCH_SYSTEM32 = 0x800;
        const int ProcessImageLoadPolicy = 10;
        /// <summary>NoRemoteImages, NoLowMandatoryLabelImages, PreferSystem32Images.</summary>
        const uint ImageLoadFlags = 7;

        public static void Apply()
        {
            Native.SetDefaultDllDirectories(LOAD_LIBRARY_SEARCH_SYSTEM32);
            uint flags = ImageLoadFlags;
            Native.SetProcessMitigationPolicy(ProcessImageLoadPolicy, ref flags, new IntPtr(4));
            Environment.CurrentDirectory = Places.System32;
            Culture();
        }

        public static void Culture()
        {
            Thread.CurrentThread.CurrentCulture = CultureInfo.InvariantCulture;
            Thread.CurrentThread.CurrentUICulture = CultureInfo.InvariantCulture;
            CultureInfo.DefaultThreadCurrentCulture = CultureInfo.InvariantCulture;
            CultureInfo.DefaultThreadCurrentUICulture = CultureInfo.InvariantCulture;
        }

        /// <summary>
        /// An elevated administrator. The manifest already asks for it, but a program started with __COMPAT_LAYER=RunAsInvoker
        /// runs without the consent, so the token is checked too.
        /// </summary>
        public static bool Elevated()
        {
            IntPtr token;
            if (!Native.OpenProcessToken(Native.GetCurrentProcess(), 0x0008, out token)) return false;
            try
            {
                int elevated, ret;
                if (!Native.GetTokenInformation(token, 20, out elevated, 4, out ret) || elevated == 0) return false;
            }
            finally { Native.CloseHandle(token); }
            using (WindowsIdentity me = WindowsIdentity.GetCurrent())
                return new WindowsPrincipal(me).IsInRole(WindowsBuiltInRole.Administrator);
        }

        /// <summary>Turns on a privilege the token holds; false = it does not hold it.</summary>
        public static bool Privilege(string name) { return Change(name, 2); }

        /// <summary>Takes a privilege out of the token until the end of the process.</summary>
        public static void GiveUp(string name) { Change(name, 4); }

        static bool Change(string name, uint how)
        {
            IntPtr token;
            if (!Native.OpenProcessToken(Native.GetCurrentProcess(), 0x0028, out token)) return false;
            try
            {
                TOKEN_PRIVILEGE p = new TOKEN_PRIVILEGE();
                p.Count = 1;
                p.Attributes = how;
                if (!Native.LookupPrivilegeValue(null, name, out p.Luid)) return false;
                return Native.AdjustTokenPrivileges(token, false, ref p, 0, IntPtr.Zero, IntPtr.Zero) && Marshal.GetLastWin32Error() == 0;
            }
            finally { Native.CloseHandle(token); }
        }
    }
}
