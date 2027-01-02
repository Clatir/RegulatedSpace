using System;
using System.Collections.Generic;
using System.Diagnostics;
using System.Globalization;
using System.IO;
using RegulatedSpace.Ntfs;

namespace RegulatedSpace.NtfsCli
{
    /// <summary>An image file. Refuses what a raw volume in Windows would refuse: a read that does not match its sectors.</summary>
    internal class FileSource : IVolumeSource, IReadAhead, IDisposable
    {
        private sealed class Fetched
        {
            internal long At;
            internal byte[] Bytes;
            internal IOException Failed;
        }

        /// <summary>What was read when it was announced, as the source of the service does it: it is as old as the announcement.</summary>
        private readonly Queue<Fetched> ahead = new Queue<Fetched>();
        internal long Used, Wasted;
        private readonly FileStream file;
        private readonly int sector;
        internal long FailFrom = -1;
        internal long FailTo = -1;
        private readonly List<Change> changes = new List<Change>();
        private readonly Stopwatch open = Stopwatch.StartNew();

        private sealed class Change
        {
            internal long At;
            internal byte[] Bytes;
            internal long From = 1;
            internal long To = 1;
            /// <summary>Shown so long after the opening, however many times it is read; 0 = the reads count.</summary>
            internal long Ms;
            internal long Reads;
        }

        internal FileSource(string path, int sector)
        {
            file = new FileStream(path, FileMode.Open, FileAccess.Read, FileShare.ReadWrite, 1);
            this.sector = sector;
        }

        public long Length
        {
            get { return file.Length; }
        }

        public int SectorBytes
        {
            get { return sector; }
        }

        internal static void CheckRange(long offset, int count, int sector, long length)
        {
            if (offset < 0 || count <= 0 || offset % sector != 0 || count % sector != 0 || offset + count > length)
            {
                throw new InvalidOperationException("Odczyt niewyrównany albo poza dyskiem: " + offset + " + " + count);
            }
        }

        /// <summary>A disk that changes under the scan: `place:bytes`, the first read of this place gets these bytes, later ones what
        /// the image holds. `2-3@place:bytes`: the second and the third read. `700ms@place:bytes`: every read of the first 700 ms.</summary>
        internal void Show(string text)
        {
            Change change = new Change();
            string[] parts = text.Split('@');
            if (parts.Length == 2 && parts[0].EndsWith("ms", StringComparison.Ordinal)) change.Ms = long.Parse(parts[0].Substring(0, parts[0].Length - 2), CultureInfo.InvariantCulture);
            else if (parts.Length == 2)
            {
                string[] reads = parts[0].Split('-');
                change.From = long.Parse(reads[0], CultureInfo.InvariantCulture);
                change.To = long.Parse(reads[1], CultureInfo.InvariantCulture);
            }
            parts = parts[parts.Length - 1].Split(':');
            change.At = long.Parse(parts[0], CultureInfo.InvariantCulture);
            change.Bytes = new byte[parts[1].Length / 2];
            for (int i = 0; i < change.Bytes.Length; i++) change.Bytes[i] = byte.Parse(parts[1].Substring(i * 2, 2), NumberStyles.HexNumber, CultureInfo.InvariantCulture);
            changes.Add(change);
        }

        public void Ahead(List<KeyValuePair<long, int>> ranges)
        {
            Forget();
            foreach (KeyValuePair<long, int> range in ranges)
            {
                Fetched f = new Fetched();
                f.At = range.Key;
                f.Bytes = new byte[range.Value];
                try { Now(f.At, f.Bytes, 0, f.Bytes.Length); }
                catch (IOException e) { f.Failed = e; }
                ahead.Enqueue(f);
            }
        }

        private void Forget()
        {
            Wasted += ahead.Count;
            ahead.Clear();
        }

        public virtual void Read(long offset, byte[] buffer, int index, int count)
        {
            Fetched f = ahead.Count > 0 ? ahead.Peek() : null;
            if (f == null || f.At != offset || f.Bytes.Length != count)
            {
                Forget();
                Now(offset, buffer, index, count);
                return;
            }
            ahead.Dequeue();
            Used++;
            if (f.Failed != null) throw f.Failed;
            Buffer.BlockCopy(f.Bytes, 0, buffer, index, count);
        }

        private void Now(long offset, byte[] buffer, int index, int count)
        {
            ReadFile(offset, buffer, index, count);
            foreach (Change change in changes)
            {
                if (change.At < offset || change.At + change.Bytes.Length > offset + count) continue;
                change.Reads++;
                if (change.Ms > 0 ? open.ElapsedMilliseconds > change.Ms : change.Reads < change.From || change.Reads > change.To) continue;
                Buffer.BlockCopy(change.Bytes, 0, buffer, index + (int)(change.At - offset), change.Bytes.Length);
            }
        }

        private void ReadFile(long offset, byte[] buffer, int index, int count)
        {
            CheckRange(offset, count, sector, file.Length);
            if (offset < FailTo && offset + count > FailFrom) throw new IOException("Błąd odczytu z testu");
            file.Position = offset;
            while (count > 0)
            {
                int read = file.Read(buffer, index, count);
                if (read <= 0) throw new IOException("Koniec obrazu");
                index += read;
                count -= read;
            }
        }

        public virtual void Dispose()
        {
            file.Dispose();
        }
    }

    /// <summary>The file table of an image, read without the engine; for small healthy images.</summary>
    internal sealed class TableOf : IDisposable
    {
        private readonly FileStream file;
        private readonly int cluster;
        internal readonly int Size;
        internal readonly long Records;
        private readonly List<long[]> table;

        internal TableOf(string path)
        {
            file = new FileStream(path, FileMode.Open, FileAccess.Read, FileShare.ReadWrite, 1);
            byte[] boot = At(0, 512);
            cluster = BitConverter.ToUInt16(boot, 11) * boot[13];
            Size = (sbyte)boot[64] > 0 ? boot[64] * cluster : 1 << -(sbyte)boot[64];
            byte[] first = Fixed(At(BitConverter.ToInt64(boot, 48) * cluster, Size));
            table = Runs(first);
            Records = BitConverter.ToInt64(first, Data(first) + 0x38) / Size;
            // The rest of a table in many pieces is told by its other records, each in a part that is known by then.
            for (long number = 1; number * Size < BytesOf(table) && BytesOf(table) < Records * Size; number++)
            {
                byte[] b = Record(number);
                if (InUse(b) && BitConverter.ToInt64(b, 0x20) == BitConverter.ToUInt16(first, 0x10) * (1L << 48)) table.AddRange(Runs(b));
            }
        }

        private byte[] At(long offset, int count)
        {
            byte[] b = new byte[count];
            file.Position = offset;
            file.ReadExactly(b, 0, count);
            return b;
        }

        private static byte[] Fixed(byte[] b)
        {
            if (BitConverter.ToUInt32(b, 0) != 0x454C4946) return b;
            int from = BitConverter.ToUInt16(b, 4);
            for (int i = 1; i < BitConverter.ToUInt16(b, 6); i++) Buffer.BlockCopy(b, from + i * 2, b, i * 512 - 2, 2);
            return b;
        }

        private static int Data(byte[] b)
        {
            return Find(b, 0x80);
        }

        /// <summary>A file of NTFS itself: it lies in $Extend.</summary>
        internal static bool IsOwn(byte[] b)
        {
            int name = Find(b, 0x30);
            return name >= 0 && (BitConverter.ToInt64(b, name + BitConverter.ToUInt16(b, name + 0x14)) & 0xFFFFFFFFFFFF) == 11;
        }

        private static int Find(byte[] b, uint type)
        {
            int at = BitConverter.ToUInt16(b, 0x14);
            while (BitConverter.ToUInt32(b, at) != type || b[at + 9] != 0)
            {
                if (BitConverter.ToUInt32(b, at) == 0xFFFFFFFF) return -1;
                at += BitConverter.ToInt32(b, at + 4);
            }
            return at;
        }

        /// <summary>Pairs: the place on the disk and the number of clusters.</summary>
        private static List<long[]> Runs(byte[] b)
        {
            List<long[]> runs = new List<long[]>();
            int at = Data(b);
            if (at < 0) return runs;
            at += BitConverter.ToUInt16(b, at + 0x20);
            long place = 0;
            for (; b[at] != 0; at += 1 + (b[at] & 15) + (b[at] >> 4))
            {
                int length = b[at] & 15;
                place += Number(b, at + 1 + length, b[at] >> 4);
                runs.Add(new long[] { place, Number(b, at + 1, length) });
            }
            return runs;
        }

        private long BytesOf(List<long[]> runs)
        {
            long clusters = 0;
            foreach (long[] run in runs) clusters += run[1];
            return clusters * cluster;
        }

        private static long Number(byte[] b, int at, int count)
        {
            long value = (sbyte)b[at + count - 1];
            for (int i = count - 2; i >= 0; i--) value = value << 8 | b[at + i];
            return value;
        }

        private byte[] Of(List<long[]> runs, long offset, int count)
        {
            byte[] b = new byte[count];
            for (int done = 0; done < count;)
            {
                long inside = offset + done;
                int i = 0;
                for (; inside >= runs[i][1] * cluster; i++) inside -= runs[i][1] * cluster;
                int take = (int)Math.Min(count - done, runs[i][1] * cluster - inside);
                Buffer.BlockCopy(At(runs[i][0] * cluster + inside, take), 0, b, done, take);
                done += take;
            }
            return b;
        }

        internal byte[] Record(long number)
        {
            return Fixed(Of(table, number * Size, Size));
        }

        internal byte[] Bitmap(long offset, int count)
        {
            return Of(Runs(Record(6)), offset, count);
        }

        internal static bool InUse(byte[] b)
        {
            return BitConverter.ToUInt32(b, 0) == 0x454C4946 && (b[0x16] & 1) != 0;
        }

        public void Dispose()
        {
            file.Dispose();
        }
    }

    /// <summary>A disk that is behind Windows: the reads show the first image, the questions are answered from the second one, the way
    /// NTFS answers them. A third image: what Windows says from the third question about the changes on.</summary>
    internal sealed class LiveSource : FileSource, ILiveVolume
    {
        private readonly TableOf old;
        private readonly TableOf later;
        private TableOf now;
        private long answers;
        private int journals;
        private bool grown;
        /// <summary>The changes are four minutes old, and the disk still does not have them.</summary>
        private readonly long changedAt = DateTimeOffset.UtcNow.ToUnixTimeMilliseconds() - 4 * 60 * 1000;
        internal long Questions;
        internal long Reads;

        internal LiveSource(string path, string live, string then, long answers) : base(path, 512)
        {
            this.answers = answers;
            old = new TableOf(path);
            now = new TableOf(live);
            later = then == null ? null : new TableOf(then);
        }

        private void Asked()
        {
            Questions++;
            if (--answers < 0) throw new IOException("Windows odmawia (z testu)");
        }

        public override void Read(long offset, byte[] buffer, int index, int count)
        {
            Reads++;
            grown = false;
            base.Read(offset, buffer, index, count);
        }

        /// <summary>As the journal has them: the first record of every changed file, never its parts, and nothing of NTFS's own.</summary>
        public ICollection<long> Changed(long sinceMs, Action check)
        {
            Asked();
            check();
            grown = true;
            if (++journals == 3 && later != null) now = later;
            HashSet<long> files = new HashSet<long>();
            if (changedAt < sinceMs) return files;
            for (long number = 24; number < Math.Max(old.Records, now.Records); number++)
            {
                byte[] before = number < old.Records ? old.Record(number) : new byte[now.Size];
                byte[] after = number < now.Records ? now.Record(number) : new byte[now.Size];
                if (before.AsSpan().SequenceEqual(after)) continue;
                foreach (byte[] b in new[] { before, after })
                {
                    if (!TableOf.InUse(b)) continue;
                    long file = BitConverter.ToInt64(b, 0x20) & 0xFFFFFFFFFFFF;
                    if (file == 0 && !TableOf.IsOwn(b)) files.Add(number);
                    else if (file >= 24) files.Add(file);
                }
            }
            return files;
        }

        /// <summary>The table gets longer at the last moment: just before it is asked about the changes.</summary>
        public long CountRecords()
        {
            Asked();
            return grown ? now.Records : old.Records;
        }

        public long ReadRecord(long number, byte[] buffer)
        {
            Asked();
            if (number < 0 || number >= now.Records || buffer.Length != now.Size) throw new InvalidOperationException("Pytanie o wpis " + number);
            for (; ; number--)
            {
                byte[] b = now.Record(number);
                if (!TableOf.InUse(b)) continue;
                Buffer.BlockCopy(b, 0, buffer, 0, b.Length);
                return number;
            }
        }

        public void ReadBitmap(long offset, byte[] buffer, int count)
        {
            Asked();
            Buffer.BlockCopy(now.Bitmap(offset, count), 0, buffer, 0, count);
        }

        public override void Dispose()
        {
            old.Dispose();
            now.Dispose();
            if (later != null) later.Dispose();
            base.Dispose();
        }
    }

    /// <summary>Times each phase from the engine's own reports and checks that they make sense.</summary>
    internal sealed class Watch : IScanProgress
    {
        private readonly Stopwatch clock = Stopwatch.StartNew();
        private readonly List<string> phases = new List<string>();
        private readonly List<long> starts = new List<long>();
        internal long LimitMs = long.MaxValue;
        /// <summary>The scan is cancelled at this question about it.</summary>
        internal long QuestionsLeft = long.MaxValue;
        /// <summary>The place for the result.</summary>
        internal long Room = long.MaxValue;
        internal long Promised = -1;
        /// <summary>By phase: the last report of it that had a total.</summary>
        private readonly Dictionary<string, long[]> last = new Dictionary<string, long[]>();
        private readonly List<string> wrong = new List<string>();
        private long saidAt;
        private long silentMs;

        public void Writing(long bytes)
        {
            Promised = bytes;
            if (bytes > Room) throw new IOException("Brakuje miejsca na wynik: " + bytes);
        }

        public void Report(string phase, long done, long total)
        {
            if (done < 0 || done > total) throw new InvalidOperationException("Postęp poza zakresem: " + phase + " " + done + "/" + total);
            Heard();
            if (total > 0)
            {
                long[] before;
                if (last.TryGetValue(phase, out before) && done < before[0]) wrong.Add(phase + " wraca z " + before[0] + " do " + done);
                last[phase] = new long[] { done, total };
            }
            if (phases.Count > 0 && phases[phases.Count - 1] == phase) return;
            phases.Add(phase);
            starts.Add(clock.ElapsedMilliseconds);
        }

        private void Heard()
        {
            silentMs = Math.Max(silentMs, clock.ElapsedMilliseconds - saidAt);
            saidAt = clock.ElapsedMilliseconds;
        }

        public bool Cancelled
        {
            get { return --QuestionsLeft < 0 || clock.ElapsedMilliseconds > LimitMs; }
        }

        internal long ElapsedMs
        {
            get { return clock.ElapsedMilliseconds; }
        }

        internal void Finish()
        {
            starts.Add(clock.ElapsedMilliseconds);
            Heard();
            foreach (KeyValuePair<string, long[]> phase in last) if (phase.Value[0] < phase.Value[1]) wrong.Add(phase.Key + " kończy się na " + phase.Value[0] + " z " + phase.Value[1]);
        }

        /// <summary>What the bar of the window would do wrong, and the longest time without a word.</summary>
        internal string Bar()
        {
            return "fazy " + string.Join(" ", phases) + "; cisza " + silentMs + " ms; pasek: " + (wrong.Count == 0 ? "dobrze" : string.Join(", ", wrong));
        }

        internal string Summary()
        {
            string text = "";
            for (int i = 0; i < phases.Count; i++) text += phases[i] + " " + (starts[i + 1] - starts[i]) + " ms, ";
            using (Process me = Process.GetCurrentProcess()) return text + "razem " + starts[phases.Count] + " ms, pamięć " + (me.PeakWorkingSet64 >> 20) + " MB";
        }
    }
}
