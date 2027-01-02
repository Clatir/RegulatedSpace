using System;
using System.Collections.Generic;

namespace RegulatedSpace.Ntfs
{
    /// <summary>Walks one list of fragments (mapping pairs). Stops at the first entry that cannot be true.</summary>
    internal struct RunReader
    {
        private readonly byte[] b;
        private readonly int end;
        private readonly long clusters;
        private int at;
        private long lcn;

        /// <summary>The first cluster of the fragment, -1 for a hole.</summary>
        internal long Lcn;
        internal long Length;
        internal bool Bad;

        internal RunReader(byte[] b, int at, int end, long clusters)
        {
            this.b = b;
            this.at = at;
            this.end = end;
            this.clusters = clusters;
            lcn = 0;
            Lcn = -1;
            Length = 0;
            Bad = false;
        }

        internal bool Next()
        {
            if (at >= end) return false;
            int head = b[at];
            if (head == 0) return false;
            int lengthBytes = head & 15;
            int offsetBytes = head >> 4;
            if (lengthBytes == 0 || lengthBytes > 8 || offsetBytes > 8 || at + 1 + lengthBytes + offsetBytes > end) return Fail();
            Length = Bytes.Signed(b, at + 1, lengthBytes);
            if (Length <= 0) return Fail();
            if (offsetBytes == 0)
            {
                Lcn = -1;
            }
            else
            {
                lcn = unchecked(lcn + Bytes.Signed(b, at + 1 + lengthBytes, offsetBytes));
                // NTFS before 3.0 wrote a hole as cluster -1.
                if (lcn != -1 && (lcn < 0 || lcn >= clusters || Length > clusters - lcn)) return Fail();
                Lcn = lcn;
            }
            at += 1 + lengthBytes + offsetBytes;
            return true;
        }

        private bool Fail()
        {
            Bad = true;
            return false;
        }
    }

    /// <summary>Where a stream lies on the volume, put together from the pieces of its list of fragments.</summary>
    internal sealed class RunMap
    {
        // Far above any real file; a crafted list must not fill the memory.
        private const int MaxRuns = 4000000;

        private readonly int clusterBytes;
        private readonly long clusters;
        private long[] vcns = new long[16];
        private long[] lcns = new long[16];
        private long[] lengths = new long[16];
        private int count;
        private long next;
        private long mapped;

        internal RunMap(int clusterBytes, long clusters)
        {
            this.clusterBytes = clusterBytes;
            this.clusters = clusters;
        }

        /// <summary>The first VCN after the last piece.</summary>
        internal long NextVcn
        {
            get { return next; }
        }

        /// <summary>Adds the piece that starts at <paramref name="lowest"/>; false when the piece is not believable. What was
        /// read before the bad entry stays.</summary>
        internal bool Add(long lowest, byte[] b, int at, int end)
        {
            long limit = long.MaxValue / clusterBytes;
            if (lowest < next || lowest > limit) return false;
            RunReader run = new RunReader(b, at, end, clusters);
            long vcn = lowest;
            bool good = true;
            while (run.Next())
            {
                if (run.Length > limit - vcn) { good = false; break; }
                if (run.Lcn >= 0)
                {
                    // The clusters of one stream are never shared, so together they fit on the volume.
                    if (run.Length > clusters - mapped || count >= MaxRuns) { good = false; break; }
                    Append(vcn, run.Lcn, run.Length);
                    mapped += run.Length;
                }
                vcn += run.Length;
            }
            next = vcn;
            return good && !run.Bad;
        }

        private void Append(long vcn, long lcn, long length)
        {
            int last = count - 1;
            if (last >= 0 && vcns[last] + lengths[last] == vcn && lcns[last] + lengths[last] == lcn)
            {
                lengths[last] += length;
                return;
            }
            if (count == vcns.Length)
            {
                Array.Resize(ref vcns, count * 2);
                Array.Resize(ref lcns, count * 2);
                Array.Resize(ref lengths, count * 2);
            }
            vcns[count] = vcn;
            lcns[count] = lcn;
            lengths[count] = length;
            count++;
        }

        /// <summary>The last fragment that starts at or before the VCN, -1 when there is none.</summary>
        private int Find(long vcn)
        {
            int low = 0, high = count - 1;
            while (low <= high)
            {
                int middle = (low + high) >> 1;
                if (vcns[middle] <= vcn) low = middle + 1;
                else high = middle - 1;
            }
            return high;
        }

        /// <summary>How many of the wanted bytes from the offset lie in fragments one after another, without a hole.</summary>
        internal long MappedFrom(long offset, long wanted)
        {
            long vcn = offset / clusterBytes;
            int i = Find(vcn);
            if (i < 0 || vcn >= vcns[i] + lengths[i]) return 0;
            while (i + 1 < count && vcns[i + 1] == vcns[i] + lengths[i] && vcns[i + 1] * clusterBytes - offset < wanted) i++;
            return Math.Min(wanted, (vcns[i] + lengths[i]) * clusterBytes - offset);
        }

        /// <summary>The first offset at or after this one that lies in a fragment, -1 when there is none.</summary>
        internal long NextMapped(long offset)
        {
            long vcn = offset / clusterBytes;
            int i = Find(vcn);
            if (i >= 0 && vcn < vcns[i] + lengths[i]) return offset;
            return i + 1 < count ? vcns[i + 1] * clusterBytes : -1;
        }

        /// <summary>Reads a range that <see cref="MappedFrom"/> covers; neighbouring fragments go in one read.</summary>
        internal void Read(VolumeReader volume, long offset, byte[] buffer, int index, int bytes)
        {
            foreach (KeyValuePair<long, int> part in Parts(offset, bytes))
            {
                volume.Read(part.Key, buffer, index, part.Value);
                index += part.Value;
            }
        }

        /// <summary>Where on the volume such a range lies: the offset and the length of each piece.</summary>
        internal List<KeyValuePair<long, int>> Parts(long offset, int bytes)
        {
            List<KeyValuePair<long, int>> parts = new List<KeyValuePair<long, int>>();
            for (int i = Find(offset / clusterBytes); bytes > 0; i++)
            {
                long inside = offset - vcns[i] * clusterBytes;
                int take = (int)Math.Min(bytes, lengths[i] * clusterBytes - inside);
                parts.Add(new KeyValuePair<long, int>(lcns[i] * clusterBytes + inside, take));
                offset += take;
                bytes -= take;
            }
            return parts;
        }
    }
}
