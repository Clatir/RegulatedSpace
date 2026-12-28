using System;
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
