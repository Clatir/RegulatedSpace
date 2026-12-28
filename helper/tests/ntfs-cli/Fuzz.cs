using System;
using System.Collections.Generic;
using System.IO;
using RegulatedSpace.Ntfs;

namespace RegulatedSpace.NtfsCli
{
    /// <summary>Damages a copy of an image in memory, thousands of times with a fixed seed, and scans every version. The engine may
    /// refuse with its own error; it must not crash, hang, take the memory or give a result that breaks the contract.</summary>
    internal static class Fuzz
    {
        private const long LimitMs = 20000;
        private const long LimitBytes = 200L << 20;

        private sealed class MemorySource : IVolumeSource
        {
            internal byte[] Data;

            public long Length
            {
                get { return Data.Length; }
            }

            public int SectorBytes
            {
                get { return 512; }
            }

            public void Read(long offset, byte[] buffer, int index, int count)
            {
                FileSource.CheckRange(offset, count, 512, Data.Length);
                Buffer.BlockCopy(Data, (int)offset, buffer, index, count);
            }
        }

        private static readonly ulong[] Extremes =
        {
            0, 1, 2, 7, 8, 16, 24, 0x3F, 0x40, 0x7F, 0x80, 0xFF, 0x100, 0x1FE, 0x200, 0x3F8, 0x400, 0x7FFF, 0x8000, 0xFFFF, 0x10000,
            0x7FFFFFFF, 0x80000000, 0xFFFFFFFF, 0x100000000, 0x7FFFFFFFFFFF, 0xFFFFFFFFFFFF, 0x7FFFFFFFFFFFFFFF, 0x8000000000000000, 0xFFFFFFFFFFFFFFFF
        };

        internal static int Run(string image, Dictionary<string, string> options)
        {
            int seed = (int)Program.Number(options, "--seed", 1);
            int rounds = (int)Program.Number(options, "--rounds", 1000);
            int only = (int)Program.Number(options, "--only", -1);
            byte[] healthy = File.ReadAllBytes(image);
            List<int> places = Places(healthy);
            MemorySource source = new MemorySource();
            source.Data = new byte[healthy.Length];
            Buffer.BlockCopy(healthy, 0, source.Data, 0, healthy.Length);
            int refused = 0, damaged = 0, failures = 0;
            long slowest = 0, largest = 0;
            for (int round = 0; round < rounds; round++)
            {
                if (only >= 0 && round != only) continue;
                List<int> dirty = Damage(source.Data, places, new Random(seed * 1000003 + round));
                long before = GC.GetAllocatedBytesForCurrentThread();
                Watch watch = new Watch();
                watch.LimitMs = LimitMs;
                string problem = null;
                using (MemoryStream output = new MemoryStream())
                {
                    try
                    {
                        NtfsScan.Run(source, Program.Facts(-1), delegate { return null; }, output, watch);
                        problem = ResultCheck.Problem(output);
                        if (Contains(output, "\"reason\":\"damaged\"")) damaged++;
                    }
                    catch (NtfsException e)
                    {
                        refused++;
                        if (e.InnerException != null) problem = e.ToString();
                    }
                    catch (OperationCanceledException)
                    {
                        problem = "dłużej niż " + LimitMs + " ms";
                    }
                    catch (Exception e)
                    {
                        problem = e.ToString();
                    }
                }
                long bytes = GC.GetAllocatedBytesForCurrentThread() - before;
                largest = Math.Max(largest, bytes);
                slowest = Math.Max(slowest, watch.ElapsedMs);
                if (problem == null && bytes > LimitBytes) problem = "pamięć: " + (bytes >> 20) + " MB";
                if (problem != null)
                {
                    failures++;
                    if (failures <= 10) Console.WriteLine("BŁĄD ziarno " + seed + " runda " + round + ": " + problem);
                }
                foreach (int sector in dirty) Buffer.BlockCopy(healthy, sector * 512, source.Data, sector * 512, 512);
            }
            Console.WriteLine("rundy " + rounds + ", odmowy " + refused + ", z uszkodzeniami " + damaged + ", błędy " + failures
                + ", najdłużej " + slowest + " ms, najwięcej pamięci " + (largest >> 20) + " MB");
            return failures == 0 ? 0 : 5;
        }

        private static bool Contains(MemoryStream output, string text)
        {
            int header = BitConverter.ToInt32(output.GetBuffer(), 8);
            return System.Text.Encoding.ASCII.GetString(output.GetBuffer(), 24, header).Contains(text);
        }

        /// <summary>Where the records in use lie; the image is healthy here, so its own map can be trusted.</summary>
        private static List<int> Places(byte[] image)
        {
            MemorySource source = new MemorySource();
            source.Data = image;
            VolumeReader volume = new VolumeReader(source);
            BootSector boot = new BootSector(volume);
            List<int> places = new List<int>();
            for (int at = 0; at + boot.RecordBytes <= image.Length; at += Math.Min(boot.RecordBytes, boot.ClusterBytes))
            {
                if (Bytes.U32(image, at) == 0x454C4946 && (Bytes.U16(image, at + 0x16) & 1) != 0) places.Add(at);
            }
            return places;
        }

        private static List<int> Damage(byte[] data, List<int> places, Random random)
        {
            List<int> dirty = new List<int>();
            int changes = 1 + random.Next(random.Next(4) == 0 ? 40 : 6);
            for (int i = 0; i < changes; i++)
            {
                // The first records decide about everything else, so they are damaged more often than their number says.
                int record = places[random.Next(random.Next(3) == 0 ? Math.Min(places.Count, 24) : places.Count)];
                switch (random.Next(12))
                {
                    case 0:
                        Put(data, record + random.Next(1024), 1, (ulong)random.Next(256), dirty);
                        break;
                    case 1:
                    case 2:
                        int width = 1 << random.Next(4);
                        Put(data, record + random.Next(1024 / width) * width, width, Extreme(random), dirty);
                        break;
                    case 3:
                        Put(data, record + random.Next(0x38), 1 << random.Next(4), Extreme(random), dirty);
                        break;
                    case 4:
                    case 5:
                    case 6:
                        DamageAttribute(data, record, random, dirty);
                        break;
                    case 7:
                        // A folder under any other folder: circles, orphans, chains.
                        MoveName(data, record, places[random.Next(places.Count)], random, dirty);
                        break;
                    case 8:
                        int from = places[random.Next(places.Count)];
                        Touch(record, 1024, dirty);
                        Buffer.BlockCopy(data, from, data, record, 1024);
                        break;
                    case 9:
                        Touch(record, 1024, dirty);
                        for (int at = random.Next(1024), end = at + random.Next(1024 - at); at < end; at++) data[record + at] = (byte)random.Next(256);
                        break;
                    case 10:
                        if (random.Next(4) == 0) Put(data, 0x0B + random.Next(0x45), 1 << random.Next(4), Extreme(random), dirty);
                        break;
                    default:
                        Put(data, random.Next(data.Length / 8) * 8, 8, Extreme(random), dirty);
                        break;
                }
            }
            return dirty;
        }

        private static ulong Extreme(Random random)
        {
            ulong value = Extremes[random.Next(Extremes.Length)];
            return random.Next(4) == 0 ? unchecked(value + (ulong)random.Next(16) - 8) : value;
        }

        private static void DamageAttribute(byte[] data, int record, Random random, List<int> dirty)
        {
            int at = record + Bytes.U16(data, record + 0x14);
            for (int skip = random.Next(6); skip > 0 && at + 8 < record + 1024; skip--)
            {
                uint length = Bytes.U32(data, at + 4);
                if (length == 0 || length > 1024) break;
                at += (int)length;
            }
            if (at + 0x48 >= record + 1024) return;
            switch (random.Next(5))
            {
                case 0:
                    Put(data, at + 4, 4, Extreme(random), dirty);
                    break;
                case 1:
                    Put(data, at + random.Next(0x40), 1 << random.Next(4), Extreme(random), dirty);
                    break;
                case 2:
                    // The kind of the attribute: a list of attributes out of anything, two indexes, a second main stream.
                    Put(data, at, 4, (ulong)(random.Next(17) << 4), dirty);
                    break;
                case 3:
                    Put(data, at + 8, 1, (ulong)random.Next(2), dirty);
                    break;
                default:
                    for (int i = 0; i < 8; i++) Put(data, at + 0x40 + i, 1, (ulong)random.Next(256), dirty);
                    break;
            }
        }

        private static void MoveName(byte[] data, int record, int parent, Random random, List<int> dirty)
        {
            int at = record + Bytes.U16(data, record + 0x14);
            while (at + 0x60 < record + 1024)
            {
                uint type = Bytes.U32(data, at), length = Bytes.U32(data, at + 4);
                if (type == 0x30)
                {
                    ulong number = Bytes.U32(data, parent + 0x2C);
                    Put(data, at + Bytes.U16(data, at + 0x14), 8, number | (ulong)Bytes.U16(data, parent + 0x10) << 48, dirty);
                    if (random.Next(2) == 0) Put(data, parent + 0x16, 2, 3, dirty);
                    return;
                }
                if (type == 0xFFFFFFFF || length == 0 || length > 1024) return;
                at += (int)length;
            }
        }

        private static void Put(byte[] data, int at, int width, ulong value, List<int> dirty)
        {
            if (at < 0 || at + width > data.Length) return;
            Touch(at, width, dirty);
            for (int i = 0; i < width; i++) data[at + i] = (byte)(value >> (i * 8));
        }

        private static void Touch(int at, int width, List<int> dirty)
        {
            for (int sector = at / 512; sector <= (at + width - 1) / 512; sector++) dirty.Add(sector);
        }
    }
}
