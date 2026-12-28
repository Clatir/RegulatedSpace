using System;
using System.Collections.Generic;
using System.Diagnostics;
using System.Globalization;
using System.IO;
using RegulatedSpace.Ntfs;

namespace RegulatedSpace.NtfsCli
{
    /// <summary>An image file. Refuses what a raw volume in Windows would refuse: a read that does not match its sectors.</summary>
    internal sealed class FileSource : IVolumeSource, IDisposable
    {
        private readonly FileStream file;
        private readonly int sector;
        internal long FailFrom = -1;
        internal long FailTo = -1;
        private readonly List<Change> changes = new List<Change>();

        private sealed class Change
        {
            internal long At;
            internal byte[] Bytes;
            internal long From = 1;
            internal long To = 1;
            internal long Reads;
            /// <summary>Shown so long after the opening, however many times it is read; 0 = the reads count.</summary>
            internal long Ms;
        }

        private readonly System.Diagnostics.Stopwatch open = System.Diagnostics.Stopwatch.StartNew();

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

        public void Read(long offset, byte[] buffer, int index, int count)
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

        public void Dispose()
        {
            file.Dispose();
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

        public void Writing(long bytes)
        {
            Promised = bytes;
            if (bytes > Room) throw new IOException("Brakuje miejsca na wynik: " + bytes);
        }

        public void Report(string phase, long done, long total)
        {
            if (done < 0 || done > total) throw new InvalidOperationException("Postęp poza zakresem: " + phase + " " + done + "/" + total);
            if (phases.Count > 0 && phases[phases.Count - 1] == phase) return;
            phases.Add(phase);
            starts.Add(clock.ElapsedMilliseconds);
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
        }

        internal string Summary()
        {
            string text = "";
            for (int i = 0; i < phases.Count; i++) text += phases[i] + " " + (starts[i + 1] - starts[i]) + " ms, ";
            using (Process me = Process.GetCurrentProcess()) return text + "razem " + starts[phases.Count] + " ms, pamięć " + (me.PeakWorkingSet64 >> 20) + " MB";
        }
    }
}
