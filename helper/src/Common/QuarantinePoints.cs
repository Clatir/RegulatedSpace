// The moments between two writes, by name. In a test build a file in the data folder can stop the program at one of them for
// good (as a cut of power would) or for a while (so that the test can swap a folder); in the program itself they are nothing.
using System;
using System.Collections.Generic;
using System.Diagnostics;
using System.IO;
using System.Runtime.InteropServices;
using System.Threading;

namespace RegulatedSpace
{
    public static class QuarantinePoints
    {
#if RS_TEST
        [DllImport("kernel32.dll")] static extern bool TerminateProcess(IntPtr process, uint code);

        /// <summary>Several things may be on their way at once.</summary>
        static readonly object Gate = new object();
        static int left;
        static string pauseAt, failAt, endAt;
        static int pauseMs, pauseAfter, passes, times, code;
        static bool full, odd, held;

        static string File_ { get { return Places.Data + "\\test-point.json"; } }
#endif

        /// <summary>
        /// An operation begins: reads what the test wants of it. {"crash": 5} = end at the fifth point, {"crash": "put.moved"} = at that one,
        /// {"pause": "put.checked", "ms": 2000} ("after": 9 = the tenth time it comes there; "held": true = until the test takes the file „.here” away, and
        /// the program ends when that takes longer than "ms"), {"fail": "back.check", "passes": 1} = as if the disk could not be read there, the second time
        /// ("times": 5 = and the four after it; "code": 1117 = with this error of Windows; "full": true = as if the disk had no room left; "odd": true = a mistake of the program that nobody expects).
        /// </summary>
        [Conditional("RS_TEST")]
        public static void Begin()
        {
#if RS_TEST
            left = 0;
            pauseAt = failAt = endAt = null;
            if (!File.Exists(File_)) return;
            Dictionary<string, object> o = Json.ParseObject(File.ReadAllText(File_));
            left = (int)Json.Long(o, "crash", 0);
            endAt = Json.Str(o, "crash");
            pauseAt = Json.Str(o, "pause");
            pauseMs = (int)Json.Long(o, "ms", 0);
            pauseAfter = (int)Json.Long(o, "after", 0);
            failAt = Json.Str(o, "fail");
            passes = (int)Json.Long(o, "passes", 0);
            times = (int)Json.Long(o, "times", 1);
            code = (int)Json.Long(o, "code", 0);
            full = Json.Bool(o, "full", false);
            odd = Json.Bool(o, "odd", false);
            held = Json.Bool(o, "held", false);
#endif
        }

        /// <summary>How many places of the quarantine were opened and for what, a line each time; only when the test has made the file for it.</summary>
        [Conditional("RS_TEST")]
        public static void Opened(string what, int places)
        {
#if RS_TEST
            lock (Gate) if (File.Exists(File_ + ".opened")) File.AppendAllText(File_ + ".opened", what + " " + places + "\n");
#endif
        }

        /// <summary>Not a moment between two writes, so nothing ends here and it is not counted: only „fail” is meant for it, as an answer of another server.</summary>
        [Conditional("RS_TEST")]
        public static void Asked(string point)
        {
#if RS_TEST
            if (Fails(point)) throw Failure("odpowiedź zmieniona przez test");
#endif
        }

#if RS_TEST
        static bool Fails(string point) { lock (Gate) return failAt == point && passes-- <= 0 && times-- > 0; }

        static Exception Failure(string why)
        {
            if (odd) return new InvalidOperationException("nieprzewidziany błąd z testu");
            if (full) return new IOException("brak miejsca z testu", unchecked((int)0x80070070));
            return code == 0 ? new IOException(why) : new IOException(why, unchecked((int)0x80070000) | code);
        }
#endif

        [Conditional("RS_TEST")]
        public static void At(string point)
        {
#if RS_TEST
            lock (Gate) if (endAt == point || (left > 0 && --left == 0)) TerminateProcess(Native.GetCurrentProcess(), 99);
            if (Fails(point)) throw Failure("odczyt przerwany przez test");
            lock (Gate)
            {
                if (pauseAt != point || pauseAfter-- > 0) return;
                pauseAt = null;
            }
            // Says that it waits here, so that the test does not have to guess the moment.
            File.WriteAllText(File_ + ".here", point);
            if (!held) { Thread.Sleep(pauseMs); return; }
            for (Stopwatch since = Stopwatch.StartNew(); File.Exists(File_ + ".here"); Thread.Sleep(5))
                if (since.ElapsedMilliseconds > pauseMs) TerminateProcess(Native.GetCurrentProcess(), 98);
#endif
        }
    }
}
