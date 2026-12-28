using System;
using System.IO;

namespace RegulatedSpace.Ntfs
{
    /// <summary>The full scan of an NTFS volume from its file table (docs/kontrakty.md 1 and 2). Reads only; opens no file.</summary>
    public static class NtfsScan
    {
        /// <summary>Scans the volume and writes RSSCAN01 to the output.</summary>
        /// <param name="readAfter">Asked right after the allocation map was read; null as the answer means "the same as the map".</param>
        /// <exception cref="IOException">The volume cannot be scanned (<see cref="NtfsException"/>) or the output cannot be written.</exception>
        /// <exception cref="OperationCanceledException">The caller cancelled the scan.</exception>
        public static void Run(IVolumeSource source, ScanFacts facts, Func<WindowsAfter> readAfter, Stream output, IScanProgress progress)
        {
            if (source == null) throw new ArgumentNullException("source");
            if (facts == null) throw new ArgumentNullException("facts");
            if (readAfter == null) throw new ArgumentNullException("readAfter");
            if (output == null) throw new ArgumentNullException("output");
            if (progress == null) throw new ArgumentNullException("progress");
            try
            {
                new Scanner(source, facts, readAfter, output, progress).Run();
            }
            catch (OutOfMemoryException e)
            {
                throw new NtfsException("Zabrakło pamięci na wynik skanu.", e);
            }
            catch (IndexOutOfRangeException e)
            {
                // The last line of defence: whatever is on the disk, the service gets the one error it knows.
                throw new NtfsException("Tablica plików jest uszkodzona w sposób, którego program nie rozumie.", e);
            }
        }
    }
}
