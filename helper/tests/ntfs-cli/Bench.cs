using System;
using System.Collections.Generic;
using System.Diagnostics;
using System.IO;
using System.Text;
using RegulatedSpace.Ntfs;

namespace RegulatedSpace.NtfsCli
{
    /// <summary>Time and memory of a scan: of an image, or of a made-up disk with any number of records that exists only in the
    /// moment of reading.</summary>
    internal static class Bench
    {
        internal static int Run(string image, Dictionary<string, string> options)
        {
            string kept;
            string result = options.TryGetValue("--out", out kept) ? kept : Path.GetTempFileName();
            try
            {
                using (FileStream output = new FileStream(result, FileMode.Create, FileAccess.Write))
                {
                    Watch watch = new Watch();
                    long making = 0;
                    if (image != null)
                    {
                        using (FileSource source = new FileSource(image, 512)) NtfsScan.Run(source, Program.Facts(-1), delegate { return null; }, output, watch);
                    }
                    else
                    {
                        MadeUpSource source = new MadeUpSource((int)Program.Number(options, "--records", 1300000), Program.Number(options, "--chain", 0) != 0);
                        NtfsScan.Run(source, Program.Facts(-1), delegate { return null; }, output, watch);
                        making = source.Making.ElapsedMilliseconds;
                    }
                    watch.Finish();
                    output.Dispose();
                    Console.WriteLine("węzłów " + Nodes(result) + ": " + watch.Summary() + (making > 0 ? ", z tego tworzenie rekordów " + making + " ms" : "") + ", wynik " + (new FileInfo(result).Length >> 20) + " MB");
                }
            }
            finally
            {
                if (kept == null) File.Delete(result);
            }
            return 0;
        }

        private static int Nodes(string result)
        {
            using (BinaryReader reader = new BinaryReader(File.OpenRead(result)))
            {
                reader.BaseStream.Position = 12;
                return reader.ReadInt32();
            }
        }
    }

    /// <summary>A disk like a used Windows: a folder for every eight files, names of about 25 characters, a second name in WinSxS for
    /// every tenth file, a record in ten free, a record in a hundred an extension of the one before it. As a chain: every folder
    /// inside the previous one, and two names of the same length for each of those files, the worst case for paths.</summary>
    internal sealed class MadeUpSource : IVolumeSource
    {
        private const int Cluster = 4096;
        private const int Record = 1024;
        private const int FirstFile = 32;
        private const long TableAt = 4;

        internal readonly Stopwatch Making = new Stopwatch();
        private readonly int records;
        private readonly bool chain;
        private readonly long tableClusters;
        private readonly long clusters;
        private readonly long bitmapAt;
        private readonly long bitmapClusters;
        private readonly byte[] one = new byte[Record];

        internal MadeUpSource(int records, bool chain)
        {
            this.records = records;
            this.chain = chain;
            tableClusters = ((long)records * Record + Cluster - 1) / Cluster;
            clusters = tableClusters * 40 + 100000;
            bitmapAt = TableAt + tableClusters;
            bitmapClusters = (clusters / 8 + Cluster) / Cluster;
        }

        public long Length
        {
            get { return clusters * Cluster + 512; }
        }

        public int SectorBytes
        {
            get { return 512; }
        }

        public void Read(long offset, byte[] buffer, int index, int count)
        {
            FileSource.CheckRange(offset, count, 512, Length);
            Making.Start();
            Array.Clear(buffer, index, count);
            long end = offset + count;
            if (offset == 0) Boot(buffer, index);
            long table = TableAt * Cluster;
            for (long at = Math.Max(offset, table); at < Math.Min(end, table + (long)records * Record);)
            {
                long record = (at - table) / Record;
                int inside = (int)((at - table) % Record);
                int take = (int)Math.Min(Record - inside, end - at);
                Make((int)record);
                Buffer.BlockCopy(one, inside, buffer, index + (int)(at - offset), take);
                at += take;
            }
            Making.Stop();
        }

        private static void Put(byte[] b, int at, long value, int width)
        {
            for (int i = 0; i < width; i++) b[at + i] = (byte)(value >> (i * 8));
        }

        private void Boot(byte[] b, int at)
        {
            Encoding.ASCII.GetBytes("NTFS    ", 0, 8, b, at + 3);
            Put(b, at + 0x0B, 512, 2);
            Put(b, at + 0x0D, 8, 1);
            Put(b, at + 0x28, clusters * 8, 8);
            Put(b, at + 0x30, TableAt, 8);
            Put(b, at + 0x38, 1, 8);
            Put(b, at + 0x40, 0xF6, 1);
        }

        private static bool IsFolder(int record)
        {
            return record >= FirstFile && record % 8 == 0;
        }

        private bool IsExtension(int record)
        {
            return record > FirstFile && record < records && !IsFolder(record) && record % 100 == 1;
        }

        private int ParentOf(int record)
        {
            int folder = record % 8 != 0 ? record / 8 * 8 : chain ? record - 8 : record / 64 * 8;
            return folder < FirstFile ? 5 : folder;
        }

        private void Make(int record)
        {
            byte[] b = one;
            Array.Clear(b, 0, Record);
            Put(b, 0, 0x454C4946, 4);
            Put(b, 4, 0x30, 2);
            Put(b, 6, 3, 2);
            Put(b, 0x10, record < 16 && record > 0 ? record : 1, 2);
            Put(b, 0x14, 0x38, 2);
            Put(b, 0x30, 1, 2);
            int at = 0x38;
            bool folder = record == 5 || record == 11 || IsFolder(record);
            bool extension = IsExtension(record);
            bool free = record > FirstFile && !folder && !extension && record % 10 == 9;
            Put(b, 0x16, (free || record > 11 && record < FirstFile ? 0 : 1) | (folder ? 2 : 0), 2);
            if (extension)
            {
                Put(b, 0x20, record - 1 + (1L << 48), 8);
                at = Runs(b, at, 0x80, null, 2000 + record, 3, 100);
            }
            else
            {
                at = Info(b, at);
                if (IsExtension(record + 1)) at = List(b, at, record + 1);
                if (record == 0)
                {
                    at = Name(b, at, 5, "$MFT");
                    at = Stream(b, at, 0x80, null, TableAt, tableClusters, (long)records * Record);
                }
                else if (record == 6)
                {
                    at = Name(b, at, 5, "$Bitmap");
                    at = Stream(b, at, 0x80, null, bitmapAt, bitmapClusters, bitmapClusters * Cluster);
                }
                else if (record >= FirstFile)
                {
                    at = Name(b, at, ParentOf(record), folder ? "Folder numer " + record : "plik z nazwą " + record * 7919L % 1000003 + ".dll");
                    if (!folder && chain) at = Name(b, at, ParentOf(record), "plik z nazwa " + record * 7919L % 1000003 + ".dll");
                    else if (!folder && record % 10 == 3) at = Name(b, at, ParentOf(record / 2), "druga nazwa pliku " + record);
                    if (folder) at = Runs(b, at, 0xA0, "$I30", 5000 + record, 1, 0);
                    else if (record % 3 != 0) at = Runs(b, at, 0x80, null, 1000 + record, 1 + record % 4, 0);
                }
            }
            Put(b, at, 0xFFFFFFFF, 4);
            Put(b, 0x18, at + 8, 4);
            Put(b, 0x1C, Record, 4);
            for (int i = 1; i <= 2; i++)
            {
                b[0x30 + i * 2] = b[i * 512 - 2];
                b[0x31 + i * 2] = b[i * 512 - 1];
                Put(b, i * 512 - 2, 1, 2);
            }
        }

        private static int Info(byte[] b, int at)
        {
            Put(b, at, 0x10, 4);
            Put(b, at + 4, 0x60, 4);
            Put(b, at + 0x10, 0x48, 4);
            Put(b, at + 0x14, 0x18, 2);
            for (int i = 0; i < 4; i++) Put(b, at + 0x18 + i * 8, 133000000000000000, 8);
            Put(b, at + 0x38, 0x20, 4);
            return at + 0x60;
        }

        /// <summary>The list of attributes of a file whose main stream goes on in another record.</summary>
        private static int List(byte[] b, int at, int other)
        {
            Put(b, at, 0x20, 4);
            Put(b, at + 4, 0x38, 4);
            Put(b, at + 0x10, 0x20, 4);
            Put(b, at + 0x14, 0x18, 2);
            Put(b, at + 0x18, 0x80, 4);
            Put(b, at + 0x1C, 0x20, 2);
            Put(b, at + 0x20, 100, 8);
            Put(b, at + 0x28, other + (1L << 48), 8);
            return at + 0x38;
        }

        private static int Name(byte[] b, int at, int parent, string name)
        {
            int value = 0x42 + name.Length * 2;
            int length = (0x18 + value + 7) & ~7;
            Put(b, at, 0x30, 4);
            Put(b, at + 4, length, 4);
            Put(b, at + 0x10, value, 4);
            Put(b, at + 0x14, 0x18, 2);
            Put(b, at + 0x18, parent + ((parent == 5 ? 5L : 1L) << 48), 8);
            b[at + 0x58] = (byte)name.Length;
            b[at + 0x59] = 1;
            Encoding.Unicode.GetBytes(name, 0, name.Length, b, at + 0x5A);
            return at + length;
        }

        private static int Stream(byte[] b, int at, int type, string name, long lcn, long length, long size)
        {
            Head(b, at, type, name, 0x50 + 8, 0, size);
            int runs = at + 0x48;
            b[runs] = 0x44;
            Put(b, runs + 1, length, 4);
            Put(b, runs + 5, lcn, 4);
            return at + 0x58;
        }

        private static int Runs(byte[] b, int at, int type, string name, int lcn, int count, long lowest)
        {
            Head(b, at, type, name, 0x68, lowest, count * 2L * Cluster);
            for (int i = 0; i < count; i++)
            {
                int run = at + 0x48 + i * 5;
                b[run] = 0x31;
                b[run + 1] = 2;
                Put(b, run + 2, i == 0 ? lcn : 7, 3);
            }
            return at + 0x68;
        }

        private static void Head(byte[] b, int at, int type, string name, int length, long lowest, long size)
        {
            Put(b, at, type, 4);
            Put(b, at + 4, length, 4);
            b[at + 8] = 1;
            Put(b, at + 10, 0x40, 2);
            Put(b, at + 0x10, lowest, 8);
            Put(b, at + 0x20, 0x48, 2);
            Put(b, at + 0x30, size, 8);
            Put(b, at + 0x38, size, 8);
            if (name == null) return;
            b[at + 9] = (byte)name.Length;
            Encoding.Unicode.GetBytes(name, 0, name.Length, b, at + 0x40);
        }
    }
}
