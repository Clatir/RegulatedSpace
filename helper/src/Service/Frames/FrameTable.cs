// The output of PresentMon, a table in text: a header with the names of its columns, then one line per frame. Read by the
// names, because their order and number change from version to version.
using System;
using System.Collections.Generic;
using System.Globalization;
using System.Text;

namespace RegulatedSpace
{
    public struct Frame
    {
        /// <summary>When it was handed over to be shown, in ticks of the performance counter.</summary>
        public long At;
        public long Pid;
        /// <summary>ms since the program handed over the frame before.</summary>
        public double Between;
        /// <summary>ms it stayed on the screen; −1 = never shown.</summary>
        public double Shown;
    }

    public sealed class FrameTable
    {
        const double LongestMs = 24.0 * 3600 * 1000;

        readonly double ticksPerMs;
        int columns, pid = -1, at = -1, busy = -1, between = -1, shown = -1;
        bool started;

        public FrameTable(long frequency) { ticksPerMs = frequency / 1000.0; }

        /// <summary>Set when the header lacks a column that is needed: its names, for the log.</summary>
        public string Missing { get; private set; }

        /// <summary>Everything that was neither the header nor a frame: messages of the program itself.</summary>
        public readonly List<string> Said = new List<string>();
        const int MostSaid = 20;

        void Say(string line)
        {
            if (Said.Count < MostSaid && line.Trim().Length > 0) Said.Add(line.Length > 300 ? line.Substring(0, 300) : line);
        }

        static int Named(string[] names, params string[] wanted)
        {
            foreach (string w in wanted)
                for (int i = 0; i < names.Length; i++)
                    if (string.Equals(names[i].Trim(), w, StringComparison.OrdinalIgnoreCase)) return i;
            return -1;
        }

        /// <summary>true = the line was a frame.</summary>
        public bool Read(string line, out Frame f)
        {
            f = new Frame();
            string[] cells = line.Split(',');
            if (!started)
            {
                if (Named(cells, "ProcessID") < 0) { Say(line); return false; }
                started = true;
                columns = cells.Length;
                pid = Named(cells, "ProcessID");
                at = Named(cells, "CPUStartQPC", "CPUStartTime", "TimeInQPC");
                busy = Named(cells, "MsCPUBusy", "CPUBusy");
                between = Named(cells, "MsBetweenPresents", "FrameTime");
                shown = Named(cells, "DisplayedTime", "MsBetweenDisplayChange");
                string lacks = (at < 0 ? " CPUStartQPC" : "") + (between < 0 ? " MsBetweenPresents" : "") + (shown < 0 ? " DisplayedTime" : "");
                if (lacks.Length > 0) Missing = "brak kolumn:" + lacks + " w nagłówku: " + line;
                return false;
            }
            if (Missing != null) return false;
            // The name of the program goes first and unquoted, so a comma in it moves everything after it.
            int moved = cells.Length - columns;
            if (moved < 0) { Say(line); return false; }
            long id, start;
            double b, s, work = 0;
            if (!long.TryParse(cells[pid + moved].Trim(), NumberStyles.None, CultureInfo.InvariantCulture, out id) || id <= 0 || id > uint.MaxValue ||
                !long.TryParse(cells[at + moved].Trim(), NumberStyles.None, CultureInfo.InvariantCulture, out start) || start <= 0 ||
                !Ms(cells[between + moved], out b)) { Say(line); return false; }
            if (busy >= 0 && Ms(cells[busy + moved], out work)) start += (long)(work * ticksPerMs);
            if (!Ms(cells[shown + moved], out s)) s = -1;
            f.At = start;
            f.Pid = id;
            f.Between = Math.Round(b, 2);
            f.Shown = s < 0 ? -1 : Math.Round(s, 2);
            return true;
        }

        /// <summary>„NA” = there is no such number.</summary>
        static bool Ms(string cell, out double value)
        {
            return double.TryParse(cell.Trim(), NumberStyles.Float, CultureInfo.InvariantCulture, out value) && value >= 0 && value <= LongestMs;
        }
    }

    /// <summary>
    /// Bytes of a pipe as lines. PresentMon writes UTF-16 or UTF-8, depending on where it writes to, and a chunk may end in the
    /// middle of a letter. A line too long to be a frame is dropped.
    /// </summary>
    public sealed class FrameText
    {
        const int LongestLine = 4096;

        Decoder decoder;
        readonly StringBuilder line = new StringBuilder();
        readonly char[] chars = new char[64 * 1024 + 2];
        byte[] early = new byte[0];
        bool tooLong;

        public List<string> Take(byte[] bytes, int count)
        {
            List<string> lines = new List<string>();
            int from = 0;
            if (decoder == null)
            {
                byte[] all = new byte[early.Length + count];
                Buffer.BlockCopy(early, 0, all, 0, early.Length);
                Buffer.BlockCopy(bytes, 0, all, early.Length, count);
                if (all.Length < 3) { early = all; return lines; }
                bool mark = all[0] == 0xFF && all[1] == 0xFE;
                decoder = mark || all[1] == 0 ? new UnicodeEncoding(false, false).GetDecoder() : new UTF8Encoding(false).GetDecoder();
                from = mark ? 2 : all[0] == 0xEF && all[1] == 0xBB && all[2] == 0xBF ? 3 : 0;
                bytes = all;
                count = all.Length;
            }
            while (from < count)
            {
                int part = Math.Min(count - from, 64 * 1024);
                int n = decoder.GetChars(bytes, from, part, chars, 0);
                from += part;
                for (int i = 0; i < n; i++)
                {
                    char c = chars[i];
                    // A second byte order mark comes when two outputs share the pipe.
                    if (c == '\uFEFF') continue;
                    if (c != '\n')
                    {
                        if (line.Length < LongestLine) line.Append(c);
                        else tooLong = true;
                        continue;
                    }
                    if (!tooLong) lines.Add(line.ToString().TrimEnd('\r'));
                    line.Length = 0;
                    tooLong = false;
                }
            }
            return lines;
        }
    }

    /// <summary>
    /// The last frames, each with a number of its own. The one who reads them says from which number on; one that reads too slowly
    /// loses the oldest and learns that it did, and the program that measures never waits for anybody.
    /// </summary>
    public sealed class FrameRing
    {
        readonly Frame[] kept;
        /// <summary>The number of the next frame that comes.</summary>
        long next;

        public FrameRing(int size) { kept = new Frame[size]; }

        public void Add(Frame f)
        {
            kept[next % kept.Length] = f;
            next++;
        }

        /// <summary>At most `most` frames from the number `from` on; `then` is where the next question begins.</summary>
        public List<object> From(long from, int most, out long then, out long lost)
        {
            long first = Math.Max(0, next - kept.Length);
            from = Math.Min(Math.Max(from, 0), next);
            lost = Math.Max(0, first - from);
            from = Math.Max(from, first);
            List<object> rows = new List<object>();
            for (; from < next && rows.Count < most; from++)
            {
                Frame f = kept[from % kept.Length];
                rows.Add(new object[] { f.At, f.Pid, f.Between, f.Shown });
            }
            then = from;
            return rows;
        }
    }
}
