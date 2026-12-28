// The race the guard of paths exists for, run by tests/windows/helper.spec.ts in a test build: while the path is being
// checked, another thread keeps swapping a folder on it for a junction to a foreign one. The other cases go through the
// service itself (guard.check); this one needs thousands of tries a second.
#if RS_TEST
using System;
using System.IO;
using System.Text;
using System.Threading;

namespace RegulatedSpace
{
    public static class GuardSelfTest
    {
        const int Tries = 20000;

        /// <summary>
        /// `dir` holds `folder\file.txt` (ours), the junction `link` to a folder with a `file.txt` of its own. Every pass of the
        /// guard has to be our file; a plain open by path, tried beside it, has to be fooled, or the race did not happen.
        /// </summary>
        public static int Run(string dir)
        {
            StreamWriter say = new StreamWriter(Console.OpenStandardOutput(), new UTF8Encoding(false));
            say.AutoFlush = true;
            string folder = dir + "\\folder", link = dir + "\\link", aside = dir + "\\aside", file = folder + "\\file.txt";
            PathGuard guard = new PathGuard(null, dir);
            string ours;
            using (GuardedPath g = guard.Open(file, 0)) ours = g.FileId;
            string text = File.ReadAllText(file);

            bool stop = false;
            int swaps = 0;
            Thread swapper = new Thread(delegate()
            {
                while (!Volatile.Read(ref stop))
                {
                    if (!Move(folder, aside)) continue;
                    if (Move(link, folder)) { swaps++; Thread.SpinWait(200); while (!Move(folder, link)) { } }
                    while (!Move(aside, folder)) { }
                }
            });
            swapper.Start();
            int passed = 0, refused = 0, fooled = 0, plain = 0;
            for (int i = 0; i < Tries; i++)
            {
                try { using (GuardedPath g = guard.Open(file, 0)) if (g.FileId == ours) passed++; else fooled++; }
                catch (Refusal) { refused++; }
                try { if (File.ReadAllText(file) != text) plain++; }
                catch (IOException) { }
                catch (UnauthorizedAccessException) { }
            }
            Volatile.Write(ref stop, true);
            swapper.Join();
            say.WriteLine(Json.Write(new JObj().Set("swaps", swaps).Set("passed", passed).Set("refused", refused).Set("fooled", fooled).Set("plainFooled", plain)));
            return fooled == 0 && passed > 0 && refused > 0 && plain > 0 ? 0 : 1;
        }

        static bool Move(string from, string to)
        {
            return Native.MoveFileEx(from, to, 0);
        }
    }
}
#endif
