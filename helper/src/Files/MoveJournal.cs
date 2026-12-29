// move.json: the copies this program began and has not yet finished or removed. The name of a copy is written here before the
// copy exists, so after a sudden end the next start knows what is its own. One line of JSON per event, only ever added to: a
// line torn by a power cut spoils nothing before it.
using System;
using System.Collections.Generic;
using System.IO;
using System.Text;

namespace RegulatedSpace.Files
{
    public sealed class Leftover
    {
        /// <summary>
        /// The folder and the disk of the copy; `Volume` = the serial number of the disk, because letters change. On a network
        /// disk both are addresses: `\\server\folder\below` and `\\server\folder`, or as MoveNet.VolumeOf has them.
        /// </summary>
        public string Move, Folder, Volume;
        /// <summary>Where the original was; null = written by a version that did not say.</summary>
        public string From;
        /// <summary>The number of the copy; 0 = the program ended before it knew.</summary>
        public long Reference;

        /// <summary>The serial number of a disk has neither.</summary>
        public bool Remote { get { return Volume.IndexOf('\\') >= 0; } }

        public string Name { get { return MoveJournal.TemporaryName(Move); } }
    }

    public sealed class MoveJournal : IDisposable
    {
        const string Start = "~RegulatedSpace ", End = ".tmp";
        const int MaxBytes = 4 << 20;

        readonly Stream file;
        readonly Action flush;
        public readonly List<Leftover> Left = new List<Leftover>();

        /// <summary>`file`: open for this program alone for as long as it moves. `flush` puts it on the disk itself.</summary>
        public MoveJournal(Stream file, Action flush)
        {
            this.file = file;
            this.flush = flush;
            if (file.Length > MaxBytes) file.SetLength(0);
            byte[] b = new byte[file.Length];
            file.Position = 0;
            for (int at = 0, got; at < b.Length && (got = file.Read(b, at, b.Length - at)) > 0; at += got) { }
            foreach (string line in Encoding.UTF8.GetString(b).Split('\n')) Read(line);
            // The next line must not be glued to a torn one.
            if (b.Length > 0 && b[b.Length - 1] != (byte)'\n') Write("\n");
        }

        /// <summary>The name of the copy until it is whole. It says whose it is and cannot be anybody else's.</summary>
        public static string TemporaryName(string move) { return Start + move + End; }

        static bool ValidMove(string id)
        {
            if (id == null || id.Length != 32) return false;
            foreach (char c in id) if (!((c >= '0' && c <= '9') || (c >= 'a' && c <= 'f'))) return false;
            return true;
        }

        void Read(string line)
        {
            Dictionary<string, object> m;
            try { m = Json.ParseObject(line); }
            catch (FormatException) { return; }
            string id = Json.Str(m, "move");
            if (!ValidMove(id)) return;
            Leftover known = Left.Find(delegate(Leftover l) { return l.Move == id; });
            if (Json.Bool(m, "gone", false)) Left.Remove(known);
            else if (known != null)
            {
                long reference;
                if (long.TryParse(Json.Str(m, "file"), System.Globalization.NumberStyles.AllowLeadingSign, System.Globalization.CultureInfo.InvariantCulture, out reference)) known.Reference = reference;
            }
            else if (Json.Str(m, "folder") != null && Json.Str(m, "volume") != null)
            {
                Leftover l = new Leftover();
                l.Move = id;
                l.Folder = Json.Str(m, "folder");
                l.Volume = Json.Str(m, "volume");
                l.From = Json.Str(m, "from");
                Left.Add(l);
            }
        }

        void Write(string text)
        {
            byte[] b = Encoding.UTF8.GetBytes(text);
            file.Position = file.Length;
            file.Write(b, 0, b.Length);
            flush();
        }

        void Line(JObj o) { Write(Json.Write(o) + "\n"); }

        public void Begin(Leftover l)
        {
            Left.Add(l);
            Line(new JObj().Set("move", l.Move).Set("folder", l.Folder).Set("volume", l.Volume).Set("from", l.From));
        }

        /// <summary>The number as text: it has 64 bits, more than a number of JSON keeps.</summary>
        public void Created(Leftover l, long reference)
        {
            l.Reference = reference;
            Line(new JObj().Set("move", l.Move).Set("file", reference.ToString(System.Globalization.CultureInfo.InvariantCulture)));
        }

        /// <summary>The copy has its own name or is gone.</summary>
        public void Gone(Leftover l)
        {
            Left.Remove(l);
            if (Left.Count > 0) Line(new JObj().Set("move", l.Move).Set("gone", true));
            else
            {
                file.SetLength(0);
                flush();
            }
        }

        public void Dispose() { file.Dispose(); }
    }
}
