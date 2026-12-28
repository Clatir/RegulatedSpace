// Stands in for the engine (helper/src/Ntfs) while it does not exist: the same types, and a „scan” that only reads the
// beginning of the volume. scripts/build-helper.mjs leaves it out as soon as the engine is there.
#if RS_STUB
using System;
using System.IO;
using System.Text;
using System.Threading;

namespace RegulatedSpace.Ntfs
{
    public interface IVolumeSource
    {
        long Length { get; }
        int SectorBytes { get; }
        void Read(long offset, byte[] buffer, int index, int count);
    }

    public interface IScanProgress
    {
        void Report(string phase, long done, long total);
        bool Cancelled { get; }
    }

    public sealed class ScanFacts
    {
        public string Letter, Path, Label, Serial, Kind;
        public bool System;
        public long UsedBefore;
        public long StartedAtMs;
        public int LastAccess;
    }

    public sealed class WindowsAfter
    {
        public long UsedAfter;
        public long FreeAfter;
    }

    public static class NtfsScan
    {
        public static void Run(IVolumeSource source, ScanFacts facts, Func<WindowsAfter> readAfter, Stream output, IScanProgress progress)
        {
            byte[] boot = new byte[512];
            source.Read(0, boot, 0, boot.Length);
            if (Encoding.ASCII.GetString(boot, 3, 8) != "NTFS    ") throw new InvalidDataException("to nie jest wolumin NTFS");
            byte[] block = new byte[1000003];
            for (int i = 0; i < 20 && !progress.Cancelled; i++)
            {
                source.Read(i * 1000003L, block, 0, block.Length);
                progress.Report("mft", i, 20);
                Thread.Sleep(100);
            }
            if (progress.Cancelled) return;
            WindowsAfter after = readAfter();
            byte[] text = Encoding.UTF8.GetBytes("RSSCAN01" + facts.Letter + " " + facts.UsedBefore + " " + after.UsedAfter);
            output.Write(text, 0, text.Length);
        }
    }
}
#endif
