using System;
using System.Collections.Generic;
using System.Globalization;
using System.IO;
using System.Runtime.ExceptionServices;
using System.Text;
using System.Threading;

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

    /// <summary>Writes RSSCAN01 (docs/kontrakty.md 2) from the start to the end, without going back. The columns are put together by
    /// a few threads, in parts, and each part is written in its turn, so the file is the same whatever their number.</summary>
    internal sealed class ScanWriter
    {
        private const int Blocks = 13;
        private const int Threads = 4;
        /// <summary>So many parts may wait for their turn: a slow disk must not fill the memory with them.</summary>
        private const int Waiting = 2 * Threads;
        private const int PartNodes = Column<int>.Size;
        private static readonly int[] Width = { 8, 8, 4, 4, 4, 4, 4, 4, 4, 4, 2, 1 };

        private static readonly string[] AccountIds = { "mft", "logfile", "bitmap", "badclusters", "indexes", "usn", "txf", "deleted", "metadata", "reserved" };

        private sealed class Part
        {
            internal byte[] Bytes = new byte[0];
            internal int Used;
            /// <summary>The number of the part that lies here ready, -1 when none does.</summary>
            internal int Number = -1;
        }

        private readonly Stream output;
        private readonly RecordStore store;
        private readonly Tree tree;
        private readonly Action<long, long> step;
        private readonly Action<long> writing;
        private readonly object gate = new object();
        private readonly Part[] parts = new Part[Waiting];
        /// <summary>Where the names of each part of the nodes begin, in units.</summary>
        private uint[] namesAt;
        private int taken;
        private int written;
        private bool over;
        private Exception failed;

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
            int each = (int)(((long)n + PartNodes - 1) / PartNodes);
            namesAt = new uint[each + 1];
            long units = 0;
            for (int part = 0; part < each; part++)
            {
                namesAt[part] = (uint)units;
                for (int node = part * PartNodes; node < End(part); node++) units += store.NameLength[tree.NodeName[node]];
                if (units > uint.MaxValue) throw new NtfsException("Na dysku jest więcej nazw plików, niż program potrafi zapisać.");
            }
            namesAt[each] = (uint)units;
            byte[] header = Encoding.ASCII.GetBytes(Header(summary));
            byte[] start = new byte[24];
            Encoding.ASCII.GetBytes("RSSCAN01", 0, 8, start, 0);
            Put32(start, 8, (uint)header.Length);
            Put32(start, 12, (uint)n);
            Put32(start, 16, (uint)units);
            writing(start.Length + header.Length + 2 * Padded(8L * n) + 8 * Padded(4L * n) + Padded(2L * n) + Padded(n) + Padded(2 * units));
            output.Write(start, 0, start.Length);
            output.Write(header, 0, header.Length);
            Columns(each, n);
            step((long)Blocks * n, (long)Blocks * n);
        }

        private int End(int part)
        {
            return (int)Math.Min((part + 1L) * PartNodes, tree.Nodes);
        }

        private static long Padded(long bytes)
        {
            return (bytes + 7) & ~7L;
        }

        /// <summary>This thread only writes, and says how far it is; whatever stops it stops the others first.</summary>
        private void Columns(int each, int n)
        {
            int count = Blocks * each;
            for (int i = 0; i < parts.Length; i++) parts[i] = new Part();
            Thread[] threads = new Thread[Math.Min(Threads, Math.Max(1, Environment.ProcessorCount))];
            try
            {
                for (int i = 0; i < threads.Length; i++)
                {
                    threads[i] = Hand(delegate () { Work(each, count); });
                    threads[i].Start();
                }
                for (int number = 0; number < count; number++)
                {
                    step((long)(number / each) * n + (long)(number % each) * PartNodes, (long)Blocks * n);
                    Part part = parts[number % Waiting];
                    lock (gate)
                    {
                        while (part.Number != number && failed == null) Monitor.Wait(gate);
                        if (failed != null) ExceptionDispatchInfo.Capture(failed).Throw();
                    }
                    output.Write(part.Bytes, 0, part.Used);
                    lock (gate)
                    {
                        written = number + 1;
                        Monitor.PulseAll(gate);
                    }
                }
            }
            finally
            {
                lock (gate)
                {
                    over = true;
                    Monitor.PulseAll(gate);
                }
                foreach (Thread t in threads) if (t != null && (t.ThreadState & ThreadState.Unstarted) == 0) t.Join();
            }
        }

        /// <summary>A computer may have as few processors as there are of these threads: whoever works on it goes first.</summary>
        internal static Thread Hand(ThreadStart work)
        {
            Thread t = new Thread(work);
            t.IsBackground = true;
            t.Priority = ThreadPriority.BelowNormal;
            return t;
        }

        private void Work(int each, int count)
        {
            try
            {
                while (true)
                {
                    int number;
                    lock (gate)
                    {
                        number = taken++;
                        while (number >= written + Waiting && !over) Monitor.Wait(gate);
                        if (over || number >= count) return;
                    }
                    Part part = parts[number % Waiting];
                    Fill(part, number / each, number % each);
                    lock (gate)
                    {
                        part.Number = number;
                        Monitor.PulseAll(gate);
                    }
                }
            }
            catch (Exception e)
            {
                lock (gate)
                {
                    if (failed == null) failed = e;
                    over = true;
                    Monitor.PulseAll(gate);
                }
            }
        }

        private void Fill(Part part, int block, int at)
        {
            int from = at * PartNodes, to = End(at);
            bool names = block == Width.Length;
            long bytes = names ? 2L * (namesAt[at + 1] - namesAt[at]) : (long)(to - from) * Width[block];
            long columnBytes = names ? 2L * namesAt[namesAt.Length - 1] : (long)tree.Nodes * Width[block];
            // What fills up to the eighths stands once, after the whole column: names of a part before the last may end anywhere.
            int room = (int)(to == tree.Nodes ? bytes + Padded(columnBytes) - columnBytes : bytes);
            if (part.Bytes.Length < room) part.Bytes = new byte[room];
            byte[] b = part.Bytes;
            int used = 0;
            switch (block)
            {
                case 0: for (int i = from; i < to; i++, used += 8) Put64(b, used, tree.IsMain(i) ? store.Alloc[tree.RecordOf(i)] : 0); break;
                case 1: for (int i = from; i < to; i++, used += 8) Put64(b, used, tree.IsOrphanFolder(i) ? 0 : store.Size[tree.RecordOf(i)]); break;
                case 2: for (int i = from; i < to; i++, used += 4) Put32(b, used, unchecked((uint)tree.ParentNode(i))); break;
                case 3: for (int i = from; i < to; i++, used += 4) Put32(b, used, unchecked((uint)tree.NodePrimary[i])); break;
                case 4: for (int i = from; i < to; i++, used += 4) Put32(b, used, (uint)tree.RecordOf(i)); break;
                case 5:
                    uint mine = namesAt[at];
                    for (int i = from; i < to; i++, used += 4)
                    {
                        Put32(b, used, mine);
                        mine += store.NameLength[tree.NodeName[i]];
                    }
                    break;
                case 6: for (int i = from; i < to; i++, used += 4) Put32(b, used, tree.FlagsOf(i)); break;
                case 7: for (int i = from; i < to; i++, used += 4) Put32(b, used, tree.IsOrphanFolder(i) ? 0 : store.Modified[tree.RecordOf(i)]); break;
                case 8: for (int i = from; i < to; i++, used += 4) Put32(b, used, tree.IsOrphanFolder(i) ? 0 : store.Accessed[tree.RecordOf(i)]); break;
                case 9: for (int i = from; i < to; i++, used += 4) Put32(b, used, tree.IsOrphanFolder(i) ? 0 : store.Created[tree.RecordOf(i)]); break;
                case 10:
                    for (int i = from; i < to; i++)
                    {
                        int sequence = tree.IsOrphanFolder(i) ? 0 : store.Sequence[tree.RecordOf(i)];
                        b[used++] = (byte)sequence;
                        b[used++] = (byte)(sequence >> 8);
                    }
                    break;
                case 11: for (int i = from; i < to; i++) b[used++] = store.NameLength[tree.NodeName[i]]; break;
                default:
                    for (int i = from; i < to; i++)
                    {
                        int name = tree.NodeName[i];
                        int length = store.NameLength[name] * 2;
                        uint start = store.NameAt[name];
                        Buffer.BlockCopy(store.Pool.Block(start), NamePool.Offset(start) * 2, b, used, length);
                        used += length;
                    }
                    break;
            }
            while (used < room) b[used++] = 0;
            part.Used = used;
        }

        private static void Put64(byte[] b, int at, long size)
        {
            long v = BitConverter.DoubleToInt64Bits(size);
            Put32(b, at, unchecked((uint)v));
            Put32(b, at + 4, unchecked((uint)(v >> 32)));
        }

        private static void Put32(byte[] b, int at, uint value)
        {
            b[at] = (byte)value;
            b[at + 1] = (byte)(value >> 8);
            b[at + 2] = (byte)(value >> 16);
            b[at + 3] = (byte)(value >> 24);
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
