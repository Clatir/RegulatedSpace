using System;
using System.Collections.Generic;
using System.Text;

namespace RegulatedSpace.Ntfs
{
    internal enum Account
    {
        Mft,
        LogFile,
        Bitmap,
        BadClusters,
        Indexes,
        Usn,
        Txf,
        Deleted,
        Metadata,
        Reserved,
        Count
    }

    /// <summary>Turns records and names into the tree and the accounts of the balance (docs/kontrakty.md 1).</summary>
    internal sealed class Tree
    {
        internal const string OrphanFolder = "(bez folderu)";
        internal const int Root = 5;

        internal const int Extend = 11;
        /// <summary>The first record a user's file can have; the ones below belong to NTFS.</summary>
        internal const int FirstUser = 24;
        private const uint Nobody = RecordStore.Nobody;
        // Windows allows 32767 units; longer ones exist only on a damaged disk and are not worth comparing.
        private const int LongestCompared = 1 << 16;
        private const long CompareBudget = 1L << 31;
        /// <summary>How many times the records are gone through.</summary>
        internal const long Steps = 3;

        /// <summary>Which part of the disk a folder belongs to.</summary>
        private enum Zone : byte
        {
            Unknown = 0,
            Visiting,
            Root,
            Files,
            Windows,
            WinSxS,
            Extend,
            Usn,
            Txf,
            Deleted,
            Metadata
        }

        internal readonly long[] AccountBytes = new long[(int)Account.Count];
        internal readonly long[] AccountCount = new long[(int)Account.Count];

        // By node.
        internal readonly Column<int> NodeName = new Column<int>();
        /// <summary>-1: the file has one name.</summary>
        internal readonly Column<int> NodePrimary = new Column<int>();
        internal int Nodes;

        private readonly RecordStore store;
        private readonly Action<long, long> step;
        private readonly int records;
        // By record: the zone and the length of the path (folders), the main name + 1 (all), the node (folders).
        private readonly Column<byte> zones = new Column<byte>();
        private readonly Column<int> pathUnits = new Column<int>();
        private readonly Column<int> mainName = new Column<int>();
        private readonly Column<int> nodeOf = new Column<int>();
        private int orphanName = -1;
        private int orphanNode = -1;
        private char[] left;
        private char[] right;
        private long compared;

        /// <param name="step">Called often with (done, total); throws when the scan was cancelled.</param>
        internal Tree(RecordStore store, Action<long, long> step)
        {
            this.store = store;
            this.step = step;
            records = (int)store.Records;
            zones.Reach(records);
            pathUnits.Reach(records);
            mainName.Reach(records);
            nodeOf.Reach(records);
        }

        internal void Build()
        {
            MergeExtensions();
            CheckParents();
            PlaceFolders();
            PlaceRecords();
            step(Steps * records, Steps * records);
        }

        private void Step(int i, int stage)
        {
            if ((i & 0xFFFF) == 0) step((long)stage * records + i, Steps * records);
        }

        // ---- 1. records that carry on another one

        internal static bool IsBase(RecordStore store, uint record, ushort sequence)
        {
            return record < store.Records && store.StateOf((int)record) == RecordState.Base && store.Sequence[(int)record] == sequence;
        }

        private void MergeExtensions()
        {
            for (int i = 0; i < store.ExtensionCount; i++)
            {
                Step(i, 0);
                ExtensionPart part = store.Extensions[i];
                if (part.Dead) continue;
                if (!IsBase(store, part.Base, part.BaseSequence))
                {
                    KeepLoosePart(part);
                    continue;
                }
                int record = (int)part.Base;
                uint flags = store.Flags[record] | part.Flags;
                bool folder = (flags & NodeFlags.Dir) != 0;
                store.Flags[record] = flags;
                store.Alloc[record] = Bytes.Add(store.Alloc[record], folder ? part.Alloc : Bytes.Add(part.Alloc, part.Index));
                store.Size[record] = folder ? Bytes.Add(store.Size[record], part.Index) : Math.Max(store.Size[record], part.Size);
                if (part.FirstName == 0) continue;
                int last = part.FirstName - 1;
                while (store.NameNext[last] != 0) last = store.NameNext[last] - 1;
                store.NameNext[last] = store.First[record];
                store.First[record] = part.FirstName;
            }
        }

        /// <summary>A part whose file is gone still takes space, so it gets a row of its own instead of a hole in the sum.</summary>
        private void KeepLoosePart(ExtensionPart part)
        {
            for (int name = part.FirstName; name != 0; name = store.NameNext[name - 1]) store.NameOwner[name - 1] = Nobody;
            long bytes = Bytes.Add(part.Alloc, part.Index);
            int record = (int)part.Record;
            if (bytes == 0)
            {
                store.State[record] = (byte)RecordState.Free;
                return;
            }
            store.State[record] = (byte)RecordState.Base;
            store.Flags[record] = part.Flags & ~NodeFlags.Dir;
            store.Alloc[record] = bytes;
            store.Size[record] = part.Size;
            store.First[record] = store.AddName(part.Record, Nobody, "(fragment pliku " + part.Record + ")");
        }

        // ---- 2. names whose folder does not exist

        internal static bool IsFolder(RecordStore store, uint parent, ushort sequence)
        {
            if (parent >= store.Records || parent < FirstUser && parent != Root && parent != Extend) return false;
            int record = (int)parent;
            RecordState state = store.StateOf(record);
            if (state == RecordState.Base) return (store.Flags[record] & NodeFlags.Dir) != 0 && store.Sequence[record] == sequence;
            // The root and $Extend are where they are even when their own records cannot be read.
            return state == RecordState.Unreadable && parent < FirstUser;
        }

        private void CheckParents()
        {
            for (int name = 0; name < store.Names; name++)
            {
                if ((name & 0xFFFF) == 0) step(records, Steps * records);
                if (store.NameOwner[name] == Nobody || store.NameParent[name] == Nobody) continue;
                if (!IsFolder(store, store.NameParent[name], store.NameParentSequence[name])) store.NameParent[name] = Nobody;
            }
        }

        // ---- 3. folders

        private void PlaceFolders()
        {
            zones.Touch(0);
            pathUnits.Touch(0);
            mainName.Touch(0);
            nodeOf.Touch(0);
            zones[Root] = (byte)Zone.Root;
            AddNode(store.AddName(Root, Nobody, "") - 1, -1);
            if (records > Extend)
            {
                int name = store.StateOf(Extend) == RecordState.Base ? ChooseFolderName(Extend) : 0;
                mainName[Extend] = name != 0 ? name : store.AddName(Extend, Root, "$Extend");
                store.NameParent[mainName[Extend] - 1] = Root;
                zones[Extend] = (byte)Zone.Extend;
                pathUnits[Extend] = 1 + store.NameLength[mainName[Extend] - 1];
            }
            int[] path = new int[256];
            for (int record = 0; record < records; record++)
            {
                Step(record, 1);
                if (IsPlacedFolder(record)) Place(record, ref path);
            }
        }

        private bool IsPlacedFolder(int record)
        {
            return store.StateOf(record) == RecordState.Base && (store.Flags[record] & NodeFlags.Dir) != 0 && zones[record] == (byte)Zone.Unknown;
        }

        /// <summary>A folder has one name; on a damaged disk the first one with an existing parent decides where it is.</summary>
        private int ChooseFolderName(int record)
        {
            int best = 0;
            for (int name = store.First[record]; name != 0; name = store.NameNext[name - 1])
            {
                if (best == 0) { best = name; continue; }
                bool worse = store.NameDosOnly[best - 1] != 0 && store.NameDosOnly[name - 1] == 0;
                bool lost = store.NameParent[best - 1] == Nobody && store.NameParent[name - 1] != Nobody && store.NameDosOnly[name - 1] == 0;
                if (worse || lost) best = name;
            }
            return best;
        }

        /// <summary>Follows the parents up to a folder that is already placed, then places the whole chain on the way back.
        /// Without recursion: a crafted disk can nest folders a million deep.</summary>
        private void Place(int record, ref int[] path)
        {
            int depth = 0;
            int current = record;
            while (zones[current] == (byte)Zone.Unknown)
            {
                zones.Touch(current);
                pathUnits.Touch(current);
                mainName.Touch(current);
                nodeOf.Touch(current);
                if (current < FirstUser)
                {
                    zones[current] = (byte)Zone.Metadata;
                    mainName[current] = ChooseFolderName(current);
                    break;
                }
                if (mainName[current] == 0)
                {
                    int name = ChooseFolderName(current);
                    if (name == 0)
                    {
                        name = store.AddName((uint)current, Nobody, "(folder bez nazwy " + current + ")");
                        store.First[current] = name;
                    }
                    mainName[current] = name;
                }
                zones[current] = (byte)Zone.Visiting;
                if (depth == path.Length) Array.Resize(ref path, depth * 2);
                path[depth++] = current;
                uint parent = store.NameParent[mainName[current] - 1];
                if (parent == Nobody) break;
                current = (int)parent;
                if (zones[current] == (byte)Zone.Visiting)
                {
                    // A circle of folders: the one with the lowest number loses its parent, and the rest hangs under it.
                    int from = Array.LastIndexOf(path, current, depth - 1, depth);
                    int lowest = path[from];
                    for (int i = from; i < depth; i++) lowest = Math.Min(lowest, path[i]);
                    store.NameParent[mainName[lowest] - 1] = Nobody;
                    for (int i = 0; i < depth; i++) zones[path[i]] = (byte)Zone.Unknown;
                    depth = 0;
                    current = record;
                }
            }
            while (depth > 0)
            {
                current = path[--depth];
                int name = mainName[current] - 1;
                Zone zone = ZoneOf(name);
                pathUnits[current] = Units(name);
                zones[current] = (byte)zone;
            }
        }

        /// <summary>Where a name lies, from the zone of its folder.</summary>
        private Zone ZoneOf(int name)
        {
            uint parent = store.NameParent[name];
            if (parent == Nobody) return Zone.Files;
            Zone zone = (Zone)zones[(int)parent];
            switch (zone)
            {
                case Zone.Root:
                    return NameIs(name, "Windows", true) ? Zone.Windows : Zone.Files;
                case Zone.Windows:
                    return NameIs(name, "WinSxS", true) ? Zone.WinSxS : Zone.Files;
                case Zone.Extend:
                    if (NameIs(name, "$UsnJrnl", false)) return Zone.Usn;
                    if (NameIs(name, "$RmMetadata", false)) return Zone.Txf;
                    return NameIs(name, "$Deleted", false) ? Zone.Deleted : Zone.Metadata;
                default:
                    return zone;
            }
        }

        private bool NameIs(int name, string text, bool ignoreCase)
        {
            return store.Pool.Is(store.NameAt[name], store.NameLength[name], text, ignoreCase);
        }

        /// <summary>The length of the full path, without the drive letter and with the leading backslash.</summary>
        private int Units(int name)
        {
            uint parent = store.NameParent[name];
            int above = parent == Nobody ? 1 + OrphanFolder.Length : pathUnits[(int)parent];
            return (int)Math.Min((long)above + 1 + store.NameLength[name], int.MaxValue);
        }

        // ---- 4. nodes and accounts

        private void PlaceRecords()
        {
            for (int record = 0; record < records; record++)
            {
                Step(record, 2);
                if (store.StateOf(record) != RecordState.Base) continue;
                bool folder = (store.Flags[record] & NodeFlags.Dir) != 0;
                long bytes = store.Alloc[record];
                if (folder && record > 1)
                {
                    long index = store.Size[record];
                    if (index > 0) Charge(Account.Indexes, index);
                    store.Size[record] = 0;
                }
                else if (folder)
                {
                    bytes = Bytes.Add(bytes, store.Size[record]);
                }
                if (record < FirstUser)
                {
                    Charge(AccountOf(record), bytes);
                    continue;
                }
                if (folder) PlaceFolderNode(record, bytes);
                else PlaceFileNodes(record, bytes);
            }
            if (orphanName >= 0)
            {
                orphanNode = Nodes;
                AddNode(orphanName, -1);
            }
        }

        private void Charge(Account account, long bytes)
        {
            AccountBytes[(int)account] = Bytes.Add(AccountBytes[(int)account], bytes);
            AccountCount[(int)account]++;
        }

        private static Account AccountOf(int record)
        {
            switch (record)
            {
                case 0:
                case 1: return Account.Mft;
                case 2: return Account.LogFile;
                case 6: return Account.Bitmap;
                case 8: return Account.BadClusters;
                default: return Account.Metadata;
            }
        }

        private static bool InTree(Zone zone)
        {
            return zone == Zone.Files || zone == Zone.Windows || zone == Zone.WinSxS;
        }

        private static Account AccountOf(Zone zone)
        {
            switch (zone)
            {
                case Zone.Usn: return Account.Usn;
                case Zone.Txf: return Account.Txf;
                case Zone.Deleted: return Account.Deleted;
                default: return Account.Metadata;
            }
        }

        private int AddNode(int name, int primary)
        {
            int node = Nodes;
            if ((node & (Column<int>.Size - 1)) == 0)
            {
                NodeName.Reach(node + 1);
                NodeName.Touch(node);
                NodePrimary.Reach(node + 1);
                NodePrimary.Touch(node);
            }
            NodeName[node] = name;
            NodePrimary[node] = primary;
            Nodes = node + 1;
            if (store.NameParent[name] == Nobody && node > 0 && orphanName < 0) orphanName = store.AddName(0, Root, OrphanFolder) - 1;
            return node;
        }

        private void PlaceFolderNode(int record, long bytes)
        {
            Zone zone = (Zone)zones[record];
            if (!InTree(zone))
            {
                Charge(AccountOf(zone), bytes);
                return;
            }
            int main = mainName[record];
            int node = Nodes;
            nodeOf[record] = node;
            bool many = false;
            for (int name = store.First[record]; name != 0; name = store.NameNext[name - 1])
            {
                if (IsExtra(name, main)) many = true;
            }
            AddNode(main - 1, many ? node : -1);
            for (int name = store.First[record]; many && name != 0; name = store.NameNext[name - 1])
            {
                if (IsExtra(name, main)) AddNode(name - 1, node);
            }
        }

        private bool IsExtra(int name, int main)
        {
            return name != main && store.NameDosOnly[name - 1] == 0 && InTree(ZoneOf(name - 1));
        }

        private void PlaceFileNodes(int record, long bytes)
        {
            int first = store.First[record];
            if (first == 0)
            {
                first = store.AddName((uint)record, Nobody, "(plik bez nazwy " + record + ")");
                store.First[record] = first;
            }
            bool named = false;
            for (int name = first; name != 0; name = store.NameNext[name - 1]) named |= store.NameDosOnly[name - 1] == 0;
            int best = 0, bestUnits = 0, count = 0;
            bool bestInStore = false;
            Zone other = Zone.Unknown;
            int otherName = 0;
            for (int name = first; name != 0; name = store.NameNext[name - 1])
            {
                if (named && store.NameDosOnly[name - 1] != 0) continue;
                Zone zone = ZoneOf(name - 1);
                if (!InTree(zone))
                {
                    if (other == Zone.Unknown) { other = zone; otherName = name; }
                    continue;
                }
                count++;
                // Only a folder inside WinSxS is the store; a file called WinSxS is not.
                uint parent = store.NameParent[name - 1];
                bool inStore = parent != Nobody && (Zone)zones[(int)parent] == Zone.WinSxS;
                int units = Units(name - 1);
                if (best == 0 || Better(name, units, inStore, best, bestUnits, bestInStore))
                {
                    best = name;
                    bestUnits = units;
                    bestInStore = inStore;
                }
            }
            mainName.Touch(record);
            if (best == 0)
            {
                mainName[record] = otherName;
                Charge(AccountOf(other), bytes);
                return;
            }
            mainName[record] = best;
            int node = Nodes;
            AddNode(best - 1, count > 1 ? node : -1);
            if (count == 1) return;
            for (int name = first; name != 0; name = store.NameNext[name - 1])
            {
                if (name == best || named && store.NameDosOnly[name - 1] != 0 || !InTree(ZoneOf(name - 1))) continue;
                AddNode(name - 1, node);
            }
        }

        private bool Better(int name, int units, bool inStore, int best, int bestUnits, bool bestInStore)
        {
            if (inStore != bestInStore) return !inStore;
            if (units != bestUnits) return units < bestUnits;
            if (units > LongestCompared || compared > CompareBudget) return false;
            compared += units;
            if (left == null || left.Length < units)
            {
                left = new char[Math.Max(units, 512)];
                right = new char[left.Length];
            }
            Fill(name - 1, left, units);
            Fill(best - 1, right, units);
            for (int i = 0; i < units; i++)
            {
                if (left[i] != right[i]) return left[i] < right[i];
            }
            return false;
        }

        private void Fill(int name, char[] target, int end)
        {
            while (true)
            {
                int units = store.NameLength[name];
                end -= units;
                uint at = store.NameAt[name];
                Array.Copy(store.Pool.Block(at), NamePool.Offset(at), target, end, units);
                target[--end] = '\\';
                uint parent = store.NameParent[name];
                if (parent == Nobody)
                {
                    OrphanFolder.CopyTo(0, target, 1, OrphanFolder.Length);
                    target[0] = '\\';
                    return;
                }
                if (parent == Root) return;
                name = mainName[(int)parent] - 1;
            }
        }

        // ---- for the result

        internal int ParentNode(int node)
        {
            if (node == 0) return -1;
            uint parent = store.NameParent[NodeName[node]];
            return parent == Nobody ? orphanNode : parent == Root ? 0 : nodeOf[(int)parent];
        }

        /// <summary>The root and the folder of orphans take no space of their own: the root's clusters are in the accounts. Of the
        /// names of a file only the main one has its size.</summary>
        internal bool IsMain(int node)
        {
            if (node == 0 || IsOrphanFolder(node)) return false;
            int primary = NodePrimary[node];
            return primary < 0 || primary == node;
        }

        /// <summary>All the bytes the scan has found: the files and the accounts.</summary>
        internal long Total()
        {
            long sum = 0;
            foreach (long bytes in AccountBytes) sum = Bytes.Add(sum, bytes);
            for (int i = 0; i < Nodes; i++) if (IsMain(i)) sum = Bytes.Add(sum, store.Alloc[RecordOf(i)]);
            return sum;
        }

        internal int RecordOf(int node)
        {
            return (int)store.NameOwner[NodeName[node]];
        }

        internal bool IsOrphanFolder(int node)
        {
            return node == orphanNode;
        }

        internal uint FlagsOf(int node)
        {
            if (node == orphanNode) return NodeFlags.Dir | NodeFlags.Orphan;
            int name = NodeName[node];
            uint flags = store.Flags[(int)store.NameOwner[name]] & NodeFlags.Public;
            if (node == 0) return flags | NodeFlags.Dir;
            int primary = NodePrimary[node];
            if (primary >= 0) flags |= primary == node ? NodeFlags.Multi : NodeFlags.Link;
            if (store.NameParent[name] == Nobody) flags |= NodeFlags.Orphan;
            return flags;
        }

        /// <summary>The main path of a record's file, without a drive letter or the leading backslash; null when it has none.</summary>
        internal string PathOfRecord(uint record, int limit)
        {
            if (record >= records) return null;
            if (record == Root) return "";
            if (store.StateOf((int)record) == RecordState.Extension)
            {
                ExtensionPart part = store.Extensions[store.First[(int)record] - 1];
                if (part.Dead || !IsBase(store, part.Base, part.BaseSequence)) return null;
                record = part.Base;
                if (record == Root) return "";
            }
            int name = mainName[(int)record];
            if (name == 0) name = store.First[(int)record];
            return name == 0 ? null : PathOfName(name - 1, limit);
        }

        /// <summary>The path of a name that is not in the tree; its folder was not checked together with the others.</summary>
        internal string PathOfLooseName(int name, int limit)
        {
            if (!IsFolder(store, store.NameParent[name], store.NameParentSequence[name])) store.NameParent[name] = Nobody;
            return PathOfName(name, limit);
        }

        private string PathOfName(int name, int limit)
        {
            List<int> parts = new List<int>();
            int units = 0;
            string start = "";
            while (true)
            {
                units += store.NameLength[name] + 1;
                if (units > limit && parts.Count > 0) { start = "…\\"; break; }
                parts.Add(name);
                uint parent = store.NameParent[name];
                if (parent == Nobody) { start = OrphanFolder + "\\"; break; }
                if (parent == Root) break;
                int next = mainName[(int)parent];
                if (next == 0) { start = "…\\"; break; }
                name = next - 1;
            }
            StringBuilder text = new StringBuilder(start);
            for (int i = parts.Count - 1; i >= 0; i--)
            {
                uint at = store.NameAt[parts[i]];
                text.Append(store.Pool.Block(at), NamePool.Offset(at), store.NameLength[parts[i]]);
                if (i > 0) text.Append('\\');
            }
            return text.ToString();
        }
    }
}
