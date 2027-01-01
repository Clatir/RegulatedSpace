// What the mover knows about files and what it asks of the two disks (docs/kontrakty.md 9). No call of Windows here or in
// Mover.cs: the same code runs on Linux on made-up disks that fail and stop at any moment (helper/tests/move-cli).
using System;
using System.Collections.Generic;

namespace RegulatedSpace.Files
{
    /// <summary>One file or folder as Windows describes it. Dates are FILETIME.</summary>
    public sealed class ItemFacts
    {
        public bool Folder;
        /// <summary>The number of the record in the file table (the lower 48 bits) and its sequence.</summary>
        public long Reference;
        public uint Attributes, Tag;
        public long Created, Accessed, Written, Changed;
        /// <summary>The place of its last change in the journal of the disk; 0 = the disk keeps none.</summary>
        public long Usn;
        public int Links = 1;

        public const uint ReadOnly = 1, Hidden = 2, SystemFile = 4, Directory = 0x10, Archive = 0x20, Temporary = 0x100, Sparse = 0x200, Reparse = 0x400, Compressed = 0x800;
        public const uint Offline = 0x1000, NotIndexed = 0x2000, Encrypted = 0x4000, RecallOnOpen = 0x40000, Pinned = 0x80000, Unpinned = 0x100000, RecallOnRead = 0x400000;
        /// <summary>What a copy has to have the same. The others describe a moment or a cloud.</summary>
        public const uint Kept = ReadOnly | Hidden | SystemFile | Directory | Archive | Temporary | Sparse | Compressed | NotIndexed | Encrypted;

        /// <summary>A cloud keeps it, or decides whether its content is on this disk.</summary>
        public static bool Cloud(uint attributes, uint tag)
        {
            return (tag & 0xFFFF0FFF) == 0x9000001A || (attributes & (Offline | RecallOnOpen | Pinned | Unpinned | RecallOnRead)) != 0;
        }

        /// <summary>Nothing happened to it since. The date of the last reading does not count.</summary>
        public bool SameAs(ItemFacts o) { return Reference == o.Reference && SameButNumber(o); }

        /// <summary>
        /// The same on a server. A disk with FAT or exFAT has no numbers of files, so the server makes them up and may give a file
        /// a new one at any time; its dates are then all rounded, that of the last change too. Any other new number is another file.
        /// </summary>
        public bool SameOnServer(ItemFacts o) { return (Reference == o.Reference || Rounded) && SameButNumber(o); }

        /// <summary>This very file or folder, whatever was written to it since. `server` = its numbers prove nothing.</summary>
        public bool SameThing(ItemFacts o, bool server)
        {
            return (Reference == o.Reference || (server && Rounded)) && Folder == o.Folder && Tag == o.Tag && Created == o.Created && Links == o.Links;
        }

        bool Rounded { get { return Created % MoveNet.TenMilliseconds == 0 && Written % MoveNet.TenMilliseconds == 0 && Changed % MoveNet.TenMilliseconds == 0; } }

        bool SameButNumber(ItemFacts o)
        {
            return Folder == o.Folder && Attributes == o.Attributes && Tag == o.Tag && Created == o.Created && Written == o.Written && Changed == o.Changed && Usn == o.Usn && Links == o.Links;
        }
    }

    /// <summary>One stream of data; the main one has the name "".</summary>
    public sealed class DataFacts
    {
        public string Name = "";
        public long Size, Alloc;
        public bool Sparse, Compressed;

        public bool SameAs(DataFacts o) { return Name == o.Name && Size == o.Size && Sparse == o.Sparse && Compressed == o.Compressed; }
    }

    /// <summary>A name in a folder, with what the list of the folder says about it: enough to leave a cloud file unopened.</summary>
    public struct Listed
    {
        public string Name;
        public bool Folder;
        public uint Attributes, Tag;
        /// <summary>The number of the file, the same for each of its names; 0 = not known.</summary>
        public long Reference;
    }

    public struct Span
    {
        public long From, Length;
        public Span(long from, long length) { From = from; Length = length; }
    }

    /// <summary>A piece of memory; Address when Windows reads into it past its cache.</summary>
    public sealed class Block
    {
        public byte[] Bytes;
        public int At;
        public IntPtr Address;

        /// <summary>The same memory from here on.</summary>
        public Block From(int bytes)
        {
            Block b = new Block();
            b.Bytes = Bytes;
            b.At = At + bytes;
            b.Address = Address == IntPtr.Zero ? IntPtr.Zero : IntPtr.Add(Address, bytes);
            return b;
        }
    }

    /// <summary>
    /// What the new disk can keep of a file. A disk of this computer keeps everything; a server what it wants, so it is tried on
    /// a file of this program before anything is copied (MoveNetPlace.cs).
    /// </summary>
    public sealed class MoveLimits
    {
        /// <summary>A shared folder of another computer: a question may have been carried out though no answer came back.</summary>
        public bool Remote;
        /// <summary>A server decides by its own rights who opens a file, so none are carried there.</summary>
        public bool Rights = true;
        public bool Streams = true, Extra = true, LetterCase = true, Links = true, Sparse = true;
        /// <summary>A file Windows has compressed lies there whole when the disk does not compress; otherwise it is refused.</summary>
        public bool Unpacks;
        /// <summary>The attributes it keeps, of a file and of a folder.</summary>
        public uint Attributes = ItemFacts.Kept, OfFolders = ItemFacts.Kept;
        /// <summary>It calls every name that begins with a dot hidden.</summary>
        public bool HidesDots;
        /// <summary>The longest file, as far as it is known.</summary>
        public long Largest = long.MaxValue;
        /// <summary>How far each date may be from the one that was given, in 100 ns; Own = the server puts its own there.</summary>
        public long Created, Written, Accessed;

        public const long Own = long.MaxValue;

        public static bool Near(long now, long was, long step) { return step == Own || Math.Abs(now - was) <= step; }
    }

    /// <summary>What the disk answered. `Copy` = the new disk, otherwise the old one.</summary>
    public sealed class DiskProblem : Exception
    {
        public readonly bool Copy;
        /// <summary>The number of the error of Windows.</summary>
        public readonly int Error;

        public const int AccessDenied = 5, SharingViolation = 32, HandleDiskFull = 39, DiskFull = 112, FileTooLarge = 223, AlreadyExists = 183, FileExists = 80, FileNotFound = 2, PathNotFound = 3, NetNameDeleted = 64;

        public DiskProblem(bool copy, int error, string detail) : base(detail)
        {
            Copy = copy;
            Error = error;
        }

        public bool Full { get { return Error == DiskFull || Error == HandleDiskFull || Error == FileTooLarge; } }
        public bool Gone { get { return Error == FileNotFound || Error == PathNotFound; } }
        /// <summary>The disk itself went away or stopped answering, or the server did. 6 and 995: Windows gave the open file up.</summary>
        public bool Lost { get { return Array.IndexOf(LostErrors, Error) >= 0; } }

        static readonly int[] LostErrors =
        {
            15, 21, 23, 27, 31, 55, 433, 483, 1006, 1117, 1167, 1392, 1393,
            6, 51, 53, 54, 58, 59, 64, 67, 70, 71, 121, 170, 240, 995, 1201, 1203, 1222, 1225, 1231, 1232, 1233, 1236, 1237, 1265, 1326, 1460, 2250, 2404
        };
    }

    public interface IMoveData : IDisposable
    {
        /// <summary>The parts that have a place on the disk, in order; between them there are zeros.</summary>
        List<Span> Parts();
        /// <summary>Fewer bytes than asked for = the end of the data.</summary>
        int Read(long at, Block into, int count);
        /// <summary>Takes over the kind and the length of the original, before the first Write.</summary>
        void Shape(DataFacts like);
        void Write(long at, Block from, int count);
        /// <summary>After the last Write.</summary>
        void End(long size);
    }

    public interface IMoveItem : IDisposable
    {
        ItemFacts Facts();
        /// <summary>The main stream first (a folder has none), then the named ones.</summary>
        List<DataFacts> Data();
        /// <summary>What lies in the folder.</summary>
        List<Listed> List();
        /// <summary>Rights given to it directly, without the inherited ones; null = there are none.</summary>
        byte[] Rights();
        /// <summary>Extended attributes; null = there are none.</summary>
        byte[] Extra();
        /// <summary>In this folder „a” and „A” are two files.</summary>
        bool LetterCase();
        /// <summary>`large`: so much will be written, and all of it, that the memory of Windows is only in the way.</summary>
        IMoveData Open(string stream, bool write, bool large);

        // Only for a copy.
        void SetExtra(byte[] extra);
        void SetLetterCase();
        /// <summary>The rights of the original instead of those the copy was made with; once.</summary>
        void SetRights(byte[] rights);
        /// <summary>It has these rights and none but inherited ones besides.</summary>
        bool HasRights(byte[] rights);
        /// <summary>Dates and attributes of the original; the last thing done to a copy.</summary>
        void Finish(ItemFacts like);
        /// <summary>The date of the last change alone, after the last data: whoever writes to the copy later changes it.</summary>
        void Stamp(long written);
    }

    public enum Use
    {
        /// <summary>Alone: fails when any program has the file open.</summary>
        Alone,
        /// <summary>For reading, while nobody may write.</summary>
        Read,
        /// <summary>The last look: nobody may write, and nothing in it is read.</summary>
        Again,
        /// <summary>A copy, for comparing and finishing.</summary>
        Copy,
        /// <summary>A copy that is being removed.</summary>
        Remove,
        /// <summary>Only whether it is there under its name, whoever has it open.</summary>
        Look
    }

    /// <summary>The disk the thing is on. Nothing here can change it.</summary>
    public interface IMoveSource
    {
        /// <summary>
        /// `folder` null = the thing itself, also when it was moved away since; with Use.Look only at its own place.
        /// DiskProblem.Gone when it is not there.
        /// </summary>
        IMoveItem Open(IMoveItem folder, Listed name, Use use);
        /// <summary>
        /// The numbers of files tell them apart for certain, „a” and „A” are one name, and where a file has holes it is known.
        /// None of it is so on a server.
        /// </summary>
        bool Sure { get; }
        /// <summary>
        /// Where in this folder there is a link the server follows by itself, showing what is behind it as if it were here: "" = the
        /// folder is one, „\name” = something in it; null = none is seen. Asked after its list. `folder` = the one it was found in,
        /// null = that of the thing itself; `below` = its path from the thing.
        /// </summary>
        string Link(IMoveItem folder, IMoveItem item, string below);
        /// <summary>
        /// null = what this one (null = the thing itself) says comes from the disk itself; otherwise the sentence why it may not:
        /// Windows shows an old copy of a server that is away. Asks this computer alone.
        /// </summary>
        string Doubt(IMoveItem item);
    }

    /// <summary>The disk it goes to; `folder` null = the chosen folder.</summary>
    public interface IMoveTarget
    {
        /// <summary>Free for this account.</summary>
        long Free();
        int ClusterBytes { get; }
        bool CanCompress { get; }
        MoveLimits Limits { get; }
        /// <summary>null = it can have a file or folder with this name and these dates; otherwise a sentence for the window. Asks only when in doubt.</summary>
        string Reason(string name, ItemFacts facts);
        /// <summary>It can have a file this long. Asks only when in doubt.</summary>
        bool Holds(long size);
        /// <summary>
        /// null = what is written to this one (null = the chosen folder) is on the disk itself; otherwise the sentence why it may
        /// be only on this computer: some programs show a folder of theirs as a network disk and send the files later.
        /// </summary>
        string Doubt(IMoveItem item);
        /// <summary>„D:” or „\\server\folder”</summary>
        string Disk { get; }
        /// <summary>Windows starts from it.</summary>
        bool SystemDisk { get; }
        /// <summary>Exactly the thing with this number; another one under this name ends with DiskProblem.Gone, as none does.</summary>
        IMoveItem Open(IMoveItem folder, Listed name, Use use, long reference);
        /// <summary>A new file or folder; a name that is taken ends with DiskProblem.AlreadyExists. The rights work from the first moment.</summary>
        IMoveItem Create(IMoveItem folder, string name, bool isFolder, byte[] rights, out long reference);
        /// <summary>One more name of a file.</summary>
        void Link(IMoveItem file, IMoveItem folder, string name);
        /// <summary>
        /// A name that is taken ends with DiskProblem.AlreadyExists: nothing is ever replaced. One try: something open inside ends
        /// with AccessDenied or SharingViolation.
        /// </summary>
        void Rename(IMoveItem item, string name);
        /// <summary>After it stopped answering in the middle of Rename: the one of the two names that is there; null = nobody can tell.</summary>
        string Which(string before, string after);
        /// <summary>Everything written so far is on the disk itself when this returns.</summary>
        void Flush(IMoveItem item);
        /// <summary>Removes this very thing, not whatever has its name. A folder has to be empty.</summary>
        void Remove(IMoveItem item);
    }

    public interface IMoveMemory
    {
        Block Take(int bytes);
        bool Same(Block a, Block b, int count);
    }

    public sealed class MoveCancelled : Exception { }

    public static class MoveCodes
    {
        /// <summary>The original is not what it was a moment ago.</summary>
        public const string Changed = "zmienione";
        /// <summary>A program has it open.</summary>
        public const string InUse = "uzywane";
    }
}
