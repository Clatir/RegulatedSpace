// The monitors in use: how often each is refreshed now and how often it could be at the same resolution, both as Windows
// lists them for this monitor, card and cable. Nothing is changed.
using System;
using System.Collections.Generic;
using System.Runtime.InteropServices;

// The fields of these structures are filled by Windows.
#pragma warning disable 0649

namespace RegulatedSpace
{
    public static class Displays
    {
        [StructLayout(LayoutKind.Sequential, CharSet = CharSet.Unicode)]
        struct DEVMODE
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

        const uint Current = 0xFFFFFFFF, Attached = 1, Mirroring = 8, Interlaced = 2;
        const uint ActivePaths = 2, DynamicAware = 0x40, Boost = 0x10;
        /// <summary>The sizes of DISPLAYCONFIG_PATH_INFO and DISPLAYCONFIG_MODE_INFO.</summary>
        const int PathSize = 72, ModeSize = 64;
        const int MaxModes = 5000;

        sealed class Path
        {
            public string Name;
            /// <summary>Windows itself moves between two frequencies.</summary>
            public bool Dynamic;
        }

        public static List<object> Read()
        {
            Dictionary<string, Path> paths = Paths();
            List<object> rows = new List<object>();
            for (uint i = 0; i < 64; i++)
            {
                DISPLAY_DEVICE d = new DISPLAY_DEVICE();
                d.Size = Marshal.SizeOf(typeof(DISPLAY_DEVICE));
                if (!EnumDisplayDevices(null, i, ref d, 0)) break;
                if ((d.State & Attached) == 0 || (d.State & Mirroring) != 0) continue;
                DEVMODE now = Mode();
                if (!EnumDisplaySettingsEx(d.Name, Current, ref now, 0)) continue;
                uint best = 0;
                for (uint m = 0; m < MaxModes; m++)
                {
                    DEVMODE other = Mode();
                    // Without EDS_RAWMODE only what the monitor itself accepts is listed.
                    if (!EnumDisplaySettingsEx(d.Name, m, ref other, 0)) break;
                    if (other.Width == now.Width && other.Height == now.Height && other.BitsPerPel == now.BitsPerPel && (other.Flags & Interlaced) == 0) best = Math.Max(best, other.Frequency);
                }
                Path p;
                paths.TryGetValue(d.Name, out p);
                rows.Add(new JObj().Set("id", d.Name).Set("name", p == null ? null : p.Name).Set("width", (long)now.Width).Set("height", (long)now.Height)
                    // 0 and 1 mean „as the hardware likes”.
                    .Set("hz", now.Frequency > 1 ? (object)(long)now.Frequency : null).Set("bestHz", best > 1 ? (object)(long)best : null)
                    .Set("dynamic", p != null && p.Dynamic));
            }
            return rows;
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
                    p.Dynamic = (BitConverter.ToUInt32(path, at + 68) & Boost) != 0;
                    // One picture on two monitors: both show it, so one name would point at the wrong one.
                    Path same;
                    if (all.TryGetValue(source, out same))
                    {
                        p.Name = p.Name == null || same.Name == null ? null : same.Name + " i " + p.Name;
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
