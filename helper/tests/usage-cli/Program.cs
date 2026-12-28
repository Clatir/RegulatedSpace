// usage-cli pf|vdf <file>…: one line of JSON per file.
using System;
using System.Collections.Generic;
using System.IO;
using System.Text;
using System.Text.Json;

namespace RegulatedSpace.UsageCli
{
    static class Program
    {
        static int Main(string[] args)
        {
            Dictionary<string, string> letters = new Dictionary<string, string>(StringComparer.OrdinalIgnoreCase);
            letters["9a8b7c6d"] = "C:";
            for (int i = 1; i < args.Length; i++)
            {
                object r;
                if (args[0] == "pf")
                {
                    PrefetchFile p = PrefetchFile.Parse(File.ReadAllBytes(args[i]));
                    r = p == null ? null : new { name = p.Name, path = p.Path, lastRun = p.LastRun, program = p.PathWith(letters) };
                }
                else
                {
                    try { r = VdfFile.Parse(File.ReadAllText(args[i], Encoding.UTF8)); }
                    catch (IOException e) { r = e.Message; }
                }
                Console.WriteLine(JsonSerializer.Serialize(r));
            }
            return 0;
        }
    }
}
