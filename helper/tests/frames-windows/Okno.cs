// A small „game” for tests/windows/klatki.spec.ts: a window in front that shows frames through Direct3D at a steady pace and,
// when asked, stands still for a moment. Drawn by the processor (WARP), so it needs no graphics card. For CI machines only.
//
//   okno <frames per second> <seconds> [<stand still after ms> <for ms>]
//
// Writes one JSON line when it is shown and one at its end.
using System;
using System.Diagnostics;
using System.Runtime.InteropServices;
using System.Threading;
using System.Windows.Forms;

static class Okno
{
    [StructLayout(LayoutKind.Sequential)]
    struct Swap
    {
        public int Width, Height, RateNumerator, RateDenominator, Format, Scanline, Scaling, SampleCount, SampleQuality, Usage, Buffers;
        public IntPtr Window;
        public int Windowed, Effect, Flags;
    }

    [DllImport("d3d11.dll")]
    static extern int D3D11CreateDeviceAndSwapChain(IntPtr adapter, int driver, IntPtr software, int flags, IntPtr levels, int levelCount, int sdk, ref Swap desc, out IntPtr swap, out IntPtr device, out int level, out IntPtr context);
    [DllImport("user32.dll")] static extern bool SetForegroundWindow(IntPtr window);
    [DllImport("user32.dll")] static extern IntPtr GetForegroundWindow();
    [DllImport("user32.dll")] static extern void keybd_event(byte key, byte scan, uint flags, IntPtr extra);
    [DllImport("winmm.dll")] static extern int timeBeginPeriod(int ms);

    [UnmanagedFunctionPointer(CallingConvention.StdCall)]
    delegate int Present(IntPtr swap, int interval, int flags);

    const int Warp = 5, Sdk = 7, Bgra = 87, RenderTarget = 0x20, FlipDiscard = 4;

    static void Say(string what) { Console.Error.WriteLine("okno: " + what); }

    [STAThread]
    static int Main(string[] args)
    {
        double step = 1000.0 / int.Parse(args[0]);
        long last = int.Parse(args[1]) * 1000L, stillAt = args.Length > 3 ? int.Parse(args[2]) : -1, stillFor = args.Length > 3 ? int.Parse(args[3]) : 0;
        timeBeginPeriod(1);
        Say("start");
        Form f = new Form();
        f.Text = "RegulatedSpace – klatki testowe";
        f.ClientSize = new System.Drawing.Size(320, 200);
        f.TopMost = true;
        f.Show();
        // Windows lets a program take the front only after a key of its own.
        keybd_event(0x12, 0, 0, IntPtr.Zero);
        SetForegroundWindow(f.Handle);
        keybd_event(0x12, 0, 2, IntPtr.Zero);
        Application.DoEvents();
        Say("okno");

        Swap s = new Swap();
        s.Width = 320;
        s.Height = 200;
        s.Format = Bgra;
        s.SampleCount = 1;
        s.Usage = RenderTarget;
        s.Buffers = 2;
        s.Window = f.Handle;
        s.Windowed = 1;
        s.Effect = FlipDiscard;
        IntPtr swap, device, context;
        int level;
        int r = D3D11CreateDeviceAndSwapChain(IntPtr.Zero, Environment.GetEnvironmentVariable("RS_DRIVER") == "1" ? 1 : Warp, IntPtr.Zero, 0, IntPtr.Zero, 0, Sdk, ref s, out swap, out device, out level, out context);
        if (r < 0) { Console.WriteLine("{\"error\":\"0x" + r.ToString("x8") + "\"}"); return 1; }
        Say("urządzenie");
        // IDXGISwapChain::Present is the ninth method of its table.
        Present present = (Present)Marshal.GetDelegateForFunctionPointer(Marshal.ReadIntPtr(Marshal.ReadIntPtr(swap), 8 * IntPtr.Size), typeof(Present));
        Console.WriteLine("{\"pid\":" + Process.GetCurrentProcess().Id + ",\"session\":" + Process.GetCurrentProcess().SessionId + ",\"front\":" + (GetForegroundWindow() == f.Handle ? "true" : "false") + "}");

        Stopwatch time = Stopwatch.StartNew();
        double due = 0;
        int count = 0, failed = 0;
        bool stood = false;
        while (time.ElapsedMilliseconds < last)
        {
            if (!stood && stillAt >= 0 && time.ElapsedMilliseconds >= stillAt)
            {
                stood = true;
                Thread.Sleep((int)stillFor);
                due = time.Elapsed.TotalMilliseconds;
            }
            if (present(swap, 0, 0) < 0) failed++;
            count++;
            Application.DoEvents();
            due += step;
            int wait = (int)(due - time.Elapsed.TotalMilliseconds);
            if (wait > 0) Thread.Sleep(wait);
        }
        Console.WriteLine("{\"presents\":" + count + ",\"failed\":" + failed + ",\"ms\":" + time.ElapsedMilliseconds + ",\"front\":" + (GetForegroundWindow() == f.Handle ? "true" : "false") + "}");
        return 0;
    }
}
