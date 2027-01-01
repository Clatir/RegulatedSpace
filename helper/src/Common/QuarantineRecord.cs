// The size of a file exactly as the scan counts it (docs/kontrakty.md 1): from the file's own record in the file table, not
// from what Windows says about it, because Windows hides compression, extra streams and the cloud. Without any call of
// Windows, so that the same code can be compared with the scan on a disk image (helper/tests/quarantine-cli).
using System;
using System.Collections.Generic;
using System.Text;

namespace RegulatedSpace
{
    public interface IRecordSource
    {
        int ClusterBytes { get; }
        long Clusters { get; }
        /// <summary>The record of this number, or null when it is not in use.</summary>
        byte[] Record(long number);
        /// <summary>Whole clusters from the disk.</summary>
        byte[] Read(long cluster, int count);
    }

    public sealed class RecordName
    {
        /// <summary>The number of the folder, without its sequence.</summary>
        public long Parent;
        public string Name;
    }

    /// <summary>What the file table knows about one file or folder.</summary>
    public sealed class RecordFacts
    {
        public long Number;
        public int Sequence;
        public bool Directory;
        /// <summary>As a list of its folder would give them.</summary>
        public uint Attributes;
        /// <summary>FILETIME; `Changed` moves with every change of content, rights, names and attributes.</summary>
        public long Created, Written, Changed;
        /// <summary>The place of the last change in the journal of the disk, which a program cannot set back; 0 = the disk keeps none.</summary>
        public long Usn;
        /// <summary>The number of its owner and rights in the table of the disk: two files with the same ones have the same number.</summary>
        public long Security;
        /// <summary>The kind of the reparse point; 0 = there is none.</summary>
        public uint Tag;
        /// <summary>Size on disk; the index of a folder does not count to it.</summary>
        public long Bytes;
        /// <summary>Every name except the short ones.</summary>
        public readonly List<RecordName> Names = new List<RecordName>();
    }

    /// <summary>The record says something that cannot be true: nothing is done with such a file.</summary>
    public class BadRecord : Exception
    {
        public BadRecord(string why) : base(why) { }
    }

    public sealed class RecordReader
    {
        const uint StandardInformation = 0x10, AttributeList = 0x20, FileName = 0x30, IndexAllocation = 0xA0, IndexBitmap = 0xB0, ReparsePoint = 0xC0, End = 0xFFFFFFFF;
        const long NumberMask = 0xFFFFFFFFFFFFL;
        const int MaxListBytes = 1 << 20;

        struct Run
        {
            public long Lcn, Length;
        }

        readonly IRecordSource source;
        RecordFacts facts;
        long index;
        readonly List<long> others = new List<long>();

        public RecordReader(IRecordSource source)
        {
            this.source = source;
        }

        static int U16(byte[] b, int at) { return b[at] | b[at + 1] << 8; }
        static uint U32(byte[] b, int at) { return BitConverter.ToUInt32(b, at); }
        static long I64(byte[] b, int at) { return BitConverter.ToInt64(b, at); }

        /// <summary>null = there is no such file any more. Throws BadRecord.</summary>
        public RecordFacts Read(long number)
        {
            byte[] b = source.Record(number);
            if (b == null) return null;
            facts = new RecordFacts();
            facts.Number = number;
            index = 0;
            others.Clear();
            Open(b);
            if (I64(b, 0x20) != 0) return null;
            facts.Sequence = U16(b, 0x10);
            facts.Directory = (U16(b, 0x16) & 2) != 0;
            Take(b);
            foreach (long other in others.ToArray())
            {
                byte[] more = source.Record(other);
                if (more == null) throw new BadRecord("brak części rekordu " + number);
                Open(more);
                if ((I64(more, 0x20) & NumberMask) != number) throw new BadRecord("część rekordu " + number + " należy do innego pliku");
                Take(more);
            }
            if (!facts.Directory) facts.Bytes += index;
            RecordFacts done = facts;
            facts = null;
            return done;
        }

        /// <summary>
        /// Checks the header. On the disk the last two bytes of every sector are swapped for a mark; Windows gives the record
        /// with the real ones back in place already. All of them equal to the mark = as on the disk.
        /// </summary>
        static void Open(byte[] b)
        {
            if (b.Length < 512 || U32(b, 0) != 0x454C4946) throw new BadRecord("rekord bez sygnatury");
            if ((U16(b, 0x16) & 1) == 0) throw new BadRecord("rekord wolny");
            int fix = U16(b, 4), parts = U16(b, 6) - 1;
            if (parts < 1 || b.Length % parts != 0 || fix < 0x28 || fix + 2 + parts * 2 > b.Length) throw new BadRecord("nagłówek rekordu");
            int stride = b.Length / parts, mark = U16(b, fix);
            bool raw = true;
            for (int i = 1; i <= parts; i++) raw &= U16(b, i * stride - 2) == mark;
            for (int i = 1; raw && i <= parts; i++)
            {
                b[i * stride - 2] = b[fix + i * 2];
                b[i * stride - 1] = b[fix + i * 2 + 1];
            }
        }

        void Take(byte[] b)
        {
            int at = U16(b, 0x14);
            long end = U32(b, 0x18);
            if (at < 0x28 || (at & 7) != 0 || end > b.Length) throw new BadRecord("początek atrybutów");
            while (true)
            {
                if (at + 4 > end) throw new BadRecord("koniec atrybutów");
                uint type = U32(b, at);
                if (type == End) return;
                if (at + 24 > end) throw new BadRecord("koniec atrybutów");
                long length = U32(b, at + 4);
                if (length < 24 || (length & 7) != 0 || length > end - at) throw new BadRecord("długość atrybutu");
                Attribute(b, at, (int)length, type);
                at += (int)length;
            }
        }

        void Attribute(byte[] b, int at, int length, uint type)
        {
            int nameLength = b[at + 9], nameAt = at + U16(b, at + 10);
            if (nameLength > 0 && nameAt + nameLength * 2 > at + length) throw new BadRecord("nazwa atrybutu");
            if (b[at + 8] != 0)
            {
                if (length < 0x40) throw new BadRecord("nagłówek atrybutu");
                List<Run> runs = Runs(b, at + U16(b, at + 0x20), at + length);
                long clusters = 0;
                foreach (Run r in runs) if (r.Lcn >= 0) clusters += r.Length;
                if (clusters > source.Clusters) throw new BadRecord("więcej klastrów niż na dysku");
                bool folderIndex = (type == IndexAllocation || type == IndexBitmap) && nameLength == 4 && Encoding.Unicode.GetString(b, nameAt, 8) == "$I30";
                if (folderIndex) index += clusters * source.ClusterBytes;
                else facts.Bytes += clusters * source.ClusterBytes;
                bool first = I64(b, at + 0x10) == 0;
                if (type == AttributeList) List(Content(runs, I64(b, at + 0x30)));
                else if (type == ReparsePoint && first) Reparse(Content(runs, Math.Min(4, I64(b, at + 0x30))), 0, 4);
                return;
            }
            int valueAt = at + U16(b, at + 0x14);
            long valueLength = U32(b, at + 0x10);
            if (valueAt + valueLength > at + length) throw new BadRecord("wartość atrybutu");
            switch (type)
            {
                case StandardInformation:
                    if (valueLength < 0x24) throw new BadRecord("atrybuty pliku");
                    facts.Created = I64(b, valueAt);
                    facts.Written = I64(b, valueAt + 8);
                    facts.Changed = I64(b, valueAt + 16);
                    // The highest bits are a note of NTFS about its index, gone with the next write of this record. 0x40000 says here
                    // „has extended attributes”; in a list it would be RECALL_ON_OPEN, so a program Windows has checked looked like a file of a cloud.
                    facts.Attributes = U32(b, valueAt + 0x20) & 0x0FFBFFFF;
                    if (valueLength < 0x48) break;
                    facts.Security = U32(b, valueAt + 0x34);
                    facts.Usn = I64(b, valueAt + 0x40);
                    break;
                case FileName:
                    if (valueLength < 0x42 || valueLength < 0x42 + b[valueAt + 0x40] * 2) throw new BadRecord("nazwa pliku");
                    // 2 = only the short name of another one.
                    if (b[valueAt + 0x41] == 2) break;
                    RecordName n = new RecordName();
                    n.Parent = I64(b, valueAt) & NumberMask;
                    // Not through Encoding, which would replace half of a surrogate pair.
                    char[] name = new char[b[valueAt + 0x40]];
                    Buffer.BlockCopy(b, valueAt + 0x42, name, 0, name.Length * 2);
                    n.Name = new string(name);
                    facts.Names.Add(n);
                    break;
                case ReparsePoint:
                    Reparse(b, valueAt, valueLength);
                    break;
                case AttributeList:
                    byte[] list = new byte[valueLength];
                    Buffer.BlockCopy(b, valueAt, list, 0, list.Length);
                    List(list);
                    break;
            }
        }

        void Reparse(byte[] b, int at, long length)
        {
            if (length < 4 || at + 4 > b.Length) throw new BadRecord("punkt ponownej analizy");
            facts.Tag = U32(b, at);
            if (facts.Tag == 0) throw new BadRecord("punkt ponownej analizy");
        }

        /// <summary>The numbers of the other records of the file.</summary>
        void List(byte[] list)
        {
            for (int at = 0; at + 26 <= list.Length; )
            {
                int length = U16(list, at + 4);
                if (length < 26 || at + length > list.Length) throw new BadRecord("lista atrybutów");
                long number = I64(list, at + 16) & NumberMask;
                if (number != facts.Number && !others.Contains(number)) others.Add(number);
                at += length;
            }
        }

        byte[] Content(List<Run> runs, long bytes)
        {
            if (bytes <= 0 || bytes > MaxListBytes) throw new BadRecord("długość atrybutu");
            byte[] all = new byte[bytes];
            int done = 0;
            foreach (Run r in runs)
            {
                for (long i = 0; i < r.Length && done < all.Length; i++)
                {
                    if (r.Lcn < 0) throw new BadRecord("dziura w liście atrybutów");
                    byte[] cluster = source.Read(r.Lcn + i, 1);
                    int take = Math.Min(cluster.Length, all.Length - done);
                    Buffer.BlockCopy(cluster, 0, all, done, take);
                    done += take;
                }
            }
            if (done < all.Length) throw new BadRecord("niepełna lista atrybutów");
            return all;
        }

        List<Run> Runs(byte[] b, int at, int end)
        {
            List<Run> runs = new List<Run>();
            long lcn = 0;
            while (at < end && b[at] != 0)
            {
                int lengthBytes = b[at] & 15, offsetBytes = b[at] >> 4;
                if (lengthBytes == 0 || lengthBytes > 8 || offsetBytes > 8 || at + 1 + lengthBytes + offsetBytes > end) throw new BadRecord("lista fragmentów");
                Run r = new Run();
                r.Length = Signed(b, at + 1, lengthBytes);
                if (r.Length <= 0) throw new BadRecord("lista fragmentów");
                if (offsetBytes == 0) r.Lcn = -1;
                else
                {
                    lcn = unchecked(lcn + Signed(b, at + 1 + lengthBytes, offsetBytes));
                    if (lcn != -1 && (lcn < 0 || lcn >= source.Clusters || r.Length > source.Clusters - lcn)) throw new BadRecord("fragment poza dyskiem");
                    r.Lcn = lcn;
                }
                runs.Add(r);
                at += 1 + lengthBytes + offsetBytes;
            }
            return runs;
        }

        static long Signed(byte[] b, int at, int count)
        {
            long value = (sbyte)b[at + count - 1];
            for (int i = count - 2; i >= 0; i--) value = value << 8 | b[at + i];
            return value;
        }
    }
}
