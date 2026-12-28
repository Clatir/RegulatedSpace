// Whose computer session this is. The consent may come from another account (an administrator's password typed in the
// window of an ordinary user), so the account of this program is not the answer.
using System;
using System.Runtime.InteropServices;
using System.Security.Principal;

namespace RegulatedSpace
{
    public static class SessionOwner
    {
        const int WTSUserName = 5, WTSDomainName = 7;

        [DllImport("wtsapi32.dll", SetLastError = true, CharSet = CharSet.Unicode)] static extern bool WTSQuerySessionInformation(IntPtr server, uint session, int what, out IntPtr text, out int bytes);
        [DllImport("wtsapi32.dll")] static extern void WTSFreeMemory(IntPtr memory);
        [DllImport("wtsapi32.dll", SetLastError = true, CharSet = CharSet.Unicode)] static extern bool WTSEnumerateProcesses(IntPtr server, int reserved, int version, out IntPtr processes, out int count);

        [StructLayout(LayoutKind.Sequential)]
        struct WTS_PROCESS_INFO
        {
            public uint SessionId, ProcessId;
            public IntPtr Name, Sid;
        }

        static string Ask(uint session, int what)
        {
            IntPtr p;
            int bytes;
            if (!WTSQuerySessionInformation(IntPtr.Zero, session, what, out p, out bytes)) return null;
            try { return Marshal.PtrToStringUni(p); }
            finally { WTSFreeMemory(p); }
        }

        /// <summary>The SID of the person signed in to this session; null = nobody, or not known.</summary>
        public static string Sid()
        {
            uint session;
            if (!Native.ProcessIdToSessionId(Native.GetCurrentProcessId(), out session)) return null;
            return ByName(session) ?? ByShell(session);
        }

        static string ByName(uint session)
        {
            string user = Ask(session, WTSUserName), domain = Ask(session, WTSDomainName);
            if (string.IsNullOrEmpty(user)) return null;
            try { return Folders.PersonSid(new NTAccount(domain, user).Translate(typeof(SecurityIdentifier)).Value); }
            catch (SystemException) { return null; }
        }

        /// <summary>An account of the cloud may have a name Windows cannot turn into a SID: then the account of the session's desktop.</summary>
        static string ByShell(uint session)
        {
            IntPtr list;
            int count;
            if (!WTSEnumerateProcesses(IntPtr.Zero, 0, 1, out list, out count)) return null;
            try
            {
                int size = Marshal.SizeOf(typeof(WTS_PROCESS_INFO));
                string found = null;
                for (int i = 0; i < count; i++)
                {
                    WTS_PROCESS_INFO p = (WTS_PROCESS_INFO)Marshal.PtrToStructure(IntPtr.Add(list, i * size), typeof(WTS_PROCESS_INFO));
                    if (p.SessionId != session || p.Sid == IntPtr.Zero) continue;
                    // Windows starts sihost.exe for the person who signed in. A second one under another account is somebody's trick or
                    // „run as”: then nobody is the answer.
                    if (!string.Equals(Marshal.PtrToStringUni(p.Name), "sihost.exe", StringComparison.OrdinalIgnoreCase)) continue;
                    string sid = Folders.PersonSid(new SecurityIdentifier(p.Sid).Value);
                    if (sid == null) continue;
                    if (found != null && found != sid) return null;
                    found = sid;
                }
                return found;
            }
            finally { WTSFreeMemory(list); }
        }
    }
}
