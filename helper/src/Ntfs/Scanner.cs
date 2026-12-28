using System;
using System.Collections.Generic;
using System.Globalization;
using System.IO;

namespace RegulatedSpace.Ntfs
{
    /// <summary>One scan, step by step: the file table, the allocation map, the tree, the result.</summary>
    internal sealed class Scanner
    {
        private const int BlockBytes = 4 << 20;
        private const int RetryRecords = 64;
        private const int MaxFailedReads = 10000;
        private const int MaxRounds = 3;
        private const int MaxSkipped = 5000;
        private const int MaxSkippedPath = 4096;

        private struct Trouble
        {
            internal int Record;
            internal Problem Problem;
            /// <summary>The last record of a gap.</summary>
            internal int Last;
            /// <summary>A name read from the damaged record itself, + 1.</summary>
            internal int Name;
        }

        private readonly VolumeReader volume;
        private readonly ScanFacts facts;
        private readonly Func<WindowsAfter> readAfter;
        private readonly Stream output;
        private readonly IScanProgress progress;
        private readonly BootSector boot;
        private readonly MasterFileTable table;
        private readonly RecordStore store;
        private readonly byte[] buffer = new byte[BlockBytes];
        private List<Trouble> troubles = new List<Trouble>();
        private readonly List<Trouble> gaps = new List<Trouble>();
        private int failedReads;
        private long bitmapUsed = -1;

        internal Scanner(IVolumeSource source, ScanFacts facts, Func<WindowsAfter> readAfter, Stream output, IScanProgress progress)
        {
            this.facts = facts;
            this.readAfter = readAfter;
            this.output = output;
            this.progress = progress;
            volume = new VolumeReader(source);
            boot = new BootSector(volume);
            table = new MasterFileTable(volume, boot);
            store = new RecordStore(boot);
        }

        internal void Run()
        {
            ReadTable();
            Reread();
            CountBitmap();
            WindowsAfter after = readAfter();
            ReadFarMarks();
            Tree tree = new Tree(store, delegate (long done, long total) { Step("names", done, total); });
            tree.Build();

            ScanSummary summary = new ScanSummary();
            summary.Facts = facts;
            summary.Serial = string.IsNullOrEmpty(facts.Serial) ? boot.Serial : facts.Serial;
            summary.ClusterBytes = boot.ClusterBytes;
            summary.TotalBytes = boot.Clusters * boot.ClusterBytes;
            summary.BitmapUsed = bitmapUsed;
            long bitmapFree = summary.TotalBytes - Math.Max(bitmapUsed, 0);
            summary.UsedAfter = after != null ? after.UsedAfter : summary.TotalBytes - bitmapFree;
            summary.FreeAfter = after != null ? after.FreeAfter : bitmapFree;
            summary.UsedBefore = facts.UsedBefore >= 0 ? facts.UsedBefore : summary.UsedAfter;
            // Said by Windows, not worked out from the two readings: what changed between them has to stay unexplained.
            if (after != null && after.Reserved >= 0) tree.AccountBytes[(int)Account.Reserved] = after.Reserved;
            // Less free space in the map than Windows reports is a change between the two readings, not a reservation.
            else if (bitmapUsed >= 0) tree.AccountBytes[(int)Account.Reserved] = Math.Max(0, bitmapFree - summary.FreeAfter);
            summary.Skipped = Describe(tree);
            summary.FinishedAtMs = (DateTime.UtcNow.Ticks - 621355968000000000) / 10000;
            new ScanWriter(output, store, tree, delegate (long done, long total) { Step("write", done, total); }).Write(summary);
        }

        private void Step(string phase, long done, long total)
        {
            Check();
            progress.Report(phase, done, total);
        }

        private void Check()
        {
            if (progress.Cancelled) throw new OperationCanceledException();
        }

        private void CountFailure()
        {
            if (++failedReads > MaxFailedReads) throw new NtfsException("Dysk nie oddaje danych: za dużo błędów odczytu tablicy plików.");
        }

        // ---- the table

        private void ReadTable()
        {
            long done = 0;
            // A running Windows adds records at the end; what appeared during the reading is read too.
            for (int round = 0; round < MaxRounds && done < table.Records; round++)
            {
                long records = table.Records;
                store.Reach(records);
                ReadRange(done, records);
                done = records;
                table.Load();
            }
            if (table.MissingAtEnd > 0) AddGap(table.Records, table.Records + table.MissingAtEnd - 1);
        }

        private void ReadRange(long from, long to)
        {
            int perBlock = BlockBytes / boot.RecordBytes;
            long record = from;
            while (record < to)
            {
                Step("mft", record, to);
                int count = (int)Math.Min(perBlock, to - record);
                long mapped = table.Map.MappedFrom(record * boot.RecordBytes, (long)count * boot.RecordBytes) / boot.RecordBytes;
                if (mapped == 0)
                {
                    long next = table.Map.NextMapped(record * boot.RecordBytes);
                    // A record cut by the end of a gap is lost with it.
                    long first = next < 0 ? to : Math.Min(to, Math.Max(record + 1, (next + boot.RecordBytes - 1) / boot.RecordBytes));
                    AddGap(record, first - 1);
                    record = first;
                    continue;
                }
                count = (int)mapped;
                if (table.Read(record, count, buffer)) TakeAll((int)record, count, troubles);
                else ReadPieces((int)record, count, troubles);
                record += count;
            }
            Step("mft", to, to);
        }

        private void AddGap(long first, long last)
        {
            Trouble gap = new Trouble();
            gap.Record = (int)Math.Min(first, int.MaxValue);
            gap.Last = (int)Math.Min(last, int.MaxValue);
            gap.Problem = Problem.NotMapped;
            gaps.Add(gap);
        }

        private void TakeAll(int first, int count, List<Trouble> found)
        {
            for (int i = 0; i < count; i++)
            {
                Problem problem = store.Take(first + i, buffer, i * boot.RecordBytes, table);
                if (problem != Problem.None) found.Add(Troubled(first + i, problem));
            }
        }

        private static Trouble Troubled(int record, Problem problem)
        {
            Trouble trouble = new Trouble();
            trouble.Record = record;
            trouble.Last = record;
            trouble.Problem = problem;
            return trouble;
        }

        /// <summary>One bad sector fails a whole block, so the block is read again in small pieces, down to single records.</summary>
        private void ReadPieces(int first, int count, List<Trouble> found)
        {
            int piece = count > RetryRecords ? RetryRecords : 1;
            for (int at = 0; at < count; at += piece)
            {
                Check();
                int take = Math.Min(piece, count - at);
                if (table.Read(first + at, take, buffer))
                {
                    TakeAll(first + at, take, found);
                    continue;
                }
                CountFailure();
                if (take > 1)
                {
                    ReadPieces(first + at, take, found);
                    continue;
                }
                store.MarkUnreadable(first + at);
                found.Add(Troubled(first + at, Problem.NotRead));
            }
        }

        /// <summary>Reads again what did not fit together. On a running system a file and its folder are read at different moments,
        /// so one of them can be out of date; on a damaged disk the second reading changes nothing and the loop ends.</summary>
        private void Reread()
        {
            int[] before = new int[0];
            for (int round = 0; round < MaxRounds; round++)
            {
                int[] records = Suspects();
                if (records.Length == 0 || Same(records, before)) return;
                before = records;
                table.ForgetBitmap();
                store.FarMarks.RemoveAll(delegate (FarMark mark) { return Array.BinarySearch(records, (int)mark.Record) >= 0; });
                foreach (int record in records) store.Reset(record);
                List<Trouble> found = new List<Trouble>();
                int i = 0;
                while (i < records.Length)
                {
                    Check();
                    int first = records[i];
                    int end = i + 1;
                    while (end < records.Length && records[end] - first < RetryRecords) end++;
                    TakeAgain(records, i, end, found);
                    i = end;
                }
                troubles = found;
            }
        }

        private void TakeAgain(int[] records, int from, int to, List<Trouble> found)
        {
            int first = records[from];
            int count = records[to - 1] - first + 1;
            bool whole = table.Read(first, count, buffer);
            for (int i = from; i < to; i++)
            {
                int at = whole ? (records[i] - first) * boot.RecordBytes : 0;
                if (!whole && !table.Read(records[i], 1, buffer))
                {
                    CountFailure();
                    store.MarkUnreadable(records[i]);
                    found.Add(Troubled(records[i], Problem.NotRead));
                    continue;
                }
                Problem problem = store.Take(records[i], buffer, at, table);
                if (problem == Problem.None) continue;
                Trouble trouble = Troubled(records[i], problem);
                if (problem == Problem.Torn) trouble.Name = store.SalvageName(buffer, at);
                found.Add(trouble);
            }
        }

        private static bool Same(int[] a, int[] b)
        {
            if (a.Length != b.Length) return false;
            for (int i = 0; i < a.Length; i++)
            {
                if (a[i] != b[i]) return false;
            }
            return true;
        }

        /// <summary>Damaged records, names whose folder is not there with that folder's record, parts of a file that is not there.</summary>
        private int[] Suspects()
        {
            List<int> found = new List<int>();
            foreach (Trouble trouble in troubles) found.Add(trouble.Record);
            for (int name = 0; name < store.Names; name++)
            {
                if ((name & 0xFFFF) == 0) Check();
                uint owner = store.NameOwner[name];
                if (owner >= store.Records) continue;
                uint parent = store.NameParent[name];
                if (Tree.IsFolder(store, parent, store.NameParentSequence[name])) continue;
                found.Add((int)owner);
                if (parent < store.Records) found.Add((int)parent);
            }
            for (int i = 0; i < store.ExtensionCount; i++)
            {
                ExtensionPart part = store.Extensions[i];
                if (part.Dead || Tree.IsBase(store, part.Base, part.BaseSequence)) continue;
                found.Add((int)part.Record);
                if (part.Base < store.Records) found.Add((int)part.Base);
            }
            found.Sort();
            int count = 0;
            for (int i = 0; i < found.Count; i++)
            {
                if (count == 0 || found[count - 1] != found[i]) found[count++] = found[i];
            }
            found.RemoveRange(count, found.Count - count);
            return found.ToArray();
        }

        // ---- the allocation map

        private void CountBitmap()
        {
            MetadataStream map = table.OpenVolumeBitmap();
            long bytes = (boot.Clusters + 7) / 8;
            if (map == null || !map.Found) return;
            if (map.Resident != null)
            {
                if (map.Resident.Length >= bytes) bitmapUsed = Ones(map.Resident, (int)bytes, boot.Clusters) * boot.ClusterBytes;
                return;
            }
            if (map.DataSize < bytes || map.InitializedSize < bytes || map.Map.MappedFrom(0, bytes) < bytes) return;
            long used = 0;
            for (long at = 0; at < bytes; at += BlockBytes)
            {
                Check();
                int take = (int)Math.Min(BlockBytes, bytes - at);
                try { map.Map.Read(volume, at, buffer, 0, take); }
                catch (IOException) { return; }
                used += Ones(buffer, take, boot.Clusters - at * 8);
            }
            bitmapUsed = used * boot.ClusterBytes;
        }

        /// <summary>Counts the bits that are set, up to the last cluster: the map is longer than the volume and full past its end.</summary>
        private static long Ones(byte[] b, int bytes, long bits)
        {
            long count = 0;
            int whole = (int)Math.Min(bytes, bits / 8);
            int i = 0;
            for (; i + 8 <= whole; i += 8)
            {
                ulong x = Bytes.U64(b, i);
                x -= (x >> 1) & 0x5555555555555555UL;
                x = (x & 0x3333333333333333UL) + ((x >> 2) & 0x3333333333333333UL);
                x = (x + (x >> 4)) & 0x0F0F0F0F0F0F0F0FUL;
                count += (long)(unchecked(x * 0x0101010101010101UL) >> 56);
            }
            for (; i < whole; i++)
            {
                for (int x = b[i]; x != 0; x &= x - 1) count++;
            }
            if (whole < bytes)
            {
                for (int x = b[whole] & ((1 << (int)(bits - whole * 8L)) - 1); x != 0; x &= x - 1) count++;
            }
            return count;
        }

        // ---- marks outside the records

        private void ReadFarMarks()
        {
            List<FarMark> marks = store.FarMarks;
            marks.Sort(delegate (FarMark x, FarMark y) { return x.Cluster.CompareTo(y.Cluster); });
            byte[] start = new byte[boot.SectorBytes];
            foreach (FarMark mark in marks)
            {
                Check();
                try
                {
                    volume.Read(mark.Cluster * boot.ClusterBytes, start, 0, start.Length);
                    store.AddFlags((int)mark.Record, RecordStore.FromTag(Bytes.U32(start, 0)));
                }
                catch (IOException)
                {
                    CountFailure();
                    troubles.Add(Troubled((int)mark.Record, Problem.Mark));
                }
            }
        }

        // ---- what was left out

        private List<SkippedPlace> Describe(Tree tree)
        {
            List<SkippedPlace> list = new List<SkippedPlace>();
            string root = facts.Path ?? "";
            if (bitmapUsed < 0) list.Add(Damaged(root + "$Bitmap", "Mapa zajętości dysku jest nieczytelna."));
            // One list and one limit, so that whatever does not fit is counted.
            List<Trouble> all = new List<Trouble>(gaps);
            all.AddRange(troubles);
            int left = 0;
            foreach (Trouble trouble in all)
            {
                if (list.Count >= MaxSkipped) { left++; continue; }
                string path = trouble.Problem == Problem.NotMapped ? null
                    : trouble.Name != 0 ? tree.PathOfLooseName(trouble.Name - 1, MaxSkippedPath)
                    : tree.PathOfRecord((uint)trouble.Record, MaxSkippedPath);
                list.Add(Damaged(root + (path ?? "$MFT"), Explain(trouble)));
            }
            if (left > 0)
            {
                SkippedPlace more;
                more.Path = root;
                more.Reason = "too-many";
                more.Detail = Number(left);
                list.Add(more);
            }
            return list;
        }

        private static SkippedPlace Damaged(string path, string detail)
        {
            SkippedPlace place;
            place.Path = path;
            place.Reason = "damaged";
            place.Detail = detail;
            return place;
        }

        private static string Number(int value)
        {
            return value.ToString(CultureInfo.InvariantCulture);
        }

        private static string Explain(Trouble trouble)
        {
            string entry = "Wpis nr " + Number(trouble.Record) + " w tablicy plików";
            switch (trouble.Problem)
            {
                case Problem.NotMapped: return "Brakuje części tablicy plików: wpisy od " + Number(trouble.Record) + " do " + Number(trouble.Last) + ".";
                case Problem.NotRead: return entry + ": dysk zwraca błąd odczytu.";
                case Problem.Signature: return entry + " jest uszkodzony: brakuje znacznika FILE.";
                case Problem.Torn: return entry + " jest uszkodzony: zapis nie został dokończony.";
                case Problem.Header: return entry + " jest uszkodzony: błędny nagłówek.";
                case Problem.Attribute: return entry + " jest częściowo nieczytelny, rozmiar może być zaniżony.";
                case Problem.Runs: return entry + " ma uszkodzoną listę fragmentów, rozmiar może być zaniżony.";
                default: return entry + ": nie udało się odczytać znacznika dowiązania albo pliku z chmury.";
            }
        }
    }
}
