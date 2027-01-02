using System;
using System.Collections.Generic;
using System.Globalization;
using System.IO;
using System.Threading;

namespace RegulatedSpace.Ntfs
{
    /// <summary>One scan, step by step: the file table, the allocation map, the tree, the result.</summary>
    internal sealed class Scanner
    {
        private const int BlockBytes = 4 << 20;
        private const int RetryRecords = 64;
        private const int MaxFailedReads = 10000;
        private const int MaxRounds = 3;
        private const int MaxWaits = 6;
        /// <summary>How far back a change may still be missing on the disk; a busy one was seen to be over 30 s behind.</summary>
        private const int BehindMs = 5 * 60 * 1000;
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
        private MasterFileTable table;
        private RecordStore store;
        private readonly byte[] buffer = new byte[BlockBytes];
        private List<Trouble> troubles = new List<Trouble>();
        private readonly List<Trouble> gaps = new List<Trouble>();
        private int failedReads;
        private long bitmapUsed = -1;
        /// <summary>Unreadable records and the files they are parts of.</summary>
        private readonly Dictionary<int, uint> owners = new Dictionary<int, uint>();
        private long listBytes;
        private readonly ILiveVolume windows;
        /// <summary>Set while Windows is asked for records; null: they are read from the disk.</summary>
        private ILiveVolume live;
        private byte[] answer;
        /// <summary>Set while it is looked up what changed during the reading. How long that takes is not known until the whole table
        /// is read again, so it has no total before that.</summary>
        private bool checking;
        private bool again;
        private long againDone;
        private long againTotal;

        internal Scanner(IVolumeSource source, ScanFacts facts, Func<WindowsAfter> readAfter, Stream output, IScanProgress progress)
        {
            this.facts = facts;
            this.readAfter = readAfter;
            this.output = output;
            this.progress = progress;
            windows = source as ILiveVolume;
            volume = new VolumeReader(source);
            boot = new BootSector(volume);
            table = new MasterFileTable(volume, boot);
            store = new RecordStore(boot);
        }

        internal void Run()
        {
            WindowsAfter after;
            Tree tree = ReadAll(out after, null);
            if (Apart(tree, after))
            {
                // A file deleted after its record was read is in the sum and not in the number of Windows. The second reading is
                // the last one: what does not agree after it is shown as it is.
                checking = again = true;
                Pulse();
                tree = windows != null && !Damaged() ? ReadWithWindows(out after) : null;
                if (tree == null)
                {
                    Forget();
                    AwaitWindows();
                    tree = ReadAll(out after, null);
                }
            }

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
            bool reservedKnown = after == null || after.Reserved >= 0;
            if (after != null && reservedKnown) tree.AccountBytes[(int)Account.Reserved] = after.Reserved;
            summary.Skipped = Describe(tree, reservedKnown);
            summary.FinishedAtMs = NowMs();
            new ScanWriter(output, store, tree, delegate (long done, long total) { Step("write", done, total); }, progress.Writing).Write(summary);
        }

        /// <param name="asked">Corrects what the disk says, because the disk is behind it; null: only the disk is read.</param>
        private Tree ReadAll(out WindowsAfter after, ILiveVolume asked)
        {
            long changedSince = NowMs() - BehindMs;
            if (table == null)
            {
                table = new MasterFileTable(volume, boot);
                store = new RecordStore(boot);
            }
            ReadTable();
            ReadLists(troubles);
            if (asked != null)
            {
                // Damage that shows only now, unless a record was caught in the middle of a write.
                if (Damaged()) RereadSuspects();
                if (Damaged()) throw new IOException("Dysk ma uszkodzone wpisy, więc Windows nie jest o nie pytany.");
                live = asked;
                AskChanged(changedSince);
            }
            Reread(changedSince);
            if (table.MissingAtEnd > 0) AddGap(table.Records, table.Records + table.MissingAtEnd - 1);
            CountBitmap();
            after = readAfter();
            int marks = store.FarMarks.Count;
            // One mark is one sector somewhere on the disk, so many of them take as long as the names.
            ReadFarMarks(delegate (long done) { Names(done, marks + Tree.Steps * store.Records); });
            Tree tree = new Tree(store, delegate (long done, long total) { Names(marks + done, marks + total); });
            tree.Build();
            return tree;
        }

        /// <summary>Whether a second reading can help: the disk is in use, all of it could be read, and the sum is further from
        /// Windows than half of what a full scan may leave unexplained.</summary>
        private bool Apart(Tree tree, WindowsAfter after)
        {
            if (facts.SettleMs == 0 || after == null || after.Reserved < 0 || failedReads > 0 || gaps.Count > 0) return false;
            return Far(after, tree.Total());
        }

        private static bool Far(WindowsAfter now, long counted)
        {
            return Math.Abs(now.UsedAfter - now.Reserved - counted) > now.UsedAfter / 2000;
        }

        /// <summary>NTFS that is asked for a damaged record marks the disk for repair, and a scan changes nothing: a damaged disk is
        /// only read. Parts that do not agree are no damage of a record: a healthy disk that is behind has them too.</summary>
        private bool Damaged()
        {
            return troubles.Exists(delegate (Trouble trouble) { return trouble.Problem < Problem.Mark; });
        }

        /// <summary>The second reading, corrected with what Windows has in memory. Null: Windows refused; whatever it had said before
        /// that is not used.</summary>
        private Tree ReadWithWindows(out WindowsAfter after)
        {
            Forget();
            try
            {
                // Refused here, before the whole table is read in vain.
                windows.Changed(NowMs() - BehindMs, Pulse);
                return ReadAll(out after, windows);
            }
            catch (IOException)
            {
                after = null;
                return null;
            }
            finally
            {
                live = null;
            }
        }

        /// <summary>For a disk that can only be read. Windows tells its own number at once and writes the change down later, on a busy
        /// disk after more than one pause. The map of the disk is small and says when that has happened; the table may come a moment
        /// after it, so a map that was late is followed by one more pause.</summary>
        private void AwaitWindows()
        {
            Settle();
            for (int round = 1; round < MaxWaits; round++)
            {
                WindowsAfter now = readAfter();
                table = new MasterFileTable(volume, boot);
                bitmapUsed = -1;
                CountBitmap();
                bool there = bitmapUsed < 0 || now.Reserved < 0 || !Far(now, bitmapUsed);
                if (there && round == 1) break;
                Settle();
                if (there) break;
            }
            table = null;
            bitmapUsed = -1;
        }

        private static long NowMs()
        {
            return (DateTime.UtcNow.Ticks - 621355968000000000) / 10000;
        }

        private void Forget()
        {
            table = null;
            store = null;
            troubles.Clear();
            gaps.Clear();
            owners.Clear();
            tableDone = 0;
            listBytes = 0;
            bitmapUsed = -1;
        }

        private void Settle()
        {
            for (int waited = 0; waited < facts.SettleMs; waited += 50)
            {
                Pulse();
                Thread.Sleep(50);
            }
        }

        private void Step(string phase, long done, long total)
        {
            Check();
            progress.Report(phase, done, total);
        }

        /// <summary>The table and the names of a second reading are the two halves of one number, which never goes back, also when the
        /// table has grown or is read once more.</summary>
        private void Again(int half, long done, long total)
        {
            if (againTotal == 0) againTotal = Math.Max(1, 2 * table.Records);
            if (total > 0) againDone = Math.Max(againDone, (long)((half + (double)done / total) * (againTotal / 2)));
            Pulse();
        }

        /// <summary>The work goes on, with nothing new to count.</summary>
        private void Pulse()
        {
            Step("changes", againDone, againTotal);
        }

        private void Table(long done, long total)
        {
            if (again) Again(0, done, total);
            else if (checking) Pulse();
            else Step("mft", done, total);
        }

        private void Names(long done, long total)
        {
            if (again) Again(1, done, total);
            else Step("names", done, total);
        }

        private void Check()
        {
            if (progress.Cancelled) throw new OperationCanceledException();
        }

        private void CountFailure()
        {
            if (++failedReads > MaxFailedReads) throw new NtfsException("Dysk nie oddaje danych: za dużo błędów odczytu spisu plików.");
        }

        // ---- the table

        private long tableDone;

        private void ReadTable()
        {
            // A running Windows adds records at the end; what appeared during the reading is read too.
            for (int round = 0; round < MaxRounds && tableDone < table.Records; round++)
            {
                long records = table.Records;
                store.Reach(records);
                ReadRange(tableDone, records);
                tableDone = records;
                if (!table.Load()) table.Load();
            }
        }

        private void ReadRange(long from, long to)
        {
            long record = from;
            while (record < to)
            {
                Table(record, to);
                int count = Block(record, to);
                if (count == 0)
                {
                    long next = table.Map.NextMapped(record * boot.RecordBytes);
                    // A record cut by the end of a gap is lost with it.
                    long first = next < 0 ? to : Math.Min(to, Math.Max(record + 1, (next + boot.RecordBytes - 1) / boot.RecordBytes));
                    AddGap(record, first - 1);
                    record = first;
                    continue;
                }
                if (table.Read(record, count, buffer))
                {
                    // The disk brings the next ones while these are looked at.
                    int next = Block(record + count, to);
                    if (next > 0) table.Ahead(record + count, next);
                    TakeAll((int)record, count, troubles);
                }
                else ReadPieces((int)record, count, troubles);
                record += count;
            }
            Table(to, to);
        }

        /// <summary>How many records from this one are read at once; 0: no fragment of the table holds it.</summary>
        private int Block(long record, long to)
        {
            long count = Math.Min(BlockBytes / boot.RecordBytes, to - record);
            return count <= 0 ? 0 : (int)(table.Map.MappedFrom(record * boot.RecordBytes, count * boot.RecordBytes) / boot.RecordBytes);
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
        private void Reread(long changedSince)
        {
            RereadSuspects();
            bool broken = troubles.Count > 0;
            FindBrokenFiles(delegate { broken = true; });
            if (!broken) return;
            // Windows writes its changes of the table with a delay and not all at once: for a few seconds the records on a healthy disk
            // can disagree, or a new one is not there yet.
            checking = true;
            Settle();
            if (facts.SettleMs > 0)
            {
                // A file may have got a part in a record added meanwhile.
                if (live != null) AskChanged(changedSince);
                else
                {
                    if (!table.Load()) table.Load();
                    ReadTable();
                    ReadLists(troubles);
                }
                RereadSuspects();
            }
            NameBrokenFiles();
            checking = again;
        }

        private void RereadSuspects()
        {
            int[] before = new int[0];
            for (int round = 0; round < MaxRounds; round++)
            {
                int[] records = Suspects();
                if (records.Length == 0 || Same(records, before)) return;
                before = records;
                Renew(records);
            }
        }

        /// <summary>Takes these records once more and forgets what they said before.</summary>
        private void Renew(int[] records)
        {
            table.ForgetBitmap();
            store.FarMarks.RemoveAll(delegate (FarMark mark) { return Array.BinarySearch(records, (int)mark.Record) >= 0; });
            store.ListedParts.RemoveAll(delegate (ListedPart part) { return Array.BinarySearch(records, (int)part.Base) >= 0; });
            foreach (int record in records) store.Reset(record);
            List<Trouble> found = new List<Trouble>();
            if (live != null) AskAgain(records);
            else ReadAgain(records, found);
            ReadLists(found);
            troubles = found;
        }

        private void ReadAgain(int[] records, List<Trouble> found)
        {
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
        }

        /// <summary>From the last one down: the answer about a record that is not in use names the nearest lower one that is, so nothing in
        /// between has to be asked about, and a deleted folder with a hundred thousand files takes a few questions.</summary>
        private void AskAgain(int[] records)
        {
            long given = long.MaxValue;
            for (int i = records.Length - 1; i >= 0; i--)
            {
                if ((i & 0xFF) == 0) Pulse();
                if (records[i] > given) continue;
                given = live.ReadRecord(records[i], answer);
                if (given > records[i]) throw new IOException("Windows podał wpis nr " + given.ToString(CultureInfo.InvariantCulture) + " na pytanie o " + Number(records[i]) + ".");
                if (given == records[i] && !store.TakeLive(records[i], answer)) throw new IOException("Wpis nr " + Number(records[i]) + " od Windowsa jest uszkodzony.");
            }
        }

        /// <summary>Takes from Windows every file it has changed lately, with all its parts. The parts have no entry of their own in
        /// the journal: the old ones are known from the disk, the new ones from the file's list, as in every other reading.</summary>
        private void AskChanged(long since)
        {
            answer = new byte[boot.RecordBytes];
            // The table is measured after that, or a file made in between would lie past its end.
            ICollection<long> changed = live.Changed(since, Pulse);
            long count = live.CountRecords();
            if (count > int.MaxValue - Column<int>.Size) throw new NtfsException("Spis plików jest większy, niż program potrafi odczytać.");
            if (count > store.Records) store.Reach(count);
            List<int> found = new List<int>();
            foreach (long record in changed) if (record < store.Records) found.Add((int)record);
            foreach (Trouble trouble in troubles) found.Add(trouble.Record);
            // NTFS does not put its own files in the journal, and the journal itself is one of them.
            for (int record = 0; record < Math.Min(Tree.FirstUser, store.Records); record++) found.Add(record);
            for (int name = 0; name < store.Names; name++)
            {
                if (store.NameParent[name] == Tree.Extend && store.NameOwner[name] < store.Records) found.Add((int)store.NameOwner[name]);
            }
            Renew(Together(found));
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

        /// <summary>The lists of attributes that do not fit in their records.</summary>
        private void ReadLists(List<Trouble> found)
        {
            List<FarList> lists = store.FarLists;
            lists.Sort(delegate (FarList x, FarList y) { return x.Cluster.CompareTo(y.Cluster); });
            foreach (FarList list in lists)
            {
                Check();
                RunMap map = new RunMap(boot.ClusterBytes, boot.Clusters);
                // An entry of a list is about as long as the shortest attribute, so all the lists together are not longer than the
                // table; a crafted disk must not make the scan read for hours.
                bool good = list.Length > 0 && list.Length <= MasterFileTable.MaxListBytes && listBytes + list.Length <= 4 * table.Records * boot.RecordBytes
                    && map.Add(0, list.Runs, 0, list.Runs.Length) && map.MappedFrom(0, list.Length) >= list.Length;
                if (good)
                {
                    listBytes += list.Length;
                    try
                    {
                        map.Read(volume, 0, buffer, 0, (int)list.Length);
                        // The list is read from the disk also when the record comes from Windows, and an older one is shorter.
                        good = store.AddListed(list.Record, buffer, 0, (int)list.Length) || live == null;
                    }
                    catch (IOException)
                    {
                        CountFailure();
                        good = false;
                    }
                }
                if (!good) found.Add(Troubled((int)list.Record, Problem.List));
            }
            lists.Clear();
        }

        /// <summary>Compares what the lists of attributes name with the records that say whose parts they are: a part that is not there
        /// and a part its file does not know about. Both on a disk that changes and on a damaged one, and both make the size wrong.</summary>
        /// <param name="found">Gets the file and the part; the file twice when nobody knows which part is missing.</param>
        private void FindBrokenFiles(Action<uint, uint> found)
        {
            for (int i = 0; i < store.ExtensionCount; i++)
            {
                ExtensionPart part = store.Extensions[i];
                if (!part.Listed) continue;
                part.Listed = false;
                store.Extensions[i] = part;
            }
            // A list read from the disk can be older than its record from Windows and still name only parts that are there.
            Dictionary<uint, long> missing = live != null ? new Dictionary<uint, long>(store.Missing) : new Dictionary<uint, long>();
            foreach (ListedPart listed in store.ListedParts)
            {
                if (store.Claim(listed)) continue;
                missing.Remove(listed.Base);
                found(listed.Base, listed.Record);
            }
            for (int i = 0; i < store.ExtensionCount; i++)
            {
                ExtensionPart part = store.Extensions[i];
                if (part.Dead || !Tree.IsBase(store, part.Base, part.BaseSequence)) continue;
                if (!part.Listed) found(part.Base, part.Record);
                long clusters;
                if (missing.TryGetValue(part.Base, out clusters)) missing[part.Base] = unchecked(clusters + part.Missing);
            }
            foreach (KeyValuePair<uint, long> file in missing) if (file.Value != 0) found(file.Key, file.Key);
        }

        private void NameBrokenFiles()
        {
            Dictionary<int, bool> named = new Dictionary<int, bool>();
            foreach (Trouble trouble in troubles) named[trouble.Record] = true;
            FindBrokenFiles(delegate (uint file, uint part)
            {
                if (part < store.Records && store.StateOf((int)part) == RecordState.Unreadable)
                {
                    // Already on the list, but without a path: the record itself no longer says whose it is.
                    owners[(int)part] = file;
                    return;
                }
                if (named.ContainsKey((int)file)) return;
                named[(int)file] = true;
                troubles.Add(Troubled((int)file, Problem.Parts));
            });
        }

        /// <summary>Damaged records, names whose folder is not there with that folder's record, parts of a file that is not there, files
        /// whose parts do not agree with their list.</summary>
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
            FindBrokenFiles(delegate (uint file, uint part)
            {
                found.Add((int)file);
                if (part < store.Records) found.Add((int)part);
            });
            return Together(found);
        }

        /// <summary>A file is read again with all its parts, or an old part would stay beside a new one.</summary>
        private int[] Together(List<int> found)
        {
            found.Sort();
            int files = found.Count;
            for (int i = 0; i < store.ExtensionCount && files > 0; i++)
            {
                ExtensionPart part = store.Extensions[i];
                if (!part.Dead && part.Base < store.Records && found.BinarySearch(0, files, (int)part.Base, null) >= 0) found.Add((int)part.Record);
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
            if (live != null)
            {
                AskBitmap();
                return;
            }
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

        private void AskBitmap()
        {
            long bytes = (boot.Clusters + 7) / 8;
            long used = 0;
            for (long at = 0; at < bytes; at += BlockBytes)
            {
                Check();
                int take = (int)Math.Min(BlockBytes, bytes - at);
                live.ReadBitmap(at, buffer, take);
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

        private void ReadFarMarks(Action<long> step)
        {
            List<FarMark> marks = store.FarMarks;
            marks.Sort(delegate (FarMark x, FarMark y) { return x.Cluster.CompareTo(y.Cluster); });
            byte[] start = new byte[boot.SectorBytes];
            for (int i = 0; i < marks.Count; i++)
            {
                step(i);
                FarMark mark = marks[i];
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

        private List<SkippedPlace> Describe(Tree tree, bool reservedKnown)
        {
            List<SkippedPlace> list = new List<SkippedPlace>();
            string root = facts.Path ?? "";
            if (bitmapUsed < 0) list.Add(Damaged(root + "$Bitmap", "Mapa zajętości dysku jest nieczytelna."));
            if (!reservedKnown) list.Add(Damaged(root, "Windows nie podał, ile miejsca trzyma w rezerwie na tym dysku."));
            // One list and one limit, so that whatever does not fit is counted.
            List<Trouble> all = new List<Trouble>(gaps);
            all.AddRange(troubles);
            int left = 0;
            foreach (Trouble trouble in all)
            {
                if (list.Count >= MaxSkipped) { left++; continue; }
                uint file;
                if (!owners.TryGetValue(trouble.Record, out file)) file = (uint)trouble.Record;
                string path = trouble.Problem == Problem.NotMapped ? null
                    : trouble.Name != 0 ? tree.PathOfLooseName(trouble.Name - 1, MaxSkippedPath)
                    : tree.PathOfRecord(file, MaxSkippedPath);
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
            string entry = "Wpis nr " + Number(trouble.Record) + " w spisie plików";
            switch (trouble.Problem)
            {
                case Problem.NotMapped: return "Brakuje części spisu plików: wpisy od " + Number(trouble.Record) + " do " + Number(trouble.Last) + ".";
                case Problem.NotRead: return entry + ": dysk zwraca błąd odczytu.";
                case Problem.Signature: return entry + " jest uszkodzony: brakuje znacznika FILE.";
                case Problem.Torn: return entry + " jest uszkodzony: zapis nie został dokończony.";
                case Problem.Header: return entry + " jest uszkodzony: błędny nagłówek.";
                case Problem.Attribute: return entry + " jest częściowo nieczytelny, rozmiar może być zaniżony.";
                case Problem.Runs: return entry + " ma uszkodzoną listę fragmentów, rozmiar może być zaniżony.";
                case Problem.List: return entry + ": nie udało się odczytać spisu części tego pliku, rozmiar może być błędny.";
                case Problem.Parts: return entry + ": części tego pliku nie zgadzają się z ich spisem, rozmiar może być błędny.";
                default: return entry + ": nie udało się odczytać znacznika dowiązania albo pliku z chmury.";
            }
        }
    }
}
