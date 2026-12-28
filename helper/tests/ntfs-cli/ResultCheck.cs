using System;
using System.IO;

namespace RegulatedSpace.NtfsCli
{
    /// <summary>Whatever was on the disk, the result has to keep the shape the program relies on (docs/kontrakty.md 2).</summary>
    internal static class ResultCheck
    {
        private const uint Dir = 1, Link = 1024, Multi = 2048;

        /// <summary>Null when the result is sound, otherwise what is wrong with it.</summary>
        internal static string Problem(MemoryStream result)
        {
            byte[] b = result.GetBuffer();
            long length = result.Length;
            if (length < 24) return "za krótki";
            int header = BitConverter.ToInt32(b, 8);
            int n = BitConverter.ToInt32(b, 12);
            long units = BitConverter.ToUInt32(b, 16);
            if (header <= 0 || (header & 7) != 0 || n < 1) return "nagłówek";
            long at = 24L + header;
            long[] starts = new long[13];
            int[] widths = { 8, 8, 4, 4, 4, 4, 4, 4, 4, 4, 2, 1 };
            for (int i = 0; i < widths.Length; i++)
            {
                starts[i] = at;
                at = (at + (long)widths[i] * n + 7) & ~7L;
            }
            starts[12] = at;
            at = (at + units * 2 + 7) & ~7L;
            if (at != length) return "długość " + length + " zamiast " + at;
            int[] parents = new int[n];
            uint[] flags = new uint[n];
            Buffer.BlockCopy(b, (int)starts[2], parents, 0, n * 4);
            Buffer.BlockCopy(b, (int)starts[6], flags, 0, n * 4);
            if (parents[0] != -1 || (flags[0] & Dir) == 0) return "korzeń";
            // 1 = on the way up now, 2 = known to reach the root.
            byte[] seen = new byte[n];
            seen[0] = 2;
            for (int i = 0; i < n; i++)
            {
                double alloc = BitConverter.ToDouble(b, (int)starts[0] + i * 8);
                double size = BitConverter.ToDouble(b, (int)starts[1] + i * 8);
                if (!(alloc >= 0) || !(size >= 0) || double.IsInfinity(alloc) || double.IsInfinity(size)) return "rozmiar węzła " + i;
                if (i > 0 && (parents[i] < 0 || parents[i] >= n || (flags[parents[i]] & Dir) == 0)) return "rodzic węzła " + i;
                if (BitConverter.ToUInt32(b, (int)starts[5] + i * 4) + b[starts[11] + i] > units) return "nazwa węzła " + i;
                if (i > 0 && b[starts[11] + i] == 0) return "pusta nazwa węzła " + i;
                int primary = BitConverter.ToInt32(b, (int)starts[3] + i * 4);
                uint mark = flags[i] & (Link | Multi);
                if (primary == -1 ? mark != 0 : primary == i ? mark != Multi : primary < 0 || primary >= n || mark != Link || alloc != 0 || (flags[primary] & Multi) == 0) return "główna nazwa węzła " + i;
            }
            for (int i = 0; i < n; i++)
            {
                int node = i;
                while (seen[node] == 0) { seen[node] = 1; node = parents[node]; }
                if (seen[node] == 1) return "pętla rodziców w węźle " + i;
                for (node = i; seen[node] == 1; node = parents[node]) seen[node] = 2;
            }
            return null;
        }
    }
}
