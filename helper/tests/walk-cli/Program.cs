// Reads made-up folders from stdin and writes the scan of them: tests/ntfs/walk.test.ts.
//   D|path[|id[|created]]   an empty folder     E|path|reason|times   listing it fails, `times` times (0 = always)
//   L|path|target|id        a folder that shows what the target holds: a link the server follows by itself
//   F|path|alloc|size|attributes(hex)|tag(hex)|id[|upper half of a 128-bit id]
//   N|path[|check]   what the quarantine of network disks counts there, on stdout: files|bytes|stamp|content, or code|sentence
using System;
using System.Collections.Generic;
using System.Globalization;
using System.IO;
using RegulatedSpace.Files;
using RegulatedSpace.Walk;

namespace RegulatedSpace.WalkCli
{
    sealed class Made : IFolderReader
    {
        public readonly Dictionary<string, List<FolderEntry>> Folders = new Dictionary<string, List<FolderEntry>>();
        public readonly Dictionary<string, string> Fail = new Dictionary<string, string>();
        public readonly Dictionary<string, int> Times = new Dictionary<string, int>();
        public readonly Dictionary<string, string> Links = new Dictionary<string, string>();

        /// <summary>A server gives up on a path with too many links in it, as Linux does.</summary>
        string Follow(string path)
        {
            for (int hops = 0; ; hops++)
            {
                string link = null;
                foreach (string l in Links.Keys) if (path.StartsWith(l, StringComparison.Ordinal)) link = l;
                if (link == null) return path;
                if (hops == 12) throw new FolderException("changed", "za dużo dowiązań");
                path = Links[link] + path.Substring(link.Length);
            }
        }

        public void Read(string path, List<FolderEntry> into)
        {
            lock (Folders)
            {
                path = Follow(path);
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
            List<string[]> asked = new List<string[]>();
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
                if (p[0] == "N") { asked.Add(p); continue; }
                int cut = p[1].LastIndexOf('\\');
                FolderEntry e = new FolderEntry();
                e.Name = p[1].Substring(cut + 1);
                e.Modified = 133000000000000000L;
                e.Attributes = 0x10;
                if (p[0] == "D")
                {
                    made.Folders[root + p[1] + "\\"] = new List<FolderEntry>();
                    if (p.Length > 2) e.FileId = ulong.Parse(p[2], CultureInfo.InvariantCulture);
                    if (p.Length > 3) e.Created = long.Parse(p[3], CultureInfo.InvariantCulture);
                    if (p.Length > 4) e.Modified = long.Parse(p[4], CultureInfo.InvariantCulture);
                }
                else if (p[0] == "L")
                {
                    made.Links[root + p[1] + "\\"] = root + (p[2].Length > 0 ? p[2] + "\\" : "");
                    e.FileId = ulong.Parse(p[3], CultureInfo.InvariantCulture);
                }
                else
                {
                    e.Alloc = long.Parse(p[2], CultureInfo.InvariantCulture);
                    e.Size = long.Parse(p[3], CultureInfo.InvariantCulture);
                    e.Attributes = uint.Parse(p[4], NumberStyles.HexNumber, CultureInfo.InvariantCulture);
                    e.ReparseTag = uint.Parse(p[5], NumberStyles.HexNumber, CultureInfo.InvariantCulture);
                    e.FileId = ulong.Parse(p[6], CultureInfo.InvariantCulture);
                    if (p.Length > 7) { e.FileIdHigh = ulong.Parse(p[7], CultureInfo.InvariantCulture); e.WideId = true; }
                }
                made.Folders[root + p[1].Substring(0, cut + 1)].Add(e);
            }
            WalkFacts f = new WalkFacts { Letter = "N", Path = root, Label = "Dane \"wspólne\"", Fs = args[1], Serial = "1-2", Kind = "network", ClusterBytes = 4096, TotalBytes = 1L << 40, UsedBefore = 5, StartedAtMs = 1000, LastAccess = -1 };
            using (FileStream s = File.Create(args[0]))
                WalkScan.Run(made, f, delegate { return new WalkAfter { UsedAfter = 7, FreeAfter = 8, FinishedAtMs = 2000 }; }, s, delegate { }, delegate { return false; }, 4, 1);
            foreach (string[] q in asked) Console.WriteLine(Counted(made, args[1], q[1], q.Length > 2));
            return 0;
        }

        static string Counted(Made made, string fs, string path, bool check)
        {
            List<FolderEntry> above = new List<FolderEntry>();
            FolderEntry top = new FolderEntry();
            string folder = "N:\\";
            foreach (string name in path.Split('\\'))
            {
                if (folder.Length > 3) above.Add(top);
                List<FolderEntry> list = new List<FolderEntry>();
                made.Read(folder, list);
                top = list.Find(delegate(FolderEntry e) { return e.Name == name; });
                folder += name + "\\";
            }
            try
            {
                NetContent c = NetContent.Count(made, fs, top, "N:\\" + path, above, check ? QuarantineRules.InsideReason : (Func<string, bool, uint, uint, string>)null);
                return c.Files + "|" + c.Bytes + "|" + c.Stamp + "|" + c.Content;
            }
            catch (Refusal e) { return e.Code + "|" + e.Message; }
        }
    }
}
