using System;

namespace RegulatedSpace.Ntfs
{
    /// <summary>One value per record (or name), in parts that exist only where something was written: a table that claims
    /// millions of records it does not have costs nothing.</summary>
    internal sealed class Column<T> where T : struct
    {
        internal const int Shift = 16;
        internal const int Size = 1 << Shift;
        private const int Mask = Size - 1;

        // What untouched parts read as; never written, see Touch.
        private static readonly T[] Zeros = new T[Size];

        private T[][] parts = new T[0][];

        internal T this[int i]
        {
            get { return parts[i >> Shift][i & Mask]; }
            set { parts[i >> Shift][i & Mask] = value; }
        }

        internal void Reach(int count)
        {
            int needed = (count + Mask) >> Shift;
            int old = parts.Length;
            if (needed <= old) return;
            Array.Resize(ref parts, Math.Max(needed, Math.Min(old * 2, int.MaxValue >> Shift)));
            for (int i = old; i < parts.Length; i++) parts[i] = Zeros;
        }

        /// <summary>Makes the part with this index writable.</summary>
        internal void Touch(int i)
        {
            if (ReferenceEquals(parts[i >> Shift], Zeros)) parts[i >> Shift] = new T[Size];
        }
    }

    /// <summary>All names in one text, in blocks, so that it grows without a copy.</summary>
    internal sealed class NamePool
    {
        private const int Shift = 20;
        private const int Size = 1 << Shift;
        private const int Mask = Size - 1;

        private char[][] blocks = new char[16][];
        private int count;
        private int used = Size;

        /// <summary>Adds UTF-16 units from a record; a name never crosses into the next block.</summary>
        internal uint Add(byte[] b, int at, int units)
        {
            char[] block = Room(units);
            Buffer.BlockCopy(b, at, block, used * 2, units * 2);
            return Added(units);
        }

        internal uint Add(string text)
        {
            char[] block = Room(text.Length);
            text.CopyTo(0, block, used, text.Length);
            return Added(text.Length);
        }

        private char[] Room(int units)
        {
            if (count == 0 || used + units > Size)
            {
                if (count == 1 << (32 - Shift)) throw new NtfsException("Na dysku jest więcej nazw plików, niż program potrafi zapamiętać.");
                if (count == blocks.Length) Array.Resize(ref blocks, count * 2);
                blocks[count++] = new char[Size];
                used = 0;
            }
            return blocks[count - 1];
        }

        private uint Added(int units)
        {
            uint at = (uint)(count - 1) << Shift | (uint)used;
            used += units;
            return at;
        }

        internal char[] Block(uint at)
        {
            return blocks[at >> Shift];
        }

        internal static int Offset(uint at)
        {
            return (int)(at & Mask);
        }

        internal bool Is(uint at, int units, string text, bool ignoreCase)
        {
            if (units != text.Length) return false;
            char[] block = Block(at);
            int from = Offset(at);
            for (int i = 0; i < units; i++)
            {
                char c = block[from + i], t = text[i];
                if (c == t) continue;
                if (!ignoreCase || c > 127 || (c | 32) != (t | 32) || (c | 32) < 'a' || (c | 32) > 'z') return false;
            }
            return true;
        }
    }
}
