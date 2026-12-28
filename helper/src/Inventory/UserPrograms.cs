// The programs the agent starts on the user's ordinary account: the uninstaller an installed program names itself (D28) and a
// browser at the page of its add-ons (D48).
// Part of the agent alone, so the service and rs-admin do not even contain it.
using System;
using System.ComponentModel;
using System.IO;
using System.Runtime.InteropServices;
using System.Text.RegularExpressions;
using System.Threading;

namespace RegulatedSpace
{
    public static class UserPrograms
    {
        const uint SEE_MASK_NOCLOSEPROCESS = 0x40, SEE_MASK_NOASYNC = 0x100, SEE_MASK_FLAG_NO_UI = 0x400;
        const int ERROR_CANCELLED = 1223;
        const int SW_HIDE = 0, SW_SHOWNORMAL = 1;
        static readonly Regex Package = new Regex("^[A-Za-z0-9.-]{3,64}_[0-9.]{1,24}_[a-z0-9]{1,16}_[A-Za-z0-9.-]{0,32}_[a-z0-9]{13}\\z", RegexOptions.CultureInvariant);

        [StructLayout(LayoutKind.Sequential, CharSet = CharSet.Unicode)]
        struct SHELLEXECUTEINFO
        {
            public int Size;
            public uint Mask;
            public IntPtr Window;
            public string Verb, File, Parameters, Directory;
            public int Show;
            public IntPtr InstApp, IdList;
            public string Class;
            public IntPtr ClassKey;
            public uint HotKey;
            public IntPtr Icon, Process;
        }

        [DllImport("shell32.dll", SetLastError = true, CharSet = CharSet.Unicode)]
        static extern bool ShellExecuteEx(ref SHELLEXECUTEINFO info);

        [DllImport("kernel32.dll", SetLastError = true)]
        static extern uint GetProcessId(IntPtr process);

        /// <summary>The uninstaller of a program: it asks for more rights itself when it needs them. Returns its process, 0 = Windows named none.</summary>
        public static long Uninstall(string file, string parameters) { return Start(file, parameters, SW_SHOWNORMAL); }

        public static long UninstallMsi(string product)
        {
            Guid id;
            if (!Guid.TryParseExact(product, "B", out id)) throw new Refusal(Codes.Argument, "Nieprawidłowy numer programu.");
            return Start(Places.System32 + "\\msiexec.exe", "/x " + id.ToString("B"), SW_SHOWNORMAL);
        }

        /// <summary>An app of the Store, for this account only. Windows has no other program for it than PowerShell's command.</summary>
        public static long RemovePackage(string full)
        {
            if (full == null || full.Length > 255 || !Package.IsMatch(full))
                throw new Refusal(Codes.Argument, "Nieprawidłowa nazwa aplikacji ze Sklepu.");
            return Start(Places.System32 + "\\WindowsPowerShell\\v1.0\\powershell.exe", "-NoProfile -NonInteractive -WindowStyle Hidden -Command \"Remove-AppxPackage -Package '" + full + "'\"", SW_HIDE);
        }

        /// <summary>Both from AddonPage: a browser of the closed list and arguments made there.</summary>
        public static void Browser(string file, string parameters) { Start(file, parameters, SW_SHOWNORMAL); }

        static long Start(string file, string parameters, int show)
        {
            long pid = 0;
            Exception failure = null;
            Thread t = new Thread(delegate()
            {
                SHELLEXECUTEINFO info = new SHELLEXECUTEINFO();
                info.Size = Marshal.SizeOf(typeof(SHELLEXECUTEINFO));
                info.Mask = SEE_MASK_NOCLOSEPROCESS | SEE_MASK_NOASYNC | SEE_MASK_FLAG_NO_UI;
                info.File = file;
                info.Parameters = parameters;
                info.Directory = Path.GetDirectoryName(file);
                info.Show = show;
                if (!ShellExecuteEx(ref info))
                {
                    int e = Marshal.GetLastWin32Error();
                    failure = e == ERROR_CANCELLED ? new Refusal(Codes.Consent, "Okno zgody Windowsa zostało odrzucone. Nic nie zostało zmienione.") : (Exception)new Win32Exception(e);
                }
                else if (info.Process != IntPtr.Zero)
                {
                    pid = GetProcessId(info.Process);
                    Native.CloseHandle(info.Process);
                }
            });
            t.SetApartmentState(ApartmentState.STA);
            t.Start();
            t.Join();
            if (failure is Refusal) throw new Refusal(((Refusal)failure).Code, failure.Message);
            if (failure != null) throw new Refusal(Codes.Failed, "Windows nie uruchomił programu " + Path.GetFileName(file) + ": " + failure.Message);
            return pid;
        }
    }
}
