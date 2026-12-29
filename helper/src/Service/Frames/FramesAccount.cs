// The account PresentMon works on: LocalService, without its privileges. Windows lets it follow the events of graphics, and
// it can write to none of the folders of people or of the helper.
using System;
using System.ComponentModel;
using System.Runtime.InteropServices;
using System.Security.Principal;

namespace RegulatedSpace
{
    public sealed class FramesAccount : IDisposable
    {
        const uint LOGON_SERVICE = 5, DISABLE_MAX_PRIVILEGE = 1;
        const string LocalService = "S-1-5-19", ToLogOn = "SeTcbPrivilege";

        [DllImport("advapi32.dll", SetLastError = true, CharSet = CharSet.Unicode)]
        static extern bool LogonUser(string user, string domain, string password, uint type, uint provider, out IntPtr token);
        [DllImport("advapi32.dll", SetLastError = true)]
        static extern bool CreateRestrictedToken(IntPtr token, uint flags, uint disableCount, IntPtr disable, uint deleteCount, IntPtr delete, uint restrictCount, IntPtr restrict, out IntPtr restricted);

        public IntPtr Token { get; private set; }

        /// <summary>
        /// Taken when the service starts, before the first client: the privilege it needs is given up for good right after, so no
        /// command ever works with it. null = Windows did not give the account; the frames are then not measured and the rest works.
        /// </summary>
        public static FramesAccount Take()
        {
            try
            {
                Hardening.Privilege(ToLogOn);
                IntPtr whole, bare;
                if (!LogOn(out whole)) throw new Win32Exception(Marshal.GetLastWin32Error());
                try
                {
                    if (!CreateRestrictedToken(whole, DISABLE_MAX_PRIVILEGE, 0, IntPtr.Zero, 0, IntPtr.Zero, 0, IntPtr.Zero, out bare)) throw new Win32Exception(Marshal.GetLastWin32Error());
                }
                finally { Native.CloseHandle(whole); }
                FramesAccount a = new FramesAccount();
                a.Token = bare;
                return a;
            }
            catch (Win32Exception e)
            {
                Log.Warn("konto LocalService: " + e.Message);
                return null;
            }
            finally { Hardening.GiveUp(ToLogOn); }
        }

        /// <summary>Windows knows it by its English name everywhere; by the one of its own language only to be sure.</summary>
        static bool LogOn(out IntPtr token)
        {
            if (LogonUser("LocalService", "NT AUTHORITY", null, LOGON_SERVICE, 0, out token)) return true;
            string[] name;
            try { name = ((NTAccount)new SecurityIdentifier(LocalService).Translate(typeof(NTAccount))).Value.Split('\\'); }
            catch (IdentityNotMappedException) { return false; }
            return name.Length == 2 && LogonUser(name[1], name[0], null, LOGON_SERVICE, 0, out token);
        }

        public void Dispose()
        {
            if (Token != IntPtr.Zero) Native.CloseHandle(Token);
            Token = IntPtr.Zero;
        }
    }
}
