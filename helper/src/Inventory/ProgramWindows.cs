// The windows of programs: which process has one, what it is called, and asking it to close (app.close, process.close).
using System;
using System.Collections.Generic;
using System.ComponentModel;
using System.Runtime.InteropServices;
using System.Text;

namespace RegulatedSpace
{
    public static class ProgramWindows
    {
        const uint WM_CLOSE = 0x0010, GW_OWNER = 4;
        const int ERROR_ACCESS_DENIED = 5, ERROR_INVALID_WINDOW_HANDLE = 1400;

        delegate bool WindowVisitor(IntPtr window, IntPtr data);

        [DllImport("user32.dll")]
        static extern bool EnumWindows(WindowVisitor visit, IntPtr data);
        [DllImport("user32.dll")]
        static extern bool IsWindowVisible(IntPtr window);
        [DllImport("user32.dll")]
        static extern IntPtr GetWindow(IntPtr window, uint relation);
        [DllImport("user32.dll")]
        static extern uint GetWindowThreadProcessId(IntPtr window, out uint pid);
        [DllImport("user32.dll", CharSet = CharSet.Unicode)]
        static extern int GetWindowText(IntPtr window, StringBuilder text, int size);
        [DllImport("user32.dll", SetLastError = true)]
        static extern bool PostMessage(IntPtr window, uint message, IntPtr w, IntPtr l);

        /// <summary>The windows a user can see and close, by process.</summary>
        public static Dictionary<long, List<IntPtr>> All()
        {
            Dictionary<long, List<IntPtr>> r = new Dictionary<long, List<IntPtr>>();
            EnumWindows(delegate(IntPtr w, IntPtr data)
            {
                uint pid;
                if (!IsWindowVisible(w) || GetWindow(w, GW_OWNER) != IntPtr.Zero || GetWindowThreadProcessId(w, out pid) == 0) return true;
                List<IntPtr> list;
                if (!r.TryGetValue(pid, out list)) r[pid] = list = new List<IntPtr>();
                list.Add(w);
                return true;
            }, IntPtr.Zero);
            return r;
        }

        public static string Title(List<IntPtr> windows)
        {
            foreach (IntPtr w in windows)
            {
                StringBuilder sb = new StringBuilder(512);
                if (GetWindowText(w, sb, sb.Capacity) > 0) return sb.ToString();
            }
            return null;
        }

        /// <summary>The same as the X of every window it has: the program may ask about unsaved work, or only hide beside the clock.</summary>
        public static void AskToClose(long pid)
        {
            List<IntPtr> own;
            if (!All().TryGetValue(pid, out own)) throw new Refusal(Codes.Missing, "Ten program nie ma teraz okna, więc nie da się go poprosić o zamknięcie.");
            foreach (IntPtr w in own)
            {
                if (PostMessage(w, WM_CLOSE, IntPtr.Zero, IntPtr.Zero)) continue;
                int e = Marshal.GetLastWin32Error();
                // Closed by the one before it.
                if (e == ERROR_INVALID_WINDOW_HANDLE) continue;
                // Windows lets no message through to a window with more rights.
                if (e == ERROR_ACCESS_DENIED) throw new Refusal(QuarantineExit.Rights, "Ten program działa z prawami administratora, więc Windows nie przekazuje mu prośby o zamknięcie. Zamknij jego okno samodzielnie.");
                throw new Refusal(Codes.Failed, "Windows nie przekazał prośby o zamknięcie: " + new Win32Exception(e).Message);
            }
        }
    }
}
