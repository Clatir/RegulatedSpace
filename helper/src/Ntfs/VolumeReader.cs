using System;

namespace RegulatedSpace.Ntfs
{
    /// <summary>Reads any range of the volume; the source itself only ever sees whole sectors inside its length.</summary>
    internal sealed class VolumeReader
    {
        private const int BounceBytes = 1 << 20;

        private readonly IVolumeSource source;
        private readonly int sector;
        private readonly long length;
        private byte[] bounce;

        internal VolumeReader(IVolumeSource source)
        {
            this.source = source;
            sector = source.SectorBytes;
            if (!Bytes.IsPowerOfTwo(sector) || sector > BounceBytes) throw new NtfsException("Dysk podaje nieobsługiwany rozmiar sektora.");
            length = source.Length - source.Length % sector;
        }

        internal long Length
        {
            get { return length; }
        }

        internal void Read(long offset, byte[] buffer, int index, int count)
        {
            if (offset < 0 || count < 0 || count > length || offset > length - count) throw new NtfsException("Odczyt poza końcem dysku.");
            if (count == 0) return;
            if (offset % sector == 0 && count % sector == 0)
            {
                source.Read(offset, buffer, index, count);
                return;
            }
            if (bounce == null) bounce = new byte[BounceBytes];
            while (count > 0)
            {
                long start = offset - offset % sector;
                int skip = (int)(offset - start);
                int take = (int)Math.Min(count, (long)BounceBytes - skip);
                int whole = (skip + take + sector - 1) / sector * sector;
                source.Read(start, bounce, 0, whole);
                Buffer.BlockCopy(bounce, skip, buffer, index, take);
                offset += take;
                index += take;
                count -= take;
            }
        }
    }
}
