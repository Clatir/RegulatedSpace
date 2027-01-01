using System;
using System.Collections.Generic;
using System.Globalization;
using System.IO;
using RegulatedSpace.Ntfs;

namespace RegulatedSpace.NtfsCli
{
    internal static class Program
    {
        private const string Usage =
            "ntfs-cli scan <obraz> <wynik.rss> [--used N --free N [--reserved N] [--before N]] [--sector N] [--fail OD-DO] [--first [ODCZYT-ODCZYT@|CZASms@]GDZIE:BAJTY,...] [--cancel N] [--settle MS] [--live OBRAZ [--then OBRAZ] [--answers N]] [--room BAJTY]\n" +
            "ntfs-cli bench [<obraz>] [--records N] [--chain 1] [--out <wynik.rss>]\n" +
            "ntfs-cli fuzz <obraz> [--seed N] [--rounds N] [--only RUNDA]\n" +
            "ntfs-cli hand";

        private static int Main(string[] args)
        {
            try
            {
                if (args.Length >= 3 && args[0] == "scan") return Scan(args[1], args[2], Options(args, 3));
                if (args.Length >= 1 && args[0] == "bench")
                {
                    bool image = args.Length > 1 && !args[1].StartsWith("--", StringComparison.Ordinal);
                    return Bench.Run(image ? args[1] : null, Options(args, image ? 2 : 1));
                }
                if (args.Length == 1 && args[0] == "hand") return Hand();
                if (args.Length >= 2 && args[0] == "fuzz") return Fuzz.Run(args[1], Options(args, 2));
            }
            catch (IOException e)
            {
                // A crash inside the engine hides behind the described error; here it has to show.
                Console.Error.WriteLine(e.InnerException == null ? e.GetType().Name + ": " + e.Message : e.ToString());
                return e.InnerException == null ? 1 : 3;
            }
            catch (OperationCanceledException)
            {
                Console.Error.WriteLine("Przerwano");
                return 4;
            }
            Console.Error.WriteLine(Usage);
            return 2;
        }

        /// <summary>The priority one of the threads that put the result together has while it works.</summary>
        private static int Hand()
        {
            System.Threading.Thread t = ScanWriter.Hand(delegate { Console.WriteLine(System.Threading.Thread.CurrentThread.Priority); });
            t.Start();
            t.Join();
            return 0;
        }

        private static Dictionary<string, string> Options(string[] args, int from)
        {
            Dictionary<string, string> options = new Dictionary<string, string>();
            for (int i = from; i + 1 < args.Length; i += 2) options[args[i]] = args[i + 1];
            return options;
        }

        internal static long Number(Dictionary<string, string> options, string name, long otherwise)
        {
            string text;
            return options.TryGetValue(name, out text) ? long.Parse(text, CultureInfo.InvariantCulture) : otherwise;
        }

        internal static ScanFacts Facts(long usedBefore)
        {
            ScanFacts facts = new ScanFacts();
            facts.Letter = "T";
            facts.Path = "T:\\";
            facts.Label = "Test";
            facts.Kind = "internal";
            facts.UsedBefore = usedBefore;
            facts.StartedAtMs = (DateTime.UtcNow.Ticks - 621355968000000000) / 10000;
            facts.LastAccess = -1;
            // An image does not change by itself.
            facts.SettleMs = 0;
            return facts;
        }

        private static int Scan(string image, string result, Dictionary<string, string> options)
        {
            long used = Number(options, "--used", -1);
            long free = Number(options, "--free", -1);
            long reserved = Number(options, "--reserved", -1);
            string live, then;
            options.TryGetValue("--then", out then);
            using (FileSource source = options.TryGetValue("--live", out live) ? new LiveSource(image, live, then, Number(options, "--answers", long.MaxValue)) : new FileSource(image, (int)Number(options, "--sector", 512)))
            {
                string fail;
                if (options.TryGetValue("--fail", out fail))
                {
                    string[] range = fail.Split('-');
                    source.FailFrom = long.Parse(range[0], CultureInfo.InvariantCulture);
                    source.FailTo = long.Parse(range[1], CultureInfo.InvariantCulture);
                }
                string first;
                if (options.TryGetValue("--first", out first))
                {
                    foreach (string change in first.Split(',')) source.Show(change);
                }
                using (FileStream output = new FileStream(result, FileMode.Create, FileAccess.Write))
                {
                    Watch watch = new Watch();
                    watch.QuestionsLeft = Number(options, "--cancel", long.MaxValue);
                    watch.Room = Number(options, "--room", long.MaxValue);
                    ScanFacts facts = Facts(Number(options, "--before", used));
                    facts.SettleMs = (int)Number(options, "--settle", 0);
                    NtfsScan.Run(source, facts, delegate
                    {
                        if (used < 0 && free < 0) return null;
                        WindowsAfter after = new WindowsAfter();
                        after.UsedAfter = used;
                        after.FreeAfter = free;
                        after.Reserved = reserved;
                        return after;
                    }, output, watch);
                    watch.Finish();
                    if (watch.Promised != output.Length) throw new InvalidOperationException("Wynik ma " + output.Length + " B, a miał mieć " + watch.Promised);
                    LiveSource asked = source as LiveSource;
                    Console.WriteLine(watch.Bar());
                    Console.WriteLine("z wyprzedzeniem: " + source.Used + ", na darmo: " + source.Wasted);
                    Console.WriteLine(watch.Summary() + (asked == null ? "" : ", odczyty " + asked.Reads + ", pytania " + asked.Questions));
                }
            }
            return 0;
        }
    }
}
