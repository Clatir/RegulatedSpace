namespace RegulatedSpace.Ntfs
{
    internal static class AttributeType
    {
        internal const uint StandardInformation = 0x10;
        internal const uint AttributeList = 0x20;
        internal const uint FileName = 0x30;
        internal const uint Data = 0x80;
        internal const uint IndexAllocation = 0xA0;
        internal const uint Bitmap = 0xB0;
        internal const uint ReparsePoint = 0xC0;
        internal const uint End = 0xFFFFFFFF;
    }

    internal enum RecordCheck
    {
        Good,
        Free,
        /// <summary>The signature is not FILE.</summary>
        NotFile,
        /// <summary>The sectors of the record do not belong to one write.</summary>
        Torn,
        /// <summary>The header points outside the record.</summary>
        Broken
    }

    /// <summary>The header of a FILE record.</summary>
    internal static class RecordHeader
    {
        internal const int Directory = 2;
        private const uint FileSignature = 0x454C4946;
        private const int Stride = 512;

        /// <summary>Checks one record and puts the real ends of its sectors back in place. Works on the buffer once.</summary>
        internal static RecordCheck Open(byte[] b, int at, int size, int sectorBytes)
        {
            if (Bytes.U32(b, at) != FileSignature) return RecordCheck.NotFile;
            if ((Bytes.U16(b, at + 0x16) & 1) == 0) return RecordCheck.Free;
            int fixups = Bytes.U16(b, at + 4);
            int parts = Bytes.U16(b, at + 6) - 1;
            int stride = parts == size / Stride ? Stride : parts == size / sectorBytes ? sectorBytes : 0;
            if (stride == 0 || parts < 1 || (fixups & 1) != 0 || fixups < 0x28 || fixups + 2 + parts * 2 > stride - 2) return RecordCheck.Broken;
            int mark = Bytes.U16(b, at + fixups);
            bool torn = false;
            for (int i = 1; i <= parts; i++)
            {
                int end = at + i * stride - 2;
                if (Bytes.U16(b, end) != mark) { torn = true; continue; }
                b[end] = b[at + fixups + i * 2];
                b[end + 1] = b[at + fixups + i * 2 + 1];
            }
            return torn ? RecordCheck.Torn : Check(b, at, size);
        }

        /// <summary>Checks the header of a record whose sectors have their real ends.</summary>
        internal static RecordCheck Check(byte[] b, int at, int size)
        {
            if (Bytes.U32(b, at) != FileSignature) return RecordCheck.NotFile;
            int first = Bytes.U16(b, at + 0x14);
            uint used = Bytes.U32(b, at + 0x18);
            return first < 0x28 || (first & 7) != 0 || used > size || first + 8 > used ? RecordCheck.Broken : RecordCheck.Good;
        }

        internal static bool IsDirectory(byte[] b, int at)
        {
            return (Bytes.U16(b, at + 0x16) & Directory) != 0;
        }

        internal static ushort Sequence(byte[] b, int at)
        {
            return (ushort)Bytes.U16(b, at + 0x10);
        }

        /// <summary>The record this one extends; 0 when it stands on its own.</summary>
        internal static ulong Base(byte[] b, int at)
        {
            return Bytes.U64(b, at + 0x20);
        }
    }

    /// <summary>Walks the attributes of one checked record. Every offset it hands out lies inside the attribute.</summary>
    internal struct AttributeReader
    {
        internal readonly byte[] Buffer;
        private readonly int end;
        private int next;

        internal uint Type;
        internal int At;
        internal int End;
        internal bool NonResident;
        internal int Flags;
        private int nameAt;
        private int nameLength;
        /// <summary>Resident only.</summary>
        internal int ValueAt;
        internal int ValueLength;
        /// <summary>Not resident only.</summary>
        internal long LowestVcn;
        internal int RunsAt;
        internal bool Bad;

        internal AttributeReader(byte[] b, int record)
        {
            Buffer = b;
            next = record + Bytes.U16(b, record + 0x14);
            end = record + (int)Bytes.U32(b, record + 0x18);
            Type = 0;
            At = 0;
            End = 0;
            NonResident = false;
            Flags = 0;
            nameAt = 0;
            nameLength = 0;
            ValueAt = 0;
            ValueLength = 0;
            LowestVcn = 0;
            RunsAt = 0;
            Bad = false;
        }

        internal bool Next()
        {
            if (next + 4 > end) return Fail();
            At = next;
            Type = Bytes.U32(Buffer, At);
            if (Type == AttributeType.End) return false;
            if (At + 24 > end) return Fail();
            uint length = Bytes.U32(Buffer, At + 4);
            if (length < 24 || (length & 7) != 0 || length > end - At) return Fail();
            End = At + (int)length;
            next = End;
            NonResident = Buffer[At + 8] != 0;
            nameLength = Buffer[At + 9];
            nameAt = At + Bytes.U16(Buffer, At + 10);
            if (nameLength > 0 && nameAt + nameLength * 2 > End) return Fail();
            Flags = Bytes.U16(Buffer, At + 12);
            if (NonResident)
            {
                if (length < 0x40) return Fail();
                LowestVcn = Bytes.I64(Buffer, At + 0x10);
                int runs = Bytes.U16(Buffer, At + 0x20);
                if (LowestVcn < 0 || runs < 0x40 || runs > length) return Fail();
                RunsAt = At + runs;
                return true;
            }
            uint value = Bytes.U32(Buffer, At + 0x10);
            int offset = Bytes.U16(Buffer, At + 0x14);
            if (offset > length || value > length - offset) return Fail();
            ValueAt = At + offset;
            ValueLength = (int)value;
            return true;
        }

        private bool Fail()
        {
            Bad = true;
            return false;
        }

        internal bool Unnamed
        {
            get { return nameLength == 0; }
        }

        internal bool Named(string name)
        {
            if (nameLength != name.Length) return false;
            for (int i = 0; i < name.Length; i++)
            {
                if (Bytes.U16(Buffer, nameAt + i * 2) != name[i]) return false;
            }
            return true;
        }

        /// <summary>Not resident only, and only in the first piece: the bytes of all its clusters, holes too.</summary>
        internal long AllocatedSize
        {
            get { return Bytes.I64(Buffer, At + 0x28); }
        }

        internal long DataSize
        {
            get { return NonResident ? Bytes.I64(Buffer, At + 0x30) : ValueLength; }
        }

        internal long InitializedSize
        {
            get { return NonResident ? Bytes.I64(Buffer, At + 0x38) : ValueLength; }
        }
    }
}
