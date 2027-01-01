using System;
using System.Collections.Generic;

namespace RegulatedSpace.Ntfs
{
    /// <summary>The flags of a node, as in the result file (docs/kontrakty.md 2), and our own marks above them.</summary>
    internal static class NodeFlags
    {
        internal const uint Dir = 1;
        internal const uint Reparse = 2;
        internal const uint Sparse = 4;
        internal const uint Compressed = 8;
        internal const uint Wof = 16;
        internal const uint Encrypted = 32;
        internal const uint System = 64;
        internal const uint Hidden = 128;
        internal const uint Cloud = 256;
        internal const uint Recall = 512;
        internal const uint Link = 1024;
        internal const uint Multi = 2048;
        internal const uint Streams = 4096;
        internal const uint Resident = 8192;
        internal const uint Orphan = 16384;
        internal const uint Pinned = 65536;
        internal const uint Unpinned = 131072;
        internal const uint Surrogate = 262144;
        internal const uint ReadOnly = 524288;
        internal const uint Public = (1u << 20) - 1;
    }

    internal enum RecordState : byte
    {
        Free = 0,
        Base = 1,
        Extension = 2,
        Unreadable = 3
    }

    internal enum Problem : byte
    {
        None = 0,
        /// <summary>The disk did not give the sectors.</summary>
        NotRead,
        /// <summary>No fragment of the file table holds the record.</summary>
        NotMapped,
        Signature,
        Torn,
        Header,
        /// <summary>An attribute of the record points outside it.</summary>
        Attribute,
        /// <summary>A list of fragments that cannot be true.</summary>
        Runs,
        /// <summary>The mark of a link or a cloud file could not be read.</summary>
        Mark,
        /// <summary>The list of a file's parts could not be read.</summary>
        List,
        /// <summary>The list of a file's parts and the records themselves do not agree.</summary>
        Parts
    }

    /// <summary>A record that carries on another one.</summary>
    internal struct ExtensionPart
    {
        internal uint Record;
        internal uint Base;
        internal ushort BaseSequence;
        internal bool Dead;
        /// <summary>The file's own list of attributes names this record.</summary>
        internal bool Listed;
        internal uint Flags;
        internal long Alloc;
        internal long Index;
        internal long Size;
        /// <summary>See <see cref="RecordStore.Missing"/>.</summary>
        internal long Missing;
        internal int FirstName;
    }

    /// <summary>What the list of attributes of a file says: a part of it lies in this record.</summary>
    internal struct ListedPart
    {
        internal uint Base;
        internal uint Record;
        internal ushort Sequence;
    }

    /// <summary>A list of attributes that lies outside the record.</summary>
    internal struct FarList
    {
        internal uint Record;
        internal long Cluster;
        internal long Length;
        internal byte[] Runs;
    }

    /// <summary>A mark (reparse tag) that lies outside the record.</summary>
    internal struct FarMark
    {
        internal uint Record;
        internal long Cluster;
    }

    /// <summary>What the scan keeps of the file table: columns by record number, names in a list of their own.</summary>
    internal sealed class RecordStore
    {
        internal const uint Nobody = uint.MaxValue;

        private const uint TagWof = 0x80000017;
        private const uint TagCloud = 0x9000001A;
        private const uint TagCloudMask = 0xFFFF0FFF;
        private const uint TagSurrogate = 0x20000000;
        private const long UnixEpoch = 116444736000000000;

        internal readonly NamePool Pool = new NamePool();

        // By record number.
        internal readonly Column<byte> State = new Column<byte>();
        internal readonly Column<ushort> Sequence = new Column<ushort>();
        internal readonly Column<uint> Flags = new Column<uint>();
        internal readonly Column<long> Alloc = new Column<long>();
        /// <summary>The length of the main stream; for a folder the bytes of its index, because its size is always 0.</summary>
        internal readonly Column<long> Size = new Column<long>();
        internal readonly Column<uint> Modified = new Column<uint>();
        internal readonly Column<uint> Accessed = new Column<uint>();
        internal readonly Column<uint> Created = new Column<uint>();
        /// <summary>The first name + 1; for an extension its place in the list + 1.</summary>
        internal readonly Column<int> First = new Column<int>();
        internal long Records;

        // By name.
        internal readonly Column<uint> NameOwner = new Column<uint>();
        internal readonly Column<uint> NameParent = new Column<uint>();
        internal readonly Column<ushort> NameParentSequence = new Column<ushort>();
        internal readonly Column<uint> NameAt = new Column<uint>();
        internal readonly Column<byte> NameLength = new Column<byte>();
        internal readonly Column<byte> NameDosOnly = new Column<byte>();
        /// <summary>The next name of the same record + 1.</summary>
        internal readonly Column<int> NameNext = new Column<int>();
        internal int Names;

        internal readonly Column<ExtensionPart> Extensions = new Column<ExtensionPart>();
        internal int ExtensionCount;
        internal readonly List<FarMark> FarMarks = new List<FarMark>();
        internal readonly List<ListedPart> ListedParts = new List<ListedPart>();
        internal readonly List<FarList> FarLists = new List<FarList>();
        /// <summary>For the files with a list of attributes: the clusters their streams should have, holes too, less the ones described in
        /// the first record. With all the parts of the file it comes to 0.</summary>
        internal readonly Dictionary<uint, long> Missing = new Dictionary<uint, long>();

        private readonly int recordBytes;
        private readonly int sectorBytes;
        private readonly int clusterBytes;
        private readonly long clusters;
        private readonly int[] nameValues;

        internal RecordStore(BootSector boot)
        {
            recordBytes = boot.RecordBytes;
            sectorBytes = boot.SectorBytes;
            clusterBytes = boot.ClusterBytes;
            clusters = boot.Clusters;
            nameValues = new int[boot.RecordBytes / 24];
        }

        internal void Reach(long records)
        {
            int count = (int)records;
            State.Reach(count);
            Sequence.Reach(count);
            Flags.Reach(count);
            Alloc.Reach(count);
            Size.Reach(count);
            Modified.Reach(count);
            Accessed.Reach(count);
            Created.Reach(count);
            First.Reach(count);
            Records = records;
        }

        /// <summary>The part of the columns the last record lay in: the next one nearly always lies there too.</summary>
        private int touched = -1;

        private void Touch(int record)
        {
            if (record >> Column<int>.Shift == touched) return;
            touched = record >> Column<int>.Shift;
            State.Touch(record);
            Sequence.Touch(record);
            Flags.Touch(record);
            Alloc.Touch(record);
            Size.Touch(record);
            Modified.Touch(record);
            Accessed.Touch(record);
            Created.Touch(record);
            First.Touch(record);
        }

        internal RecordState StateOf(int record)
        {
            return (RecordState)State[record];
        }

        /// <summary>Takes one record from the buffer. The records' own "in use" flag decides; the table's bitmap is asked only
        /// about records without a signature.</summary>
        internal Problem Take(int record, byte[] b, int at, MasterFileTable table)
        {
            switch (RecordHeader.Open(b, at, recordBytes, sectorBytes))
            {
                case RecordCheck.Good:
                    return Parse(record, b, at);
                case RecordCheck.Free:
                    return Problem.None;
                case RecordCheck.NotFile:
                    bool? used = table.MarkedUsed(record);
                    if (used == false || used == null && IsEmpty(b, at)) return Problem.None;
                    MarkUnreadable(record);
                    return Problem.Signature;
                case RecordCheck.Torn:
                    MarkUnreadable(record);
                    return Problem.Torn;
                default:
                    MarkUnreadable(record);
                    return Problem.Header;
            }
        }

        /// <summary>Takes a record in use as Windows gave it: it never comes torn, and the table's bitmap has nothing to add. False: it is
        /// damaged.</summary>
        internal bool TakeLive(int record, byte[] b)
        {
            return RecordHeader.Check(b, 0, recordBytes) == RecordCheck.Good && Parse(record, b, 0) == Problem.None;
        }

        internal void MarkUnreadable(int record)
        {
            Touch(record);
            State[record] = (byte)RecordState.Unreadable;
        }

        private bool IsEmpty(byte[] b, int at)
        {
            for (int i = 0; i < recordBytes; i++)
            {
                if (b[at + i] != 0) return false;
            }
            return true;
        }

        /// <summary>Forgets what was taken from a record, before it is read again.</summary>
        internal void Reset(int record)
        {
            RecordState state = StateOf(record);
            if (state == RecordState.Free) return;
            int first = First[record];
            if (state == RecordState.Extension)
            {
                ExtensionPart part = Extensions[first - 1];
                part.Dead = true;
                Extensions[first - 1] = part;
                KillNames(part.FirstName);
            }
            else if (state == RecordState.Base)
            {
                KillNames(first);
                Missing.Remove((uint)record);
            }
            State[record] = (byte)RecordState.Free;
            Sequence[record] = 0;
            Flags[record] = 0;
            Alloc[record] = 0;
            Size[record] = 0;
            Modified[record] = 0;
            Accessed[record] = 0;
            Created[record] = 0;
            First[record] = 0;
        }

        private void KillNames(int name)
        {
            while (name != 0)
            {
                NameOwner[name - 1] = Nobody;
                name = NameNext[name - 1];
            }
        }

        private Problem Parse(int record, byte[] b, int at)
        {
            Problem problem = Problem.None;
            bool directory = RecordHeader.IsDirectory(b, at);
            uint flags = directory ? NodeFlags.Dir : 0;
            uint modified = 0, accessed = 0, created = 0;
            long alloc = 0, index = 0, size = 0, missing = 0;
            bool listed = false;
            int names = 0;
            int dosName = -1;
            ulong owner = RecordHeader.Base(b, at);
            FarList list = new FarList();
            AttributeReader a = new AttributeReader(b, at);
            while (a.Next())
            {
                bool main = false;
                switch (a.Type)
                {
                    case AttributeType.StandardInformation:
                        if (a.NonResident || a.ValueLength < 0x24) { problem = Problem.Attribute; break; }
                        created = Seconds(Bytes.I64(b, a.ValueAt));
                        modified = Seconds(Bytes.I64(b, a.ValueAt + 8));
                        accessed = Seconds(Bytes.I64(b, a.ValueAt + 24));
                        flags |= FromAttributes(Bytes.U32(b, a.ValueAt + 0x20));
                        break;
                    case AttributeType.AttributeList:
                        if (owner != 0) break;
                        listed = true;
                        if (!a.NonResident) { AddListed((uint)record, b, a.ValueAt, a.ValueAt + a.ValueLength); break; }
                        list.Runs = new byte[a.End - a.RunsAt];
                        Buffer.BlockCopy(b, a.RunsAt, list.Runs, 0, list.Runs.Length);
                        list.Record = (uint)record;
                        list.Length = Math.Min(a.DataSize, a.InitializedSize);
                        RunReader start = new RunReader(b, a.RunsAt, a.End, clusters);
                        if (start.Next()) list.Cluster = start.Lcn;
                        break;
                    case AttributeType.FileName:
                        if (a.NonResident || a.ValueLength < 0x44 || a.ValueLength < 0x42 + b[a.ValueAt + 0x40] * 2 || b[a.ValueAt + 0x40] == 0) { problem = Problem.Attribute; break; }
                        if (b[a.ValueAt + 0x41] == 2) dosName = a.ValueAt;
                        else nameValues[names++] = a.ValueAt;
                        break;
                    case AttributeType.Data:
                        main = a.Unnamed;
                        if (main) flags |= FromStream(a.Flags);
                        else if (!a.Named("WofCompressedData")) flags |= NodeFlags.Streams;
                        if (!main || directory) break;
                        if (!a.NonResident) flags |= NodeFlags.Resident;
                        if (!a.NonResident || a.LowestVcn == 0)
                        {
                            size = a.DataSize;
                            if (size < 0) { size = 0; problem = Problem.Attribute; }
                        }
                        break;
                    case AttributeType.ReparsePoint:
                        flags |= NodeFlags.Reparse;
                        if (a.NonResident)
                        {
                            if (a.LowestVcn != 0) break;
                            RunReader first = new RunReader(b, a.RunsAt, a.End, clusters);
                            if (first.Next() && first.Lcn >= 0)
                            {
                                FarMark mark;
                                mark.Record = (uint)record;
                                mark.Cluster = first.Lcn;
                                FarMarks.Add(mark);
                            }
                        }
                        else if (a.ValueLength >= 4) flags |= FromTag(Bytes.U32(b, a.ValueAt));
                        else problem = Problem.Attribute;
                        break;
                }
                if (!a.NonResident) continue;
                long real = 0;
                if (a.LowestVcn == 0) missing = unchecked(missing + a.AllocatedSize / clusterBytes);
                RunReader run = new RunReader(b, a.RunsAt, a.End, clusters);
                while (run.Next())
                {
                    missing = unchecked(missing - run.Length);
                    if (run.Lcn < 0) continue;
                    // One stream cannot hold more clusters than the volume has.
                    if (run.Length > clusters - real) { run.Bad = true; break; }
                    real += run.Length;
                }
                if (run.Bad) problem = Problem.Runs;
                if ((a.Type == AttributeType.IndexAllocation || a.Type == AttributeType.Bitmap) && a.Named("$I30")) index = Bytes.Add(index, real * clusterBytes);
                else alloc = Bytes.Add(alloc, real * clusterBytes);
            }
            if (a.Bad) problem = Problem.Attribute;

            Touch(record);
            Sequence[record] = RecordHeader.Sequence(b, at);
            if (owner == 0)
            {
                // A record with a problem of its own is reported anyway.
                if (list.Runs != null && problem == Problem.None) FarLists.Add(list);
                if (listed) Missing[(uint)record] = missing;
                State[record] = (byte)RecordState.Base;
                Flags[record] = flags;
                Alloc[record] = directory ? alloc : Bytes.Add(alloc, index);
                Size[record] = directory ? index : size;
                Modified[record] = modified;
                Accessed[record] = accessed;
                Created[record] = created;
                First[record] = AddNames((uint)record, b, names, dosName);
                return problem;
            }
            ExtensionPart part;
            part.Record = (uint)record;
            part.Base = RecordNumber(owner);
            part.BaseSequence = (ushort)(owner >> 48);
            part.Dead = false;
            part.Listed = false;
            part.Flags = flags;
            part.Alloc = alloc;
            part.Index = index;
            part.Size = size;
            part.Missing = missing;
            part.FirstName = AddNames(part.Base, b, names, dosName);
            Extensions.Reach(ExtensionCount + 1);
            Extensions.Touch(ExtensionCount);
            Extensions[ExtensionCount++] = part;
            State[record] = (byte)RecordState.Extension;
            First[record] = ExtensionCount;
            return problem;
        }

        /// <summary>Remembers which other records the list of a file names. Its entries go by type, so one record often comes several
        /// times in a row. False: the list ends before its length says.</summary>
        internal bool AddListed(uint owner, byte[] b, int at, int end)
        {
            uint last = owner;
            while (at + 26 <= end)
            {
                int length = Bytes.U16(b, at + 4);
                if (length < 26 || at + length > end) return false;
                ulong target = Bytes.U64(b, at + 16);
                ListedPart part;
                part.Base = owner;
                part.Record = RecordNumber(target);
                part.Sequence = (ushort)(target >> 48);
                if (part.Record != owner && part.Record != last) ListedParts.Add(part);
                last = part.Record;
                at += length;
            }
            return at == end;
        }

        /// <summary>Finds the record a list names and marks it; false when it is not there or belongs to something else.</summary>
        internal bool Claim(ListedPart listed)
        {
            if (listed.Record >= Records || StateOf((int)listed.Record) != RecordState.Extension) return false;
            int at = First[(int)listed.Record] - 1;
            ExtensionPart part = Extensions[at];
            // NTFS takes 0 as „any sequence”.
            if (listed.Sequence != 0 && listed.Sequence != Sequence[(int)listed.Record]) return false;
            if (part.Base != listed.Base || part.BaseSequence != Sequence[(int)listed.Base]) return false;
            part.Listed = true;
            Extensions[at] = part;
            return true;
        }

        private static uint RecordNumber(ulong reference)
        {
            ulong number = reference & 0xFFFFFFFFFFFFUL;
            return number >= int.MaxValue ? Nobody : (uint)number;
        }

        private int AddNames(uint owner, byte[] b, int names, int dosName)
        {
            // An 8.3 name counts only when the file has no other; the other one may still come from another record.
            bool dosOnly = names == 0 && dosName >= 0;
            if (dosOnly) nameValues[names++] = dosName;
            int first = 0;
            for (int i = names - 1; i >= 0; i--)
            {
                int value = nameValues[i];
                int units = b[value + 0x40];
                ulong parent = Bytes.U64(b, value);
                first = AddName(owner, RecordNumber(parent), (ushort)(parent >> 48), Pool.Add(b, value + 0x42, units), units, dosOnly, first);
            }
            return first;
        }

        /// <summary>A name of our own, for records that have none.</summary>
        internal int AddName(uint owner, uint parent, string name)
        {
            return AddName(owner, parent, 0, Pool.Add(name), name.Length, false, 0);
        }

        private int AddName(uint owner, uint parent, ushort parentSequence, uint at, int units, bool dosOnly, int next)
        {
            int i = Names;
            if (i == int.MaxValue - Column<int>.Size) throw new NtfsException("Na dysku jest więcej nazw plików, niż program potrafi zapamiętać.");
            // Names come one after another, so a new part begins only with the first of its names.
            if ((i & (Column<int>.Size - 1)) == 0)
            {
                NameOwner.Reach(i + 1);
                NameOwner.Touch(i);
                NameParent.Reach(i + 1);
                NameParent.Touch(i);
                NameParentSequence.Reach(i + 1);
                NameParentSequence.Touch(i);
                NameAt.Reach(i + 1);
                NameAt.Touch(i);
                NameLength.Reach(i + 1);
                NameLength.Touch(i);
                NameDosOnly.Reach(i + 1);
                NameDosOnly.Touch(i);
                NameNext.Reach(i + 1);
                NameNext.Touch(i);
            }
            NameOwner[i] = owner;
            NameParent[i] = parent;
            NameParentSequence[i] = parentSequence;
            NameAt[i] = at;
            NameLength[i] = (byte)units;
            NameDosOnly[i] = dosOnly ? (byte)1 : (byte)0;
            NameNext[i] = next;
            Names = i + 1;
            return Names;
        }

        /// <summary>The name in a record whose sectors do not fit together, so that the skipped place has a path. The name belongs to
        /// nobody and never becomes a node; 0 when there is none.</summary>
        internal int SalvageName(byte[] b, int at)
        {
            uint used = Bytes.U32(b, at + 0x18);
            int first = Bytes.U16(b, at + 0x14);
            if (used > recordBytes || first < 0x28 || first + 8 > used || RecordHeader.Base(b, at) != 0) return 0;
            AttributeReader a = new AttributeReader(b, at);
            while (a.Next())
            {
                if (a.Type != AttributeType.FileName || a.NonResident || a.ValueLength < 0x44) continue;
                int units = b[a.ValueAt + 0x40];
                if (units == 0 || a.ValueLength < 0x42 + units * 2 || b[a.ValueAt + 0x41] == 2) continue;
                ulong parent = Bytes.U64(b, a.ValueAt);
                return AddName(Nobody, RecordNumber(parent), (ushort)(parent >> 48), Pool.Add(b, a.ValueAt + 0x42, units), units, false, 0);
            }
            return 0;
        }

        internal void AddFlags(int record, uint flags)
        {
            RecordState state = StateOf(record);
            if (state == RecordState.Base) Flags[record] |= flags;
            if (state != RecordState.Extension) return;
            ExtensionPart part = Extensions[First[record] - 1];
            part.Flags |= flags;
            Extensions[First[record] - 1] = part;
        }

        private static uint Seconds(long fileTime)
        {
            long seconds = (fileTime - UnixEpoch) / 10000000;
            return fileTime > UnixEpoch && seconds <= uint.MaxValue ? (uint)seconds : 0;
        }

        private static uint FromAttributes(uint attributes)
        {
            uint flags = 0;
            if ((attributes & 0x1) != 0) flags |= NodeFlags.ReadOnly;
            if ((attributes & 0x2) != 0) flags |= NodeFlags.Hidden;
            if ((attributes & 0x4) != 0) flags |= NodeFlags.System;
            if ((attributes & 0x200) != 0) flags |= NodeFlags.Sparse;
            if ((attributes & 0x400) != 0) flags |= NodeFlags.Reparse;
            if ((attributes & 0x800) != 0) flags |= NodeFlags.Compressed;
            if ((attributes & 0x4000) != 0) flags |= NodeFlags.Encrypted;
            // Not 0x40000: RECALL_ON_OPEN is only in lists of folders. Here that bit says „has extended attributes”, and Windows 11
            // gives those to every program it has checked.
            if ((attributes & 0x401000) != 0) flags |= NodeFlags.Recall;
            if ((attributes & 0x80000) != 0) flags |= NodeFlags.Pinned;
            if ((attributes & 0x100000) != 0) flags |= NodeFlags.Unpinned;
            return flags;
        }

        private static uint FromStream(int stream)
        {
            uint flags = 0;
            if ((stream & 0x00FF) != 0) flags |= NodeFlags.Compressed;
            if ((stream & 0x4000) != 0) flags |= NodeFlags.Encrypted;
            if ((stream & 0x8000) != 0) flags |= NodeFlags.Sparse;
            return flags;
        }

        internal static uint FromTag(uint tag)
        {
            uint flags = NodeFlags.Reparse;
            if (tag == TagWof) flags |= NodeFlags.Wof;
            if ((tag & TagCloudMask) == TagCloud) flags |= NodeFlags.Cloud;
            if ((tag & TagSurrogate) != 0) flags |= NodeFlags.Surrogate;
            return flags;
        }
    }
}
