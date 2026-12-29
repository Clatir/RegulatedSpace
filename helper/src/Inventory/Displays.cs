// The monitors in use: how often each is refreshed now and how often it could be at the same resolution, both as Windows
// lists them for this monitor, card and cable. Only Switch changes anything, and only for SystemRefresh.
using System;
using System.Collections.Generic;
using System.Runtime.InteropServices;

// The fields of these structures are filled by Windows.
#pragma warning disable 0649

namespace RegulatedSpace
{
    /// <summary>One monitor as it is now.</summary>
    public sealed class DisplayNow
    {
        /// <summary>`\\.\DISPLAY1`: Windows gives it anew, so it may be another monitor the next time.</summary>
        public string Device;
        /// <summary>The monitor in its socket; the same after a restart. Of one picture on two monitors it is `Device`.</summary>
        public string Id;
        public string Name;
        /// <summary>Windows itself moves between two frequencies.</summary>
        public bool Dynamic;
        public Displays.DEVMODE Mode;
        /// <summary>Every frequency at this very resolution, the highest first; empty = Windows lists none.</summary>
        public List<long> Choices = new List<long>();

        /// <summary>0 and 1 mean „as the hardware likes”: not known, here 0.</summary>
        public long Hz { get { return Mode.Frequency > 1 ? Mode.Frequency : 0; } }
    }

    public static class Displays
    {
        [StructLayout(LayoutKind.Sequential, CharSet = CharSet.Unicode)]
        public struct DEVMODE
        {
            [MarshalAs(UnmanagedType.ByValTStr, SizeConst = 32)] public string DeviceName;
            public ushort SpecVersion, DriverVersion, Size, DriverExtra;
            public uint Fields;
            public int X, Y;
            public uint Orientation, FixedOutput;
            public short Color, Duplex, YResolution, TTOption, Collate;
            [MarshalAs(UnmanagedType.ByValTStr, SizeConst = 32)] public string FormName;
            public ushort LogPixels;
            public uint BitsPerPel, Width, Height, Flags, Frequency, ICMMethod, ICMIntent, MediaType, DitherType, Reserved1, Reserved2, PanningWidth, PanningHeight;
        }

        [StructLayout(LayoutKind.Sequential, CharSet = CharSet.Unicode)]
        struct DISPLAY_DEVICE
        {
            public int Size;
            [MarshalAs(UnmanagedType.ByValTStr, SizeConst = 32)] public string Name;
            [MarshalAs(UnmanagedType.ByValTStr, SizeConst = 128)] public string Text;
            public uint State;
            [MarshalAs(UnmanagedType.ByValTStr, SizeConst = 128)] public string Id;
            [MarshalAs(UnmanagedType.ByValTStr, SizeConst = 128)] public string Key;
        }

        [DllImport("user32.dll", CharSet = CharSet.Unicode)] static extern bool EnumDisplayDevices(string device, uint number, ref DISPLAY_DEVICE found, uint flags);
        [DllImport("user32.dll", CharSet = CharSet.Unicode)] static extern bool EnumDisplaySettingsEx(string device, uint mode, ref DEVMODE found, uint flags);
        [DllImport("user32.dll")] static extern int GetDisplayConfigBufferSizes(uint flags, out uint paths, out uint modes);
        [DllImport("user32.dll")] static extern int QueryDisplayConfig(uint flags, ref uint paths, [Out] byte[] path, ref uint modes, [Out] byte[] mode, IntPtr topology);
        [DllImport("user32.dll")] static extern int DisplayConfigGetDeviceInfo(byte[] packet);

        const uint Current = 0xFFFFFFFF, Registry = 0xFFFFFFFE, Attached = 1, Mirroring = 8, Interlaced = 2;
        const uint ActivePaths = 2, DynamicAware = 0x40, Boost = 0x10;
        /// <summary>The sizes of DISPLAYCONFIG_PATH_INFO and DISPLAYCONFIG_MODE_INFO.</summary>
        const int PathSize = 72, ModeSize = 64;
        const int MaxModes = 5000;
        /// <summary>DM_PELSWIDTH, DM_PELSHEIGHT and DM_DISPLAYFREQUENCY; the rest (place, depth, turn) stays as Windows gave it.</summary>
        public const uint SizeAndRate = 0x580000;

        [DllImport("user32.dll", CharSet = CharSet.Unicode)] static extern int ChangeDisplaySettingsEx(string device, ref DEVMODE mode, IntPtr window, uint flags, IntPtr param);

        sealed class Path
        {
            public string Name, Monitor;
            public bool Dynamic;
        }

        /// <summary>For „Diagnoza”.</summary>
        public static List<object> Read()
        {
            List<object> rows = new List<object>();
            foreach (DisplayNow d in All())
                rows.Add(new JObj().Set("id", d.Device).Set("name", d.Name).Set("width", (long)d.Mode.Width).Set("height", (long)d.Mode.Height)
                    .Set("hz", d.Hz == 0 ? null : (object)d.Hz).Set("bestHz", d.Choices.Count == 0 ? null : (object)d.Choices[0]).Set("dynamic", d.Dynamic));
            return rows;
        }

        public static List<DisplayNow> All()
        {
            Dictionary<string, Path> paths = Paths();
            List<DisplayNow> all = new List<DisplayNow>();
            for (uint i = 0; i < 64; i++)
            {
                DISPLAY_DEVICE d = new DISPLAY_DEVICE();
                d.Size = Marshal.SizeOf(typeof(DISPLAY_DEVICE));
                if (!EnumDisplayDevices(null, i, ref d, 0)) break;
                if ((d.State & Attached) == 0 || (d.State & Mirroring) != 0) continue;
                DisplayNow row = new DisplayNow();
                if (!Now(d.Name, out row.Mode)) continue;
                for (uint m = 0; m < MaxModes; m++)
                {
                    DEVMODE other = Mode();
                    // Without EDS_RAWMODE only what the monitor itself accepts is listed.
                    if (!EnumDisplaySettingsEx(d.Name, m, ref other, 0)) break;
                    if (other.Width == row.Mode.Width && other.Height == row.Mode.Height && other.BitsPerPel == row.Mode.BitsPerPel && (other.Flags & Interlaced) == 0
                        && other.Frequency > 1 && !row.Choices.Contains(other.Frequency)) row.Choices.Add(other.Frequency);
                }
                row.Choices.Sort(delegate(long a, long b) { return b.CompareTo(a); });
                Path p;
                paths.TryGetValue(d.Name, out p);
                row.Device = d.Name;
                row.Id = p == null || p.Monitor == null ? d.Name : p.Monitor;
                row.Name = p == null ? null : p.Name;
                row.Dynamic = p != null && p.Dynamic;
                all.Add(row);
            }
            return all;
        }

        /// <summary>
        /// Where this monitor is now; null = nowhere, or it shares its picture with another one. When Windows gives no list, where
        /// it was. Much faster than All, which asks for every mode.
        /// </summary>
        public static string DeviceOf(DisplayNow d)
        {
            Dictionary<string, Path> paths = Paths();
            foreach (KeyValuePair<string, Path> p in paths) if (p.Value.Monitor == d.Id) return p.Key;
            return paths.Count == 0 || d.Id == d.Device ? d.Device : null;
        }

        public static bool Now(string device, out DEVMODE now)
        {
            now = Mode();
            return EnumDisplaySettingsEx(device, Current, ref now, 0);
        }

        /// <summary>What Windows has saved for the next start.</summary>
        public static bool Saved(string device, out DEVMODE saved)
        {
            saved = Mode();
            return EnumDisplaySettingsEx(device, Registry, ref saved, 0);
        }

        /// <summary>`how`: 0 = until the next start or the next change of anybody, 1 = also saved, 2 = only asks whether it would work, 4 = until this program ends. 0 = done.</summary>
        public static int Switch(string device, DEVMODE mode, uint how)
        {
            return ChangeDisplaySettingsEx(device, ref mode, IntPtr.Zero, how, IntPtr.Zero);
        }

        static DEVMODE Mode()
        {
            DEVMODE m = new DEVMODE();
            m.Size = (ushort)Marshal.SizeOf(typeof(DEVMODE));
            return m;
        }

        /// <summary>`\\.\DISPLAY1` → what the monitor calls itself. Empty when Windows does not say.</summary>
        static Dictionary<string, Path> Paths()
        {
            Dictionary<string, Path> all = new Dictionary<string, Path>(StringComparer.OrdinalIgnoreCase);
            // An older Windows does not know the second flag.
            foreach (uint flags in new[] { ActivePaths | DynamicAware, ActivePaths })
            {
                uint paths, modes;
                if (GetDisplayConfigBufferSizes(flags, out paths, out modes) != 0) continue;
                byte[] path = new byte[paths * PathSize], mode = new byte[modes * ModeSize];
                if (QueryDisplayConfig(flags, ref paths, path, ref modes, mode, IntPtr.Zero) != 0) continue;
                for (int i = 0; i < paths; i++)
                {
                    int at = i * PathSize;
                    string source = Text(path, at, at + 8, 1, 84, 20, 32), name = Text(path, at + 20, at + 28, 2, 420, 36, 64);
                    if (source == null) continue;
                    Path p = new Path();
                    p.Name = name;
                    p.Monitor = Text(path, at + 20, at + 28, 2, 420, 164, 128);
                    p.Dynamic = (BitConverter.ToUInt32(path, at + 68) & Boost) != 0;
                    // One picture on two monitors: both show it, so one name would point at the wrong one.
                    Path same;
                    if (all.TryGetValue(source, out same))
                    {
                        p.Name = p.Name == null || same.Name == null ? null : same.Name + " i " + p.Name;
                        p.Monitor = null;
                        p.Dynamic |= same.Dynamic;
                    }
                    all[source] = p;
                }
                break;
            }
            return all;
        }

        /// <summary>
        /// A DISPLAYCONFIG_DEVICE_INFO_HEADER (what, size, adapter, id) and the text of so many characters behind it. `adapter`
        /// and `id`: where they lie in the path.
        /// </summary>
        static string Text(byte[] path, int adapter, int id, int what, int size, int at, int characters)
        {
            byte[] b = new byte[size];
            BitConverter.GetBytes(what).CopyTo(b, 0);
            BitConverter.GetBytes(size).CopyTo(b, 4);
            Array.Copy(path, adapter, b, 8, 8);
            Array.Copy(path, id, b, 16, 4);
            if (DisplayConfigGetDeviceInfo(b) != 0) return null;
            string s = System.Text.Encoding.Unicode.GetString(b, at, 2 * characters);
            int end = s.IndexOf('\0');
            s = (end < 0 ? s : s.Substring(0, end)).Trim();
            return s.Length == 0 ? null : s;
        }
    }
}
