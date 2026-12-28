using System;
using System.Collections.Generic;
using System.Globalization;
using System.IO;
using System.Text;

namespace RegulatedSpace.Ntfs
{
    internal struct SkippedPlace
    {
        internal string Path;
        internal string Reason;
        internal string Detail;
    }

    /// <summary>What goes to the header of the result.</summary>
    internal sealed class ScanSummary
    {
        internal ScanFacts Facts;
        internal string Serial;
        internal int ClusterBytes;
        internal long TotalBytes;
        internal long FinishedAtMs;
        internal long UsedBefore;
        internal long UsedAfter;
        internal long FreeAfter;
        /// <summary>-1: the allocation map could not be read.</summary>
        internal long BitmapUsed;
        internal List<SkippedPlace> Skipped;
    }

    /// <summary>Writes RSSCAN01 (docs/kontrakty.md 2) from the start to the end, without going back.</summary>
    internal sealed class ScanWriter
    {
        private const int BufferBytes = 1 << 20;
        private const int Blocks = 13;

        private static readonly string[] AccountIds = { "mft", "logfile", "bitmap", "badclusters", "indexes", "usn", "txf", "deleted", "metadata", "reserved" };

        private readonly Stream output;
        private readonly RecordStore store;
        private readonly Tree tree;
        private readonly Action<long, long> step;
        private readonly Action<long> writing;
        private readonly byte[] buffer = new byte[BufferBytes];
        private int used;
        private long written;
        private int block;

        internal ScanWriter(Stream output, RecordStore store, Tree tree, Action<long, long> step, Action<long> writing)
        {
            this.output = output;
            this.store = store;
            this.tree = tree;
            this.step = step;
            this.writing = writing;
        }

        internal void Write(ScanSummary summary)
        {
            int n = tree.Nodes;
            long units = 0;
            for (int node = 0; node < n; node++) units += store.NameLength[tree.NodeName[node]];
            if (units > uint.MaxValue) throw new NtfsException("Na dysku jest więcej nazw plików, niż program potrafi zapisać.");
            byte[] header = Encoding.ASCII.GetBytes(Header(summary));
            byte[] start = new byte[24];
            Encoding.ASCII.GetBytes("RSSCAN01", 0, 8, start, 0);
            Put32(start, 8, (uint)header.Length);
            Put32(start, 12, (uint)n);
            Put32(start, 16, (uint)units);
            writing(start.Length + header.Length + 2 * Padded(8L * n) + 8 * Padded(4L * n) + Padded(2L * n) + Padded(n) + Padded(2 * units));
            output.Write(start, 0, start.Length);
            output.Write(header, 0, header.Length);

            Longs(n, delegate (int i) { return BitConverter.DoubleToInt64Bits(IsMain(i) ? store.Alloc[tree.RecordOf(i)] : 0); });
            Longs(n, delegate (int i) { return BitConverter.DoubleToInt64Bits(tree.IsOrphanFolder(i) ? 0 : store.Size[tree.RecordOf(i)]); });
            Ints(n, delegate (int i) { return unchecked((uint)tree.ParentNode(i)); });
            Ints(n, delegate (int i) { return unchecked((uint)tree.NodePrimary[i]); });
            Ints(n, delegate (int i) { return (uint)tree.RecordOf(i); });
            uint at = 0;
            Ints(n, delegate (int i) { uint mine = at; at += store.NameLength[tree.NodeName[i]]; return mine; });
            Ints(n, delegate (int i) { return tree.FlagsOf(i); });
            Ints(n, delegate (int i) { return tree.IsOrphanFolder(i) ? 0 : store.Modified[tree.RecordOf(i)]; });
            Ints(n, delegate (int i) { return tree.IsOrphanFolder(i) ? 0 : store.Accessed[tree.RecordOf(i)]; });
            Ints(n, delegate (int i) { return tree.IsOrphanFolder(i) ? 0 : store.Created[tree.RecordOf(i)]; });
            for (int i = 0; i < n; i++)
            {
                Room(i, 2);
                int sequence = tree.IsOrphanFolder(i) ? 0 : store.Sequence[tree.RecordOf(i)];
                buffer[used++] = (byte)sequence;
                buffer[used++] = (byte)(sequence >> 8);
            }
            EndBlock();
            for (int i = 0; i < n; i++)
            {
                Room(i, 1);
                buffer[used++] = store.NameLength[tree.NodeName[i]];
            }
            EndBlock();
            for (int i = 0; i < n; i++)
            {
                int name = tree.NodeName[i];
                int bytes = store.NameLength[name] * 2;
                Room(i, bytes);
                uint from = store.NameAt[name];
                Buffer.BlockCopy(store.Pool.Block(from), NamePool.Offset(from) * 2, buffer, used, bytes);
                used += bytes;
            }
            EndBlock();
            Flush();
            step((long)Blocks * n, (long)Blocks * n);
        }

        /// <summary>The root and the folder of orphans take no space of their own: the root's clusters are in the accounts.</summary>
        private bool IsMain(int node)
        {
            if (node == 0 || tree.IsOrphanFolder(node)) return false;
            int primary = tree.NodePrimary[node];
            return primary < 0 || primary == node;
        }

        private static long Padded(long bytes)
        {
            return (bytes + 7) & ~7L;
        }

        private void Longs(int n, Func<int, long> value)
        {
            for (int i = 0; i < n; i++)
            {
                Room(i, 8);
                long v = value(i);
                Put32(buffer, used, unchecked((uint)v));
                Put32(buffer, used + 4, unchecked((uint)(v >> 32)));
                used += 8;
            }
            EndBlock();
        }

        private void Ints(int n, Func<int, uint> value)
        {
            for (int i = 0; i < n; i++)
            {
                Room(i, 4);
                Put32(buffer, used, value(i));
                used += 4;
            }
            EndBlock();
        }

        private static void Put32(byte[] b, int at, uint value)
        {
            b[at] = (byte)value;
            b[at + 1] = (byte)(value >> 8);
            b[at + 2] = (byte)(value >> 16);
            b[at + 3] = (byte)(value >> 24);
        }

        private void Room(int i, int bytes)
        {
            if ((i & 0xFFFF) == 0) step((long)block * tree.Nodes + i, (long)Blocks * tree.Nodes);
            if (used + bytes > BufferBytes) Flush();
        }

        private void EndBlock()
        {
            while (((written + used) & 7) != 0)
            {
                if (used == BufferBytes) Flush();
                buffer[used++] = 0;
            }
            block++;
        }

        private void Flush()
        {
            output.Write(buffer, 0, used);
            written += used;
            used = 0;
        }

        // ---- the header

        private string Header(ScanSummary s)
        {
            StringBuilder j = new StringBuilder(4096);
            j.Append("{\"format\":1,\"source\":\"mft\",\"startedAt\":");
            Number(j, s.Facts.StartedAtMs);
            j.Append(",\"finishedAt\":");
            Number(j, s.FinishedAtMs);
            j.Append(",\"volume\":{\"letter\":");
            if (s.Facts.Letter == null) j.Append("null");
            else Text(j, s.Facts.Letter);
            j.Append(",\"path\":");
            Text(j, s.Facts.Path ?? "");
            j.Append(",\"label\":");
            Text(j, s.Facts.Label ?? "");
            j.Append(",\"fs\":\"NTFS\",\"serial\":");
            Text(j, s.Serial);
            j.Append(",\"clusterBytes\":");
            Number(j, s.ClusterBytes);
            j.Append(",\"totalBytes\":");
            Number(j, s.TotalBytes);
            j.Append(",\"kind\":");
            Text(j, s.Facts.Kind ?? "internal");
            j.Append(",\"system\":").Append(s.Facts.System ? "true" : "false");
            j.Append("},\"windows\":{\"usedBefore\":");
            Number(j, s.UsedBefore);
            j.Append(",\"usedAfter\":");
            Number(j, s.UsedAfter);
            j.Append(",\"freeAfter\":");
            Number(j, s.FreeAfter);
            j.Append("},\"bitmapUsed\":");
            if (s.BitmapUsed < 0) j.Append("null");
            else Number(j, s.BitmapUsed);
            j.Append(",\"accounts\":[");
            for (int i = 0; i < AccountIds.Length; i++)
            {
                if (i > 0) j.Append(',');
                j.Append("{\"id\":\"").Append(AccountIds[i]).Append("\",\"bytes\":");
                Number(j, tree.AccountBytes[i]);
                j.Append(",\"count\":");
                Number(j, tree.AccountCount[i]);
                j.Append('}');
            }
            j.Append("],\"skipped\":[");
            for (int i = 0; i < s.Skipped.Count; i++)
            {
                if (i > 0) j.Append(',');
                j.Append("{\"path\":");
                Text(j, s.Skipped[i].Path);
                j.Append(",\"reason\":");
                Text(j, s.Skipped[i].Reason);
                j.Append(",\"detail\":");
                Text(j, s.Skipped[i].Detail);
                j.Append('}');
            }
            j.Append("],\"lastAccessOn\":").Append(s.Facts.LastAccess < 0 ? "null" : s.Facts.LastAccess > 0 ? "true" : "false");
            j.Append('}');
            // Spaces end the header on a multiple of 8, so the length in the file and the padded length are the same number.
            while ((j.Length & 7) != 0) j.Append(' ');
            return j.ToString();
        }

        private static void Number(StringBuilder j, long value)
        {
            j.Append(value.ToString(CultureInfo.InvariantCulture));
        }

        /// <summary>Everything outside plain ASCII is escaped: names on the disk may hold half of a surrogate pair, which UTF-8
        /// cannot carry.</summary>
        private static void Text(StringBuilder j, string text)
        {
            j.Append('"');
            foreach (char c in text)
            {
                if (c == '"' || c == '\\') j.Append('\\').Append(c);
                else if (c < ' ' || c > '~') j.Append("\\u").Append(((int)c).ToString("x4", CultureInfo.InvariantCulture));
                else j.Append(c);
            }
            j.Append('"');
        }
    }
}
