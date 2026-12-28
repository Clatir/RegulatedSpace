// Reads made-up folders from stdin and writes the scan of them: tests/ntfs/walk.test.ts.
//   D|path          an empty folder            E|path|reason|times   listing it fails, `times` times (0 = always)
//   F|path|alloc|size|attributes(hex)|tag(hex)|id
using System;
using System.Collections.Generic;
using System.Globalization;
using System.IO;
using RegulatedSpace.Walk;

namespace RegulatedSpace.WalkCli
{
    sealed class Made : IFolderReader
    {
        public readonly Dictionary<string, List<FolderEntry>> Folders = new Dictionary<string, List<FolderEntry>>();
        public readonly Dictionary<string, string> Fail = new Dictionary<string, string>();
        public readonly Dictionary<string, int> Times = new Dictionary<string, int>();

        public void Read(string path, List<FolderEntry> into)
        {
            lock (Folders)
            {
                string why;
                if (Fail.TryGetValue(path, out why))
                {
                    int left = Times[path];
                    if (left != 1)
                    {
                        if (left > 1) Times[path] = left - 1;
                        throw new FolderException(why, "powód");
                    }
                }
                List<FolderEntry> list;
                if (!Folders.TryGetValue(path, out list)) throw new FolderException("changed", "nie ma");
                into.AddRange(list);
            }
        }
    }

    static class Program
    {
        static int Main(string[] args)
        {
            Made made = new Made();
            const string root = "N:\\";
            made.Folders[root] = new List<FolderEntry>();
            string line;
            while ((line = Console.ReadLine()) != null)
            {
                string[] p = line.Split('|');
                if (p[0] == "E")
                {
                    made.Fail[root + p[1]] = p[2];
                    int times = int.Parse(p[3], CultureInfo.InvariantCulture);
                    made.Times[root + p[1]] = times == 0 ? 0 : times + 1;
                    continue;
                }
                int cut = p[1].LastIndexOf('\\');
                FolderEntry e = new FolderEntry();
                e.Name = p[1].Substring(cut + 1);
                e.Modified = 133000000000000000L;
                e.Attributes = 0x10;
                if (p[0] == "D") made.Folders[root + p[1] + "\\"] = new List<FolderEntry>();
                else
                {
                    e.Alloc = long.Parse(p[2], CultureInfo.InvariantCulture);
                    e.Size = long.Parse(p[3], CultureInfo.InvariantCulture);
                    e.Attributes = uint.Parse(p[4], NumberStyles.HexNumber, CultureInfo.InvariantCulture);
                    e.ReparseTag = uint.Parse(p[5], NumberStyles.HexNumber, CultureInfo.InvariantCulture);
                    e.FileId = ulong.Parse(p[6], CultureInfo.InvariantCulture);
                }
                made.Folders[root + p[1].Substring(0, cut + 1)].Add(e);
            }
            WalkFacts f = new WalkFacts { Letter = "N", Path = root, Label = "Dane \"wspólne\"", Fs = args[1], Serial = "1-2", Kind = "network", ClusterBytes = 4096, TotalBytes = 1L << 40, UsedBefore = 5, StartedAtMs = 1000, LastAccess = -1 };
            using (FileStream s = File.Create(args[0]))
                WalkScan.Run(made, f, delegate { return new WalkAfter { UsedAfter = 7, FreeAfter = 8, FinishedAtMs = 2000 }; }, s, delegate { }, delegate { return false; }, 4, 1);
            return 0;
        }
    }
}
