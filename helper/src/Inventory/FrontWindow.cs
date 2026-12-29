// Whose window is in front, for the frames of a recording (D55).
using System;
using System.Runtime.InteropServices;
using System.Text;

namespace RegulatedSpace
{
    public static class FrontWindow
    {
        delegate bool WindowVisitor(IntPtr window, IntPtr data);

        [DllImport("user32.dll")] static extern IntPtr GetForegroundWindow();
        [DllImport("user32.dll")] static extern IntPtr GetShellWindow();
        [DllImport("user32.dll")] static extern uint GetWindowThreadProcessId(IntPtr window, out uint pid);
        [DllImport("user32.dll")] static extern bool EnumChildWindows(IntPtr parent, WindowVisitor visit, IntPtr data);
        [DllImport("user32.dll", CharSet = CharSet.Unicode)] static extern int GetClassName(IntPtr window, StringBuilder name, int size);
        // Not in the documentation of Windows, so it may one day not be there.
        [DllImport("user32.dll")] static extern IntPtr HungWindowFromGhostWindow(IntPtr ghost);

        static readonly long OwnWindow = ParentOf();

        /// <summary>
        /// The process in front; 0 = none that counts: the desktop, the taskbar and this program's own window are not what a
        /// recording is about. FrameTrack.Same = the one before stays.
        /// </summary>
        public static long Process()
        {
            IntPtr w = GetForegroundWindow();
            uint pid, shell;
            // For a moment nobody has it, while it passes from one window to another.
            if (w == IntPtr.Zero || GetWindowThreadProcessId(w, out pid) == 0) return 0;
            StringBuilder name = new StringBuilder(64);
            GetClassName(w, name, name.Capacity);
            if (name.ToString() == "Ghost")
            {
                // A window that has not answered for 5 s: this one belongs to Windows and shows its last picture.
                IntPtr hung = IntPtr.Zero;
                try { hung = HungWindowFromGhostWindow(w); }
                catch (EntryPointNotFoundException) { }
                if (hung == IntPtr.Zero || GetWindowThreadProcessId(hung, out pid) == 0) return FrameTrack.Same;
            }
            GetWindowThreadProcessId(GetShellWindow(), out shell);
            if (pid == shell || pid == OwnWindow) return 0;
            if (name.ToString() != "ApplicationFrameWindow") return pid;
            // A game from the Store: the frame of its window belongs to Windows, what is inside to the game.
            uint inside = 0;
            EnumChildWindows(w, delegate(IntPtr child, IntPtr data)
            {
                uint of;
                if (GetWindowThreadProcessId(child, out of) != 0 && of != pid) inside = of;
                return inside == 0;
            }, IntPtr.Zero);
            return inside;
        }

        [StructLayout(LayoutKind.Sequential)]
        struct PROCESS_BASIC_INFORMATION
        {
            public IntPtr ExitStatus, Peb, Affinity, Priority, Pid, Parent;
        }

        [DllImport("ntdll.dll")]
        static extern int NtQueryInformationProcess(IntPtr process, int what, out PROCESS_BASIC_INFORMATION info, int size, out int returned);

        /// <summary>The window that started this agent.</summary>
        static long ParentOf()
        {
            PROCESS_BASIC_INFORMATION b;
            int got;
            return NtQueryInformationProcess(Native.GetCurrentProcess(), 0, out b, Marshal.SizeOf(typeof(PROCESS_BASIC_INFORMATION)), out got) == 0 ? b.Parent.ToInt64() : 0;
        }
    }
}
