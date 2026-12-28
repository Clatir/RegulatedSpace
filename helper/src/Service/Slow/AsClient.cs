// Work with the rights of the client of the pipe instead of Windows' own. The user's registry and folders are full of
// places their programs can turn into links; as the client such a link gives nothing the client did not have.
using System;
using System.Diagnostics;
using System.Runtime.InteropServices;
using System.Security.Principal;
using System.Text;
using Microsoft.Win32;
using Microsoft.Win32.SafeHandles;

namespace RegulatedSpace
{
    /// <summary>The account of the client; valid only while the work given to AsClient.Run lasts.</summary>
    public sealed class ClientAccount
    {
        public readonly string Sid;
        readonly IntPtr token;

        internal ClientAccount(string sid, IntPtr token)
        {
            Sid = sid;
            this.token = token;
        }

        [DllImport("userenv.dll", SetLastError = true, CharSet = CharSet.Unicode)]
        static extern bool ExpandEnvironmentStringsForUser(IntPtr token, string source, StringBuilder target, int size);

        [DllImport("advapi32.dll")]
        static extern int RegOpenUserClassesRoot(IntPtr token, uint options, uint access, out SafeRegistryHandle key);

        /// <summary>HKEY_CLASSES_ROOT as the client sees it: what is registered for the account over what is registered for all.</summary>
        public RegistryKey Classes(RegistryView view)
        {
            const uint KEY_READ = 0x20019;
            SafeRegistryHandle key;
            int e = RegOpenUserClassesRoot(token, 0, KEY_READ | (uint)view, out key);
            if (e == 0) return RegistryKey.FromHandle(key, view);
            key.Dispose();
            throw new UnauthorizedAccessException("rejestr klas konta, błąd " + e);
        }

        [StructLayout(LayoutKind.Sequential)]
        struct GENERIC_MAPPING { public uint Read, Write, Execute, All; }

        [DllImport("advapi32.dll", SetLastError = true)]
        static extern bool AccessCheck(byte[] descriptor, IntPtr token, uint access, ref GENERIC_MAPPING mapping, byte[] privileges, ref int size, out uint granted, out bool allowed);

        /// <summary>Whether Windows would give the client this right to a file or folder with this owner and these rights; `error` = Windows did not answer.</summary>
        public bool May(byte[] descriptor, uint access, ref int error)
        {
            GENERIC_MAPPING files = new GENERIC_MAPPING();
            files.Read = 0x120089;
            files.Write = 0x120116;
            files.Execute = 0x1200A0;
            files.All = 0x1F01FF;
            byte[] privileges = new byte[256];
            int size = privileges.Length;
            uint granted;
            bool allowed;
            if (AccessCheck(descriptor, token, access, ref files, privileges, ref size, out granted, out allowed)) return allowed && (granted & access) == access;
            error = Marshal.GetLastWin32Error();
            return false;
        }

        /// <summary>%APPDATA% of the client, not of the service.</summary>
        public string Expand(string text) { return Expand(token, text); }

        /// <summary>
        /// With the variables of the computer alone, as they are now: the service keeps those from the start of Windows. Outside
        /// the client's rights.
        /// </summary>
        public static string OfComputer(string text) { return Expand(IntPtr.Zero, text); }

        static string Expand(IntPtr token, string text)
        {
            if (text == null || text.IndexOf('%') < 0) return text;
            StringBuilder sb = new StringBuilder(32 * 1024);
            return ExpandEnvironmentStringsForUser(token, text, sb, sb.Capacity) ? sb.ToString() : text;
        }
    }

    public static class AsClient
    {
        const uint TOKEN_DUPLICATE = 2, TOKEN_IMPERSONATE = 4, TOKEN_QUERY = 8;
        const int TokenUser = 1, TokenImpersonationLevel = 9;
        const int SecurityImpersonation = 2;

        [DllImport("advapi32.dll", SetLastError = true)] static extern bool ImpersonateNamedPipeClient(SafePipeHandle pipe);
        [DllImport("advapi32.dll", SetLastError = true)] static extern bool RevertToSelf();
        [DllImport("kernel32.dll")] static extern IntPtr GetCurrentThread();
        [DllImport("advapi32.dll", SetLastError = true)] static extern bool OpenThreadToken(IntPtr thread, uint access, bool asSelf, out IntPtr token);
        [DllImport("advapi32.dll", SetLastError = true)] static extern bool GetTokenInformation(IntPtr token, int what, byte[] info, int size, out int needed);

        /// <summary>
        /// Everything the work needs is loaded before the first client: a library looked for as the client would be looked
        /// for on the client's own letters of disks.
        /// </summary>
        public static void Prepare()
        {
            foreach (Type t in new[] { typeof(AsClient), typeof(ClientAccount), typeof(RawKey), typeof(NtFile), typeof(Native) }) Marshal.PrelinkAll(t);
            FileVersionInfo.GetVersionInfo(Places.System32 + "\\kernel32.dll");
        }

        static Refusal No(string detail)
        {
            Log.Warn("podszycie pod klienta: " + detail);
            return new Refusal(Codes.Refused, "Windows nie potwierdził, na jakim koncie działa program. Nic nie zostało zmienione.");
        }

        public static void Run(SafePipeHandle pipe, Action<ClientAccount> work)
        {
            if (!ImpersonateNamedPipeClient(pipe)) throw No("błąd " + Marshal.GetLastWin32Error());
            IntPtr token = IntPtr.Zero;
            string wrong;
            try
            {
                string sid;
                wrong = Look(out token, out sid);
                if (wrong == null) work(new ClientAccount(sid, token));
            }
            finally
            {
                if (token != IntPtr.Zero) Native.CloseHandle(token);
                // Going on with somebody else's identity, or not knowing with whose, is worse than ending.
                if (!RevertToSelf()) Environment.FailFast("RegulatedSpace: nie udało się wrócić na konto usługi.");
            }
            if (wrong != null) throw No(wrong);
        }

        /// <summary>Whose identity this thread has now, and whether it is one to act with; null = all is well.</summary>
        static string Look(out IntPtr token, out string sid)
        {
            sid = null;
            if (!OpenThreadToken(GetCurrentThread(), TOKEN_QUERY | TOKEN_IMPERSONATE | TOKEN_DUPLICATE, true, out token)) return "żeton, błąd " + Marshal.GetLastWin32Error();
            byte[] b = new byte[4];
            int needed;
            // Without the right to impersonate, Windows lowers the level and says nothing.
            if (!GetTokenInformation(token, TokenImpersonationLevel, b, b.Length, out needed)) return "poziom żetonu, błąd " + Marshal.GetLastWin32Error();
            if (BitConverter.ToInt32(b, 0) < SecurityImpersonation) return "poziom żetonu " + BitConverter.ToInt32(b, 0);
            sid = Folders.PersonSid(SidOf(token));
            return sid == null ? "to nie konto osoby" : null;
        }

        static string SidOf(IntPtr token)
        {
            int needed;
            GetTokenInformation(token, TokenUser, null, 0, out needed);
            if (needed <= 0) return null;
            byte[] b = new byte[needed];
            if (!GetTokenInformation(token, TokenUser, b, b.Length, out needed)) return null;
            // TOKEN_USER: a pointer to the identifier, its attributes, and then the identifier itself.
            return new SecurityIdentifier(b, IntPtr.Size == 8 ? 16 : 8).Value;
        }
    }
}
