// What Windows says about the disks. The agent lists them for the window, the service checks a letter again before it reads
// the volume: the answer of the agent is only a text.
using System;
using System.Collections.Generic;
using System.IO;
using System.Runtime.InteropServices;
using System.Text;
using Microsoft.Win32;
using Microsoft.Win32.SafeHandles;

namespace RegulatedSpace
{
    public class VolumeFacts
    {
        public string Letter, Root, Device, Label, Fs, Serial;
        public long TotalBytes, FreeBytes, ClusterBytes;
        public int SectorBytes;
        public bool System;
        public long UsedBytes { get { return TotalBytes - FreeBytes; } }
    }

    public static class Volumes
    {
        const uint IOCTL_STORAGE_QUERY_PROPERTY = 0x2D1400, IOCTL_VOLUME_GET_VOLUME_DISK_EXTENTS = 0x560000, FSCTL_GET_NTFS_VOLUME_DATA = 0x90064, FSCTL_FILESYSTEM_GET_STATISTICS = 0x90060;
        const int MoreData = 234;
        const int Bus1394 = 4, BusUsb = 7, BusSd = 12, BusMmc = 13;

        /// <summary>„C” → `\Device\HarddiskVolume3`; null = no such letter.</summary>
        public static string Device(string letter)
        {
            char[] b = new char[1024];
            uint n = Native.QueryDosDevice(letter + ":", b, (uint)b.Length);
            if (n == 0) return null;
            int end = Array.IndexOf(b, '\0');
            return new string(b, 0, end < 0 ? (int)n : end);
        }

        /// <summary>A volume of a disk of its own: `subst`, network letters and the virtual disks of other drivers are something else.</summary>
        public static bool RealDisk(string device)
        {
            if (device == null) return false;
            const string plain = "\\Device\\HarddiskVolume", dynamic = "\\Device\\HarddiskDmVolumes\\";
            if (device.StartsWith(dynamic, StringComparison.OrdinalIgnoreCase)) return true;
            if (!device.StartsWith(plain, StringComparison.OrdinalIgnoreCase) || device.Length == plain.Length) return false;
            for (int i = plain.Length; i < device.Length; i++) if (device[i] < '0' || device[i] > '9') return false;
            return true;
        }

        static int Bus(string device, int property, int at, bool wide)
        {
            using (SafeFileHandle h = Native.CreateFile(device, 0, 3, IntPtr.Zero, Native.OPEN_EXISTING, 0, IntPtr.Zero))
            {
                if (h.IsInvalid) return -1;
                byte[] query = new byte[12];
                BitConverter.GetBytes(property).CopyTo(query, 0);
                byte[] answer = new byte[1024];
                int got;
                if (!Native.DeviceIoControl(h, IOCTL_STORAGE_QUERY_PROPERTY, query, query.Length, answer, answer.Length, out got, IntPtr.Zero) || got < at + 4) return -1;
                return wide ? BitConverter.ToInt32(answer, at) : answer[at];
            }
        }

        /// <summary>The numbers of the drives a volume lies on; none = Windows does not say.</summary>
        public static List<int> Drives(string letter)
        {
            List<int> disks = new List<int>();
            using (SafeFileHandle h = Native.CreateFile("\\\\.\\" + letter + ":", 0, 3, IntPtr.Zero, Native.OPEN_EXISTING, 0, IntPtr.Zero))
            {
                byte[] b = new byte[4096];
                int got;
                if (h.IsInvalid || !Native.DeviceIoControl(h, IOCTL_VOLUME_GET_VOLUME_DISK_EXTENTS, null, 0, b, b.Length, out got, IntPtr.Zero)) return disks;
                int n = BitConverter.ToInt32(b, 0);
                for (int i = 0; i < n && 8 + 24 * i + 4 <= got; i++)
                    disks.Add(BitConverter.ToInt32(b, 8 + 24 * i));
            }
            return disks;
        }

        /// <summary>The disk can be unplugged: USB, FireWire, a memory card. Unknown = no, because Windows already called it fixed.</summary>
        public static bool Pluggable(string letter)
        {
            List<string> devices = new List<string>();
            foreach (int n in Drives(letter)) devices.Add("\\\\.\\PhysicalDrive" + n.ToString(System.Globalization.CultureInfo.InvariantCulture));
            devices.Add("\\\\.\\" + letter + ":");
            foreach (string d in devices)
            {
                // STORAGE_DEVICE_DESCRIPTOR.BusType and STORAGE_ADAPTER_DESCRIPTOR.BusType: USB disks with the UAS driver say SCSI in one of them.
                foreach (int bus in new[] { Bus(d, 0, 28, true), Bus(d, 1, 24, false) })
                {
                    if (bus == Bus1394 || bus == BusUsb) return true;
                    // The same buses carry a memory card and the soldered eMMC disk of a cheap laptop (RemovableMedia tells them apart).
                    if ((bus == BusSd || bus == BusMmc) && Bus(d, 0, 10, false) > 0) return true;
                }
            }
            return false;
        }

        /// <summary>Label, file system, sizes; null = the volume does not answer (no disk, locked by BitLocker, network away).</summary>
        public static VolumeFacts Read(string root)
        {
            StringBuilder label = new StringBuilder(261), fs = new StringBuilder(261);
            uint serial, max, flags;
            if (!Native.GetVolumeInformation(root, label, 261, out serial, out max, out flags, fs, 261)) return null;
            ulong available, total, free;
            if (!Native.GetDiskFreeSpaceEx(root, out available, out total, out free)) return null;
            uint perCluster, perSector, a, b;
            if (!Native.GetDiskFreeSpace(root, out perCluster, out perSector, out a, out b)) return null;
            VolumeFacts v = new VolumeFacts();
            v.Root = root;
            v.Label = label.ToString();
            v.Fs = fs.ToString();
            v.Serial = (serial >> 16).ToString("X4", System.Globalization.CultureInfo.InvariantCulture) + "-" + (serial & 0xFFFF).ToString("X4", System.Globalization.CultureInfo.InvariantCulture);
            v.TotalBytes = (long)total;
            v.FreeBytes = (long)free;
            v.SectorBytes = (int)perSector;
            v.ClusterBytes = (long)perCluster * perSector;
            return v;
        }

        /// <summary>
        /// Behind this root of a network disk stands Windows with NTFS, FAT, exFAT or ReFS: it marks by itself everything that leads
        /// elsewhere. Asked for the statistics only those keep, because a NAS calls its disk „NTFS” as well, and Windows does not
        /// tell over the network which of its features the disk has.
        /// </summary>
        public static bool MarksLinks(string root)
        {
            using (SafeFileHandle h = Native.CreateFile(root, Native.FILE_READ_ATTRIBUTES, 7, IntPtr.Zero, Native.OPEN_EXISTING, Native.FILE_FLAG_BACKUP_SEMANTICS, IntPtr.Zero))
            {
                // One part for each processor of the server; when they do not fit, the first ones come anyway.
                byte[] b = new byte[64 * 1024];
                int got;
                if (h.IsInvalid || !Native.DeviceIoControl(h, FSCTL_FILESYSTEM_GET_STATISTICS, null, 0, b, b.Length, out got, IntPtr.Zero) && Marshal.GetLastWin32Error() != MoreData) return false;
                int kind = BitConverter.ToUInt16(b, 0);
                return got >= 56 && kind >= 1 && kind <= 4;
            }
        }

        /// <summary>What NTFS holds back for Windows: counted as used, though no file has it. Opened for reading, because a
        /// volume opened only for its attributes is answered by the disk, not by NTFS. −1 = Windows did not say.</summary>
        public static long Reserved(string letter)
        {
            using (SafeFileHandle h = Native.CreateFile("\\\\.\\" + letter + ":", Native.GENERIC_READ, 3, IntPtr.Zero, Native.OPEN_EXISTING, 0, IntPtr.Zero))
            {
                byte[] b = new byte[128];
                int got;
                if (h.IsInvalid || !Native.DeviceIoControl(h, FSCTL_GET_NTFS_VOLUME_DATA, null, 0, b, b.Length, out got, IntPtr.Zero))
                {
                    Log.Warn("zarezerwowane miejsce dysku " + letter + ": " + new System.ComponentModel.Win32Exception().Message);
                    return -1;
                }
                // NTFS_VOLUME_DATA_BUFFER: TotalReserved, BytesPerCluster.
                return BitConverter.ToInt64(b, 32) * BitConverter.ToUInt32(b, 44);
            }
        }

        public static bool Letter(string text)
        {
            return text != null && text.Length == 1 && text[0] >= 'A' && text[0] <= 'Z';
        }

        /// <summary>The one gate for reading a volume and for every path the helper touches: a fixed, internal NTFS disk.</summary>
        public static VolumeFacts NeedInternalNtfs(string letter)
        {
            if (!Letter(letter)) throw new Refusal(Codes.Argument, "Litera dysku musi być jedną wielką literą od A do Z.");
            string name = "Dysk " + letter + ": ";
            string device = Device(letter);
            string root = letter + ":\\";
            int type = Native.GetDriveType(root);
            if (device == null || type == Native.DRIVE_NO_ROOT_DIR) throw new Refusal(Codes.Missing, name + "nie istnieje.");
            if (type != Native.DRIVE_FIXED || !RealDisk(device)) throw new Refusal(Codes.Refused, name + "nie jest wewnętrznym dyskiem tego komputera.");
            if (Pluggable(letter)) throw new Refusal(Codes.Refused, name + "jest podłączany z zewnątrz (USB albo karta), a program obsługuje tylko dyski wewnętrzne.");
            VolumeFacts v = Read(root);
            if (v == null) throw new Refusal(Codes.Failed, name + "nie odpowiada albo jest zablokowany.");
            if (v.Fs != "NTFS") throw new Refusal(Codes.Refused, name + "ma system plików " + v.Fs + ", a nie NTFS.");
            v.Letter = letter;
            v.Device = device;
            v.System = string.Equals(letter + ":", Places.SystemDrive, StringComparison.OrdinalIgnoreCase);
            return v;
        }

        /// <summary>1 = Windows updates the time of the last access, 0 = it does not, -1 = not known.</summary>
        public static int LastAccess()
        {
            using (RegistryKey root = RegistryKey.OpenBaseKey(RegistryHive.LocalMachine, RegistryView.Registry64))
            using (RegistryKey k = root.OpenSubKey("SYSTEM\\CurrentControlSet\\Control\\FileSystem"))
            {
                object v = k == null ? null : k.GetValue("NtfsDisableLastAccessUpdate");
                // Bit 0 = switched off; bit 1 = Windows manages it; the highest bit = the value was set.
                return v is int ? ((int)v & 1) == 0 ? 1 : 0 : -1;
            }
        }
    }
}
