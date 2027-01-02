// The list of the streams of a file, as Windows gives it (FILE_STREAM_INFORMATION). No call of Windows here, so a made-up server
// can answer (helper/tests/move-cli).
using System;
using System.Collections.Generic;
using System.ComponentModel;
using System.Text;

namespace RegulatedSpace.Files
{
    public static class MoveStreams
    {
        /// <summary>
        /// The room for the first answer: little is quicker. A disk of this computer says when its list is longer, but ksmbd cuts one that
        /// does not fit and says nothing, so that a move would lose those streams; for a server it is more than a list ever takes.
        /// </summary>
        const int OfDisk = 1 << 10, OfServer = 16 << 10;
        const int HandleEof = 38, MoreData = 234;

        /// <summary>
        /// Names and sizes of the streams of data. `ask` fills the room it is given and returns what Windows said, 0 = it is there.
        /// `cluster`: a size on disk that is not in whole clusters lies in the file table.
        /// </summary>
        public static List<DataFacts> List(Func<byte[], int> ask, bool server, int cluster)
        {
            for (int size = server ? OfServer : OfDisk; ; size *= 4)
            {
                byte[] b = new byte[size];
                List<DataFacts> all = new List<DataFacts>();
                int error = ask(b);
                // A folder without streams.
                if (error == HandleEof) return all;
                if (error == MoreData && size < 64 << 20) continue;
                if (error != 0) throw new Win32Exception(error);
                for (int at = 0; ; )
                {
                    int step = BitConverter.ToInt32(b, at);
                    string name = Encoding.Unicode.GetString(b, at + 24, BitConverter.ToInt32(b, at + 4));
                    if (name.EndsWith(":$DATA", StringComparison.OrdinalIgnoreCase))
                    {
                        DataFacts d = new DataFacts();
                        d.Name = name.Substring(1, name.Length - 7);
                        d.Size = BitConverter.ToInt64(b, at + 8);
                        d.Alloc = BitConverter.ToInt64(b, at + 16);
                        if (d.Alloc % cluster != 0) d.Alloc = 0;
                        all.Add(d);
                    }
                    if (step == 0) return all;
                    at += step;
                }
            }
        }
    }
}
