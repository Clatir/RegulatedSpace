namespace RegulatedSpace.Ntfs
{
    /// <summary>Little-endian reads. The caller checks the range against the record; the array's own check is the second line.</summary>
    internal static class Bytes
    {
        internal static int U16(byte[] b, int at)
        {
            return b[at] | b[at + 1] << 8;
        }

        internal static uint U32(byte[] b, int at)
        {
            return (uint)(b[at] | b[at + 1] << 8 | b[at + 2] << 16 | b[at + 3] << 24);
        }

        internal static ulong U64(byte[] b, int at)
        {
            return U32(b, at) | (ulong)U32(b, at + 4) << 32;
        }

        internal static long I64(byte[] b, int at)
        {
            return unchecked((long)U64(b, at));
        }

        /// <summary>A signed number of 1 to 8 bytes, as in the lists of fragments.</summary>
        internal static long Signed(byte[] b, int at, int count)
        {
            long value = (sbyte)b[at + count - 1];
            for (int i = count - 2; i >= 0; i--) value = value << 8 | b[at + i];
            return value;
        }

        internal static bool IsPowerOfTwo(long value)
        {
            return value > 0 && (value & (value - 1)) == 0;
        }

        /// <summary>The sum of two sizes that are not negative; a damaged disk must not turn it negative.</summary>
        internal static long Add(long a, long b)
        {
            long sum = unchecked(a + b);
            return sum < 0 ? long.MaxValue : sum;
        }
    }
}
