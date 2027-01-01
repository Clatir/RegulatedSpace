using System;
using System.Collections.Generic;
using System.IO;

namespace RegulatedSpace.Ntfs
{
    /// <summary>One stream of a metadata file with all its pieces.</summary>
    internal sealed class MetadataStream
    {
        internal RunMap Map;
        /// <summary>The content itself, when it is small enough to sit in the record.</summary>
        internal byte[] Resident;
        internal bool Found;
        internal long DataSize;
        internal long InitializedSize;
        /// <summary>A piece of the list of fragments could not be read.</summary>
        internal bool Incomplete;
    }

    /// <summary>The file table: where its records lie, how many there are and which of them it says are in use.</summary>
    internal sealed class MasterFileTable
    {
        internal const int MaxListBytes = 1 << 20;
        private const int WindowBytes = 1 << 16;

        private struct Piece
        {
            internal long Lowest;
            internal ulong Record;
        }

        private readonly VolumeReader volume;
        private readonly BootSector boot;
        private MetadataStream data;
        private MetadataStream bitmap;
        private byte[] window;
        private long windowAt = -1;
        private int windowBytes;

        internal MasterFileTable(VolumeReader volume, BootSector boot)
        {
            this.volume = volume;
            this.boot = boot;
            if (!Load()) throw new NtfsException("Początek spisu plików (MFT) jest nieczytelny. Uruchom sprawdzanie dysku w Windowsie.");
        }

        internal long Records;

        /// <summary>Records the table should have, but no fragment of it holds them.</summary>
        internal long MissingAtEnd;

        internal RunMap Map
        {
            get { return data.Map; }
        }

        /// <summary>Reads the map of the table again, because a running Windows makes the table longer. False: nothing better than
        /// the previous map, which stays: a table never gets shorter, but a record of its list can be caught in the middle of a write.</summary>
        internal bool Load()
        {
            byte[] first = new byte[boot.RecordBytes];
            if (!ReadFirst(boot.MftCluster, first) && !ReadFirst(boot.MirrorCluster, first)) return false;
            MetadataStream table = OpenStream(0, first, AttributeType.Data, null);
            if (!table.Found || table.Resident != null || table.Map.NextVcn == 0) return false;
            long bytes = Math.Min(table.DataSize, table.InitializedSize);
            if (bytes < boot.RecordBytes) return false;
            long expected = bytes / boot.RecordBytes;
            long mapped = table.Map.NextVcn * boot.ClusterBytes / boot.RecordBytes;
            long records = Math.Min(expected, mapped);
            if (records > int.MaxValue - Column<int>.Size) throw new NtfsException("Spis plików jest większy, niż program potrafi odczytać.");
            if (data != null && (records < Records || table.Incomplete && !data.Incomplete)) return false;
            data = table;
            Records = records;
            MissingAtEnd = expected - records;
            bitmap = OpenStream(0, first, AttributeType.Bitmap, table.Map);
            windowAt = -1;
            return true;
        }

        private bool ReadFirst(long cluster, byte[] record)
        {
            if (cluster < 0 || cluster >= boot.Clusters) return false;
            try { volume.Read(cluster * boot.ClusterBytes, record, 0, record.Length); }
            catch (IOException) { return false; }
            return RecordHeader.Open(record, 0, record.Length, boot.SectorBytes) == RecordCheck.Good && RecordHeader.Base(record, 0) == 0;
        }

        /// <summary>Reads records that lie next to each other in the table; false when any of them cannot be read.</summary>
        internal bool Read(long first, int count, byte[] buffer)
        {
            long offset = first * boot.RecordBytes;
            int bytes = count * boot.RecordBytes;
            if (Map.MappedFrom(offset, bytes) < bytes) return false;
            try { Map.Read(volume, offset, buffer, 0, bytes); }
            catch (IOException) { return false; }
            return true;
        }

        /// <summary>A hint: these records are read next.</summary>
        internal void Ahead(long first, int count)
        {
            volume.Ahead(Map.Parts(first * boot.RecordBytes, count * boot.RecordBytes));
        }

        /// <summary>What the table's own bitmap says about a record: a hint for records that cannot be read. Null: not known.</summary>
        internal bool? MarkedUsed(long record)
        {
            long at = record >> 3;
            int bit = 1 << (int)(record & 7);
            if (!bitmap.Found) return null;
            if (bitmap.Resident != null) return at < bitmap.Resident.Length ? (bitmap.Resident[at] & bit) != 0 : (bool?)null;
            if (at >= bitmap.InitializedSize) return null;
            if (windowAt < 0 || at < windowAt || at >= windowAt + windowBytes)
            {
                if (window == null) window = new byte[WindowBytes];
                windowAt = at - at % WindowBytes;
                windowBytes = (int)bitmap.Map.MappedFrom(windowAt, WindowBytes);
                try { if (windowBytes > 0) bitmap.Map.Read(volume, windowAt, window, 0, windowBytes); }
                catch (IOException) { windowBytes = 0; }
            }
            return at < windowAt + windowBytes ? (window[(int)(at - windowAt)] & bit) != 0 : (bool?)null;
        }

        /// <summary>The next question about the bitmap reads it from the volume again.</summary>
        internal void ForgetBitmap()
        {
            windowAt = -1;
        }

        /// <summary>The allocation map of the volume ($Bitmap).</summary>
        internal MetadataStream OpenVolumeBitmap()
        {
            byte[] record = new byte[boot.RecordBytes];
            if (!Read(6, 1, record) || RecordHeader.Open(record, 0, record.Length, boot.SectorBytes) != RecordCheck.Good) return null;
            return OpenStream(6, record, AttributeType.Data, Map);
        }

        /// <summary>Puts an unnamed stream together, also when its list of fragments is divided between records.</summary>
        /// <param name="table">The map to find those records with; null while the table's own map is being built: Windows keeps
        /// each next piece of it in a part that the previous pieces already describe.</param>
        private MetadataStream OpenStream(uint number, byte[] record, uint type, RunMap table)
        {
            MetadataStream stream = new MetadataStream();
            stream.Map = new RunMap(boot.ClusterBytes, boot.Clusters);
            byte[] list = null;
            AttributeReader a = new AttributeReader(record, 0);
            while (a.Next())
            {
                if (a.Type == AttributeType.AttributeList) list = ReadList(ref a, stream);
            }
            if (list == null)
            {
                AddPieces(stream, record, type, -1);
                return stream;
            }
            List<Piece> pieces = FindPieces(list, type);
            byte[] other = new byte[boot.RecordBytes];
            foreach (Piece piece in pieces)
            {
                ulong target = piece.Record & 0xFFFFFFFFFFFFUL;
                if (target == number)
                {
                    AddPieces(stream, record, type, piece.Lowest);
                    continue;
                }
                RunMap map = table ?? stream.Map;
                if (!ReadExtension(map, (long)target, other, number) || !AddPieces(stream, other, type, piece.Lowest)) stream.Incomplete = true;
            }
            return stream;
        }

        private byte[] ReadList(ref AttributeReader a, MetadataStream stream)
        {
            if (!a.NonResident)
            {
                byte[] value = new byte[a.ValueLength];
                Buffer.BlockCopy(a.Buffer, a.ValueAt, value, 0, value.Length);
                return value;
            }
            long size = Math.Min(a.DataSize, a.InitializedSize);
            RunMap map = new RunMap(boot.ClusterBytes, boot.Clusters);
            if (size <= 0 || size > MaxListBytes || !map.Add(0, a.Buffer, a.RunsAt, a.End) || map.MappedFrom(0, size) < size)
            {
                stream.Incomplete = true;
                return new byte[0];
            }
            byte[] list = new byte[(int)size];
            try { map.Read(volume, 0, list, 0, list.Length); }
            catch (IOException) { stream.Incomplete = true; }
            return list;
        }

        private static List<Piece> FindPieces(byte[] list, uint type)
        {
            List<Piece> pieces = new List<Piece>();
            int at = 0;
            while (at + 26 <= list.Length)
            {
                int length = Bytes.U16(list, at + 4);
                if (length < 26 || at + length > list.Length) break;
                if (Bytes.U32(list, at) == type && list[at + 6] == 0)
                {
                    Piece piece;
                    piece.Lowest = Bytes.I64(list, at + 8);
                    piece.Record = Bytes.U64(list, at + 16);
                    pieces.Add(piece);
                }
                at += length;
            }
            pieces.Sort(delegate (Piece x, Piece y) { return x.Lowest.CompareTo(y.Lowest); });
            return pieces;
        }

        private bool ReadExtension(RunMap map, long target, byte[] buffer, uint owner)
        {
            if (target > int.MaxValue) return false;
            long offset = target * boot.RecordBytes;
            if (map.MappedFrom(offset, buffer.Length) < buffer.Length) return false;
            try { map.Read(volume, offset, buffer, 0, buffer.Length); }
            catch (IOException) { return false; }
            return RecordHeader.Open(buffer, 0, buffer.Length, boot.SectorBytes) == RecordCheck.Good
                && (RecordHeader.Base(buffer, 0) & 0xFFFFFFFFFFFFUL) == owner && RecordHeader.Base(buffer, 0) != 0;
        }

        /// <summary>Adds the stream's pieces found in one record; <paramref name="lowest"/> -1 takes them all.</summary>
        private static bool AddPieces(MetadataStream stream, byte[] record, uint type, long lowest)
        {
            bool found = false;
            AttributeReader a = new AttributeReader(record, 0);
            while (a.Next())
            {
                if (a.Type != type || !a.Unnamed) continue;
                if (!a.NonResident)
                {
                    stream.Resident = new byte[a.ValueLength];
                    Buffer.BlockCopy(record, a.ValueAt, stream.Resident, 0, a.ValueLength);
                }
                else
                {
                    if (lowest >= 0 && a.LowestVcn != lowest) continue;
                    if (!stream.Map.Add(a.LowestVcn, record, a.RunsAt, a.End)) stream.Incomplete = true;
                    if (a.LowestVcn != 0) { found = true; continue; }
                }
                stream.Found = true;
                stream.DataSize = a.DataSize;
                stream.InitializedSize = a.InitializedSize;
                found = true;
            }
            return found;
        }
    }
}
