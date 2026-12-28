using System;

namespace RegulatedSpace.Ntfs
{
    /// <summary>The geometry of the volume. Everything later is measured against it, so nothing implausible gets through.</summary>
    internal sealed class BootSector
    {
        private const int MaxClusterBytes = 2 << 20;

        internal readonly int SectorBytes;
        internal readonly int ClusterBytes;
        internal readonly long Clusters;
        internal readonly long MftCluster;
        internal readonly long MirrorCluster;
        internal readonly int RecordBytes;
        internal readonly string Serial;

        internal BootSector(VolumeReader volume)
        {
            byte[] b = new byte[512];
            volume.Read(0, b, 0, b.Length);
            if (Bytes.U64(b, 3) != 0x202020205346544EUL) throw new NtfsException("To nie jest dysk NTFS albo jego pierwszy sektor jest uszkodzony.");
            SectorBytes = Bytes.U16(b, 0x0B);
            if (!Bytes.IsPowerOfTwo(SectorBytes) || SectorBytes < 512 || SectorBytes > 4096) throw Damaged("rozmiar sektora");
            int code = b[0x0D];
            // Clusters above 64 KB do not fit in the byte: from 0x81 up it holds a negative exponent of two instead of a count.
            long perCluster = code <= 0x80 ? code : 256 - code > 12 ? 0 : 1L << (256 - code);
            if (!Bytes.IsPowerOfTwo(perCluster) || perCluster * SectorBytes > MaxClusterBytes) throw Damaged("rozmiar klastra");
            ClusterBytes = (int)perCluster * SectorBytes;
            long sectors = Bytes.I64(b, 0x28);
            Clusters = sectors / perCluster;
            if (sectors <= 0 || Clusters <= 0 || Clusters > volume.Length / ClusterBytes) throw Damaged("rozmiar dysku");
            MftCluster = Bytes.I64(b, 0x30);
            MirrorCluster = Bytes.I64(b, 0x38);
            int size = (sbyte)b[0x40];
            long record = size > 0 ? (long)size * ClusterBytes : size < -8 && size > -17 ? 1L << -size : 0;
            if (!Bytes.IsPowerOfTwo(record) || record < 512 || record > 65536) throw Damaged("rozmiar wpisu w tablicy plików");
            RecordBytes = (int)record;
            Serial = Bytes.U16(b, 0x4A).ToString("X4") + "-" + Bytes.U16(b, 0x48).ToString("X4");
        }

        private static NtfsException Damaged(string what)
        {
            return new NtfsException("Pierwszy sektor dysku jest uszkodzony (" + what + ").");
        }
    }
}
