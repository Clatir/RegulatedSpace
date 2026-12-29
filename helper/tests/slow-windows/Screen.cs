// The eyes of tests/windows/system-ustawienia.spec.ts, built there with csc.exe: the picture of the first monitor as Windows has
// it now and as it has saved it, without the helper's own code. With two numbers it sets the size, as somebody else would.
// „desktop <ms>” shows another desktop for so long, as the consent window of Windows does; „lock” locks the screen. C# 5.
using System;
using System.Runtime.InteropServices;
using System.Threading;

static class Screen
{
    [StructLayout(LayoutKind.Sequential, CharSet = CharSet.Unicode)]
    struct Mode
    {
        [MarshalAs(UnmanagedType.ByValTStr, SizeConst = 32)] public string Device;
        public ushort Spec, Driver, Size, Extra;
        public uint Fields;
        public int X, Y;
        public uint Turn, Fixed;
        public short Color, Duplex, YRes, Option, Collate;
        [MarshalAs(UnmanagedType.ByValTStr, SizeConst = 32)] public string Form;
        public ushort Pixels;
        public uint Bits, Width, Height, Flags, Hz, A, B, C, D, E, F, G, H;
    }

    [DllImport("user32.dll", CharSet = CharSet.Unicode)] static extern bool EnumDisplaySettingsEx(string device, uint number, ref Mode mode, uint flags);
    [DllImport("user32.dll", CharSet = CharSet.Unicode)] static extern int ChangeDisplaySettingsEx(string device, ref Mode mode, IntPtr window, uint flags, IntPtr param);

    [DllImport("user32.dll", CharSet = CharSet.Unicode, SetLastError = true)] static extern IntPtr CreateDesktop(string name, IntPtr device, IntPtr mode, int flags, uint access, IntPtr security);
    [DllImport("user32.dll", SetLastError = true)] static extern IntPtr OpenInputDesktop(int flags, bool inherit, uint access);
    [DllImport("user32.dll", SetLastError = true)] static extern bool SwitchDesktop(IntPtr desktop);
    [DllImport("user32.dll", SetLastError = true)] static extern bool LockWorkStation();

    static Mode Read(uint which)
    {
        Mode m = new Mode();
        m.Size = (ushort)Marshal.SizeOf(typeof(Mode));
        if (!EnumDisplaySettingsEx(null, which, ref m, 0)) throw new InvalidOperationException("nie ma monitora");
        return m;
    }

    static string Say(Mode m) { return m.Width + "x" + m.Height + "x" + m.Bits + "@" + m.Hz + " " + m.X + "," + m.Y + " " + m.Turn; }

    static int Main(string[] args)
    {
        if (args.Length == 1 && args[0] == "lock") return LockWorkStation() ? 0 : Marshal.GetLastWin32Error();
        if (args.Length == 1 && args[0] == "input")
        {
            IntPtr d = OpenInputDesktop(0, false, 0x100);
            Console.WriteLine(d == IntPtr.Zero ? "obcy " + Marshal.GetLastWin32Error() : "otwarty");
            return 0;
        }
        if (args.Length == 2 && args[0] == "desktop")
        {
            const uint all = 0x1FF, show = 0x100;
            IntPtr ours = OpenInputDesktop(0, false, show), other = CreateDesktop("rs-test", IntPtr.Zero, IntPtr.Zero, 0, all, IntPtr.Zero);
            if (ours == IntPtr.Zero || other == IntPtr.Zero || !SwitchDesktop(other)) return Marshal.GetLastWin32Error();
            Thread.Sleep(int.Parse(args[1]));
            return SwitchDesktop(ours) ? 0 : Marshal.GetLastWin32Error();
        }
        if (args.Length == 3)
        {
            Mode m = Read(0xFFFFFFFF);
            m.Width = uint.Parse(args[0]);
            m.Height = uint.Parse(args[1]);
            int code = ChangeDisplaySettingsEx(null, ref m, IntPtr.Zero, 4, IntPtr.Zero);
            Thread.Sleep(int.Parse(args[2]));
            return code;
        }
        if (args.Length == 2)
        {
            Mode m = Read(0xFFFFFFFF);
            m.Width = uint.Parse(args[0]);
            m.Height = uint.Parse(args[1]);
            return ChangeDisplaySettingsEx(null, ref m, IntPtr.Zero, 0, IntPtr.Zero);
        }
        Console.WriteLine(Say(Read(0xFFFFFFFF)));
        Console.WriteLine(Say(Read(0xFFFFFFFE)));
        return 0;
    }
}
