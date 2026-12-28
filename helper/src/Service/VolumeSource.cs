// A volume as the scan reads it: `\\.\C:` opened for reading only, in blocks aligned to the disk's sectors.
using System;
using System.ComponentModel;
using System.IO;
using System.Runtime.InteropServices;
using System.Threading;
using Microsoft.Win32.SafeHandles;
using RegulatedSpace.Ntfs;

namespace RegulatedSpace
{
    public sealed class VolumeSource : IVolumeSource, IDisposable
    {
        const uint IOCTL_DISK_GET_LENGTH_INFO = 0x7405C;
        const int BufferBytes = 1024 * 1024;
        const int Align = 4096;

        readonly SafeFileHandle handle;
        readonly long length;
        readonly int sector;
        readonly object gate = new object();
        IntPtr buffer;

        public VolumeSource(VolumeFacts v)
        {
            sector = v.SectorBytes;
            handle = Native.CreateFile("\\\\.\\" + v.Letter + ":", Native.GENERIC_READ, 3, IntPtr.Zero, Native.OPEN_EXISTING, Native.FILE_FLAG_NO_BUFFERING, IntPtr.Zero);
            if (handle.IsInvalid) throw new Win32Exception();
            byte[] b = new byte[8];
            int got;
            if (!Native.DeviceIoControl(handle, IOCTL_DISK_GET_LENGTH_INFO, null, 0, b, 8, out got, IntPtr.Zero))
            {
                int e = Marshal.GetLastWin32Error();
                handle.Dispose();
                throw new Win32Exception(e);
            }
            length = BitConverter.ToInt64(b, 0);
            // Aligned to a page, as reading without the cache requires.
            buffer = Native.VirtualAlloc(IntPtr.Zero, new UIntPtr(BufferBytes), 0x3000, 4);
            if (buffer == IntPtr.Zero) throw new OutOfMemoryException();
        }

        public long Length { get { return length; } }
        public int SectorBytes { get { return sector; } }

        public void Read(long offset, byte[] target, int index, int count)
        {
            if (offset < 0 || count < 0 || offset > length - count) throw new ArgumentOutOfRangeException("offset");
            lock (gate)
            {
                if (buffer == IntPtr.Zero) throw new ObjectDisposedException("VolumeSource");
                while (count > 0)
                {
                    long from = offset - offset % Align;
                    // The end of the volume need not be a multiple of 4 KB, but always is one of the sector.
                    long to = Math.Min(length, Math.Min(from + BufferBytes, (offset + count + Align - 1) / Align * Align));
                    NativeOverlapped at = new NativeOverlapped();
                    at.OffsetLow = unchecked((int)(from & 0xFFFFFFFF));
                    at.OffsetHigh = (int)(from >> 32);
                    int got;
                    if (!Native.ReadFile(handle, buffer, (int)(to - from), out got, ref at)) throw new IOException("Odczyt dysku pod adresem " + from + " nie udał się: " + new Win32Exception().Message);
                    int skip = (int)(offset - from);
                    int take = Math.Min(count, got - skip);
                    if (take <= 0) throw new EndOfStreamException("Dysk skończył się wcześniej, niż mówi jego rozmiar.");
                    Marshal.Copy(IntPtr.Add(buffer, skip), target, index, take);
                    offset += take;
                    index += take;
                    count -= take;
                }
            }
        }

        public void Dispose()
        {
            lock (gate)
            {
                handle.Dispose();
                if (buffer != IntPtr.Zero) Native.VirtualFree(buffer, UIntPtr.Zero, 0x8000);
                buffer = IntPtr.Zero;
            }
        }
    }
}
