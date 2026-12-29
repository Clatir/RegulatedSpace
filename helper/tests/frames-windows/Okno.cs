// A small „game” for tests/windows/klatki.spec.ts: a window in front that shows frames through Direct3D at a steady pace and,
// when asked, stands still for a moment. Drawn by the processor (WARP), so it needs no graphics card. For CI machines only.
//
//   okno <frames per second> <seconds> [<stand still after ms> <for ms> [hang]]
//
// `hang`: its window does not answer either, as that of a game that froze. Writes one JSON line when it is shown and one at its
// end; `ghost` = Windows had put its own picture over the frozen window.
using System;
using System.Diagnostics;
using System.Runtime.InteropServices;
using System.Text;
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
    [DllImport("user32.dll", CharSet = CharSet.Unicode)] static extern int GetClassName(IntPtr window, StringBuilder name, int size);
    [DllImport("winmm.dll")] static extern int timeBeginPeriod(int ms);

    [UnmanagedFunctionPointer(CallingConvention.StdCall)]
    delegate int Present(IntPtr swap, int interval, int flags);

    const int Warp = 5, Sdk = 7, Bgra = 87, RenderTarget = 0x20, FlipDiscard = 4;

    static IntPtr window;
    static Form form;
    static volatile bool ghost;

    static void Background(ThreadStart work)
    {
        Thread t = new Thread(work);
        t.IsBackground = true;
        t.SetApartmentState(ApartmentState.STA);
        t.Start();
    }

    [STAThread]
    static int Main(string[] args)
    {
        double step = 1000.0 / int.Parse(args[0]);
        long last = int.Parse(args[1]) * 1000L, stillAt = args.Length > 3 ? int.Parse(args[2]) : -1, stillFor = args.Length > 3 ? int.Parse(args[3]) : 0;
        timeBeginPeriod(1);
        // The window has a thread of its own: taking the front may wait for another program's window, and the frames may not.
        ManualResetEvent shown = new ManualResetEvent(false);
        Background(delegate()
        {
            Form w = form = new Form();
            w.Text = "RegulatedSpace – klatki testowe";
            w.ClientSize = new System.Drawing.Size(320, 200);
            w.StartPosition = FormStartPosition.Manual;
            w.HandleCreated += delegate { window = w.Handle; };
            w.Load += delegate { shown.Set(); };
            Application.Run(w);
        });
        if (!shown.WaitOne(15000)) { Console.WriteLine("{\"error\":\"okno się nie pokazało\"}"); return 1; }
        Background(delegate()
        {
            for (int i = 0; i < 100 && GetForegroundWindow() != window; i++)
            {
                // Windows lets a program take the front only after a key of its own.
                keybd_event(0x12, 0, 0, IntPtr.Zero);
                SetForegroundWindow(window);
                keybd_event(0x12, 0, 2, IntPtr.Zero);
                Thread.Sleep(100);
            }
        });

        Swap s = new Swap();
        s.Width = 320;
        s.Height = 200;
        s.Format = Bgra;
        s.SampleCount = 1;
        s.Usage = RenderTarget;
        s.Buffers = 2;
        s.Window = window;
        s.Windowed = 1;
        s.Effect = FlipDiscard;
        IntPtr swap, device, context;
        int level;
        int r = D3D11CreateDeviceAndSwapChain(IntPtr.Zero, Warp, IntPtr.Zero, 0, IntPtr.Zero, 0, Sdk, ref s, out swap, out device, out level, out context);
        if (r < 0) { Console.WriteLine("{\"error\":\"0x" + r.ToString("x8") + "\"}"); return 1; }
        // IDXGISwapChain::Present is the ninth method of its table.
        Present present = (Present)Marshal.GetDelegateForFunctionPointer(Marshal.ReadIntPtr(Marshal.ReadIntPtr(swap), 8 * IntPtr.Size), typeof(Present));
        Console.WriteLine("{\"pid\":" + Process.GetCurrentProcess().Id + ",\"session\":" + Process.GetCurrentProcess().SessionId + ",\"front\":" + (GetForegroundWindow() == window ? "true" : "false") + "}");

        Stopwatch time = Stopwatch.StartNew();
        double due = 0;
        int count = 0, failed = 0;
        bool stood = false;
        while (time.ElapsedMilliseconds < last)
        {
            if (!stood && stillAt >= 0 && time.ElapsedMilliseconds >= stillAt)
            {
                stood = true;
                if (args.Length > 4) form.BeginInvoke(new ThreadStart(delegate { Thread.Sleep((int)stillFor); }));
                for (long end = time.ElapsedMilliseconds + stillFor; time.ElapsedMilliseconds < end; Thread.Sleep(50))
                {
                    if (args.Length <= 4) continue;
                    // Windows notices a window that does not answer when somebody types to it.
                    keybd_event(0x87, 0, 0, IntPtr.Zero);
                    keybd_event(0x87, 0, 2, IntPtr.Zero);
                    StringBuilder name = new StringBuilder(32);
                    GetClassName(GetForegroundWindow(), name, name.Capacity);
                    if (name.ToString() == "Ghost") ghost = true;
                }
                due = time.Elapsed.TotalMilliseconds;
            }
            if (present(swap, 0, 0) < 0) failed++;
            count++;
            due += step;
            int wait = (int)(due - time.Elapsed.TotalMilliseconds);
            if (wait > 0) Thread.Sleep(wait);
        }
        Console.WriteLine("{\"count\":" + count + ",\"failed\":" + failed + ",\"ms\":" + time.ElapsedMilliseconds + ",\"ghost\":" + (ghost ? "true" : "false") + ",\"front\":" + (GetForegroundWindow() == window ? "true" : "false") + "}");
        return 0;
    }
}
