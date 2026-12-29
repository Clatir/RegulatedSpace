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
        /// <summary>ms it stayed on the screen; −1 = never shown, −2 = Windows does not say here (ScreenProbe).</summary>
        public double Shown;
        /// <summary>Which of the places its program draws in; 0 = the first one seen, or the only one there is to know of.</summary>
        public int Place;
    }

    public sealed class FrameTable
    {
        const double LongestMs = 24.0 * 3600 * 1000;

        int columns, pid = -1, at = -1, between = -1, shown = -1, place = -1;
        bool started;
        /// <summary>The places of each program, by the addresses PresentMon writes.</summary>
        readonly Dictionary<long, List<string>> places = new Dictionary<long, List<string>>();

        /// <summary>Set when the header lacks a column that is needed: what it was, for the log.</summary>
        public string Missing { get; private set; }

        /// <summary>Everything that was neither the header nor a frame: messages of the program itself.</summary>
        public readonly List<string> Said = new List<string>();
        const int MostSaid = 20;

        void Say(string line)
        {
            if (Said.Count < MostSaid && line.Trim().Length > 0) Said.Add(line.Length > 300 ? line.Substring(0, 300) : line);
        }

        static int Named(string[] names, string wanted)
        {
            return Array.FindIndex(names, delegate(string n) { return string.Equals(n.Trim(), wanted, StringComparison.OrdinalIgnoreCase); });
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
                at = Named(cells, "TimeInQPC");
                between = Named(cells, "MsBetweenPresents");
                shown = Named(cells, "DisplayedTime");
                place = Named(cells, "SwapChainAddress");
                if (at < 0 || between < 0) Missing = "nieznany nagłówek: " + line;
                return false;
            }
            if (Missing != null) return false;
            // The name of the program goes first and unquoted, so a comma in it moves everything after it.
            int moved = cells.Length - columns;
            if (moved < 0) { Say(line); return false; }
            long id, start;
            double b, s = -2;
            if (!long.TryParse(cells[pid + moved].Trim(), NumberStyles.None, CultureInfo.InvariantCulture, out id) || id <= 0 || id > uint.MaxValue ||
                !long.TryParse(cells[at + moved].Trim(), NumberStyles.None, CultureInfo.InvariantCulture, out start) || start <= 0 ||
                !Ms(cells[between + moved], out b)) { Say(line); return false; }
            if (shown >= 0 && !Ms(cells[shown + moved], out s)) s = -1;
            f.At = start;
            f.Pid = id;
            f.Between = Math.Round(b, 2);
            f.Shown = s < 0 ? s : Math.Round(s, 2);
            f.Place = place < 0 ? 0 : PlaceOf(id, cells[place + moved].Trim());
            return true;
        }

        int PlaceOf(long id, string address)
        {
            List<string> known;
            if (!places.TryGetValue(id, out known))
            {
                // Programs come and go while a recording lasts.
                if (places.Count > 500) places.Clear();
                places[id] = known = new List<string>();
            }
            int i = known.IndexOf(address);
            if (i >= 0) return i;
            if (known.Count > 100) known.Clear();
            known.Add(address);
            return known.Count - 1;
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
        /// <summary>When the last frame that was given out was handed over; 0 = none was yet.</summary>
        long given;

        public FrameRing(int size) { kept = new Frame[size]; }

        public void Add(Frame f)
        {
            kept[next % kept.Length] = f;
            next++;
        }

        /// <summary>
        /// At most `most` frames from the number `from` on; `then` is where the next question begins, and `lost` between which times
        /// some are gone, null = none.
        /// </summary>
        public List<object> From(long from, int most, out long then, out long[] lost)
        {
            long first = Math.Max(0, next - kept.Length);
            from = Math.Min(Math.Max(from, 0), next);
            lost = from < first ? new[] { given, kept[first % kept.Length].At } : null;
            from = Math.Max(from, first);
            List<object> rows = new List<object>();
            for (; from < next && rows.Count < most; from++)
            {
                Frame f = kept[from % kept.Length];
                rows.Add(new object[] { f.At, f.Pid, f.Between, f.Shown, f.Place });
                given = f.At;
            }
            then = from;
            return rows;
        }

        public bool More(long from) { return from < next; }
    }

    /// <summary>When Windows lost events: it only counts them, so what is known is between which two looks the number grew.</summary>
    public sealed class LostEvents
    {
        long count, looked;
        /// <summary>Events wait in a buffer for so long before they are handed on, and it is lost whole.</summary>
        readonly long buffer;

        public LostEvents(long now, long buffer)
        {
            looked = now;
            this.buffer = buffer;
        }

        /// <summary>`total` since the session began, null = not known. Between which times some were lost; null = none.</summary>
        public long[] Look(long now, long? total)
        {
            long[] span = total > count ? new[] { looked - buffer, now } : null;
            count = total ?? count;
            looked = now;
            return span;
        }
    }
}
