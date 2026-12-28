// The lines of the protocol (docs/kontrakty.md 3): UTF-8 without replacement characters, ended by \n, at most 1 MB. A longer
// line ends the connection, because the rest of it cannot be told from the next command.
using System;
using System.IO;
using System.Text;

namespace RegulatedSpace
{
    public class LineTooLong : IOException
    {
        public LineTooLong() : base("linia dłuższa niż 1 MB") { }
    }

    public class LineReader
    {
        public const int MaxLine = 1024 * 1024;
        static readonly UTF8Encoding Strict = new UTF8Encoding(false, true);

        readonly Stream input;
        readonly byte[] chunk = new byte[64 * 1024];
        byte[] line = new byte[4096];
        int used, at, have;

        public LineReader(Stream input)
        {
            this.input = input;
        }

        /// <summary>The next line; null = the end. Throws DecoderFallbackException for bytes that are not UTF-8 (the next line can still be read).</summary>
        public string Read()
        {
            used = 0;
            while (true)
            {
                while (at < have)
                {
                    int end = Array.IndexOf(chunk, (byte)'\n', at, have - at);
                    int stop = end < 0 ? have : end;
                    Take(stop - at);
                    if (end < 0) break;
                    at++;
                    int length = used > 0 && line[used - 1] == '\r' ? used - 1 : used;
                    return Strict.GetString(line, 0, length);
                }
                at = 0;
                have = input.Read(chunk, 0, chunk.Length);
                if (have <= 0) { have = 0; return null; }
            }
        }

        void Take(int count)
        {
            if (used + count > MaxLine) throw new LineTooLong();
            if (used + count > line.Length) Array.Resize(ref line, Math.Min(MaxLine, Math.Max(line.Length * 2, used + count)));
            Buffer.BlockCopy(chunk, at, line, used, count);
            used += count;
            at += count;
        }
    }

    public static class Lines
    {
        static readonly UTF8Encoding Plain = new UTF8Encoding(false);

        public static byte[] Bytes(string line)
        {
            return Plain.GetBytes(line + "\n");
        }

        public static JObj Ok(long id)
        {
            return new JObj().Set("re", id).Set("ok", true);
        }

        public static JObj No(long id, string code, string error)
        {
            return new JObj().Set("re", id).Set("ok", false).Set("code", code).Set("error", error);
        }
    }
}
