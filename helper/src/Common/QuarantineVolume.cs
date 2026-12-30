// Records of the file table by their number, asked from NTFS itself: the file is never opened, so nothing is fetched from a
// cloud and no other program notices. Needs the rights of an administrator.
using System;
using System.ComponentModel;
using System.Runtime.InteropServices;
using System.Threading;
using Microsoft.Win32.SafeHandles;

namespace RegulatedSpace
{
    public sealed class QuarantineVolume : IRecordSource, IDisposable
    {
        const uint FSCTL_GET_NTFS_VOLUME_DATA = 0x90064, FSCTL_GET_NTFS_FILE_RECORD = 0x90068;
        const int HeaderBytes = 12;

        public readonly VolumeFacts Volume;
        /// <summary>Where a path in the quarantine of this disk came from (QuarantineStore.Origin); null = nobody asks.</summary>
        public Func<string, string> Origin;
        /// <summary>Asked before each file; what it throws ends the counting.</summary>
        public Action Going = delegate { };
        readonly SafeFileHandle handle;
        readonly RecordReader reader;
        readonly byte[] wanted = new byte[8];
        readonly byte[] answer;
        readonly int recordBytes, clusterBytes;
        readonly long clusters;

        public QuarantineVolume(VolumeFacts volume)
        {
            Volume = volume;
            handle = Native.CreateFile("\\\\.\\" + volume.Letter + ":", Native.GENERIC_READ, 3, IntPtr.Zero, Native.OPEN_EXISTING, 0, IntPtr.Zero);
            if (handle.IsInvalid) throw new Win32Exception();
            byte[] b = new byte[128];
            int got;
            if (!Native.DeviceIoControl(handle, FSCTL_GET_NTFS_VOLUME_DATA, null, 0, b, b.Length, out got, IntPtr.Zero))
            {
                int e = Marshal.GetLastWin32Error();
                handle.Dispose();
                throw new Win32Exception(e);
            }
            // NTFS_VOLUME_DATA_BUFFER: serial number, sectors, clusters, …, bytes of a cluster, bytes of a record.
            clusters = BitConverter.ToInt64(b, 16);
            clusterBytes = BitConverter.ToInt32(b, 44);
            recordBytes = BitConverter.ToInt32(b, 48);
            answer = new byte[HeaderBytes + recordBytes];
            reader = new RecordReader(this);
        }

        /// <summary>DiskLog.Of this disk, asked anew each time.</summary>
        public string Log { get { return DiskLog.Of(handle); } }

        public int ClusterBytes { get { return clusterBytes; } }
        public long Clusters { get { return clusters; } }

        public byte[] Record(long number)
        {
            BitConverter.GetBytes(number).CopyTo(wanted, 0);
            int got;
            if (!Native.DeviceIoControl(handle, FSCTL_GET_NTFS_FILE_RECORD, wanted, wanted.Length, answer, answer.Length, out got, IntPtr.Zero)) throw new Win32Exception();
            // For a free record Windows gives the nearest used one below it.
            if ((BitConverter.ToInt64(answer, 0) & 0xFFFFFFFFFFFFL) != number || BitConverter.ToInt32(answer, 8) != recordBytes) return null;
            byte[] record = new byte[recordBytes];
            Buffer.BlockCopy(answer, HeaderBytes, record, 0, recordBytes);
            return record;
        }

        public byte[] Read(long cluster, int count)
        {
            byte[] b = new byte[count * clusterBytes];
            GCHandle pin = GCHandle.Alloc(b, GCHandleType.Pinned);
            try
            {
                long from = cluster * clusterBytes;
                NativeOverlapped at = new NativeOverlapped();
                at.OffsetLow = unchecked((int)(from & 0xFFFFFFFF));
                at.OffsetHigh = (int)(from >> 32);
                int got;
                if (!Native.ReadFile(handle, pin.AddrOfPinnedObject(), b.Length, out got, ref at)) throw new Win32Exception();
                if (got != b.Length) throw new BadRecord("dysk skończył się wcześniej");
                return b;
            }
            finally { pin.Free(); }
        }

        /// <summary>The file with this number and sequence; null = it is gone, or its number belongs to another file now.</summary>
        public RecordFacts Facts(long reference)
        {
            Going();
            for (int attempt = 0; ; attempt++)
            {
                try
                {
                    RecordFacts f = reader.Read(reference & 0xFFFFFFFFFFFFL);
                    return f == null || f.Sequence != (int)(reference >> 48 & 0xFFFF) ? null : f;
                }
                // A file that is just being written can have two of its records from two moments.
                catch (BadRecord) { if (attempt >= 3) throw; }
                Thread.Sleep(20);
            }
        }

        /// <summary>Whatever has this number now; null = nothing.</summary>
        public RecordFacts FactsNow(long number)
        {
            try { return reader.Read(number); }
            catch (BadRecord) { return null; }
        }

        public void Dispose()
        {
            handle.Dispose();
        }
    }
}
