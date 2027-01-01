using System;
using System.Collections.Generic;
using System.IO;

namespace RegulatedSpace.Ntfs
{
    /// <summary>A volume or an image of one. Offsets and counts are always multiples of <see cref="SectorBytes"/>; a failed
    /// read throws IOException.</summary>
    public interface IVolumeSource
    {
        long Length { get; }
        int SectorBytes { get; }
        void Read(long offset, byte[] buffer, int index, int count);
    }

    /// <summary>A source that can fetch what will be read next while the caller still works on what it has.</summary>
    public interface IReadAhead
    {
        /// <summary>The next reads will be these ranges, in this order. A read of anything else gets what is on the volume at that
        /// moment, and whatever was fetched and not asked for is thrown away. Never throws: a range that cannot be fetched fails
        /// when it is read.</summary>
        void Ahead(List<KeyValuePair<long, int>> ranges);
    }

    /// <summary>What Windows itself knows about the volume at this moment: the disk can be over half a minute behind it, because
    /// NTFS writes its changes down later. A source that can ask has this too. A refused question throws IOException.</summary>
    public interface ILiveVolume
    {
        /// <summary>Numbers of the files changed since the time, of their folders, and of the files that are still open for a change
        /// begun earlier: those change without another word. A file with parts in other records comes with its first record only.
        /// Throws when the journal does not say it all; a change that began before the journal does is not known.</summary>
        /// <param name="check">Called often; throws when the scan was cancelled.</param>
        ICollection<long> Changed(long sinceMs, Action check);
        /// <summary>How many records the file table has.</summary>
        long CountRecords();
        /// <summary>Gives the record with this number or, when that one is not in use, the nearest lower one that is, and returns its
        /// number. The real ends of its sectors are already in place.</summary>
        long ReadRecord(long number, byte[] record);
        /// <summary>A part of the allocation map; the offset is in bytes.</summary>
        void ReadBitmap(long offset, byte[] buffer, int count);
    }

    public interface IScanProgress
    {
        void Report(string phase, long done, long total);
        /// <summary>Told the exact length of the result before anything is written; throws when there is no room for it.</summary>
        void Writing(long bytes);
        bool Cancelled { get; }
    }

    /// <summary>What the caller knows about the volume before the scan.</summary>
    public sealed class ScanFacts
    {
        public string Letter;
        public string Path;
        public string Label;
        public string Serial;
        public string Kind;
        public bool System;
        /// <summary>Negative: not known, the value after the scan is written instead.</summary>
        public long UsedBefore;
        public long StartedAtMs;
        /// <summary>1 on, 0 off, -1 not known.</summary>
        public int LastAccess;
        /// <summary>How long Windows may keep a change of the file table in memory before it is on the disk. 0: nothing changes.</summary>
        public int SettleMs = 5000;
    }

    /// <summary>Used and free bytes as Windows counts them, right after the allocation map was read.</summary>
    public sealed class WindowsAfter
    {
        public long UsedAfter;
        public long FreeAfter;
        /// <summary>What Windows holds back although no file has it. Negative: Windows did not say; then nothing is counted, and the
        /// result says why.</summary>
        public long Reserved = -1;
    }

    /// <summary>The volume cannot be scanned at all; the message is a Polish sentence for the user.</summary>
    public sealed class NtfsException : IOException
    {
        public NtfsException(string message) : base(message) { }
        public NtfsException(string message, Exception inner) : base(message, inner) { }
    }
}
