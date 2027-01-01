// A group: up to a thousand plain files of one command that lie in the quarantine under numbers, with one description in two
// copies, one list of what happened to them since and one seal (docs/kontrakty.md 6, D60). Every new file costs Windows more
// than moving one, so a thing of a group has none of its own. All of it is read as if a stranger had written it. Without any
// call of Windows: tests/unit/quarantine-group.test.ts; what lies on the disk is in QuarantineGroupStore.cs.
using System;
using System.Collections.Generic;
using System.Globalization;
using System.Text;

namespace RegulatedSpace
{
    /// <summary>
    /// The number of a thing is that of its group, which ends with 0000, and its own plus one in the last four places. So it looks
    /// like the number of any other thing, and says itself where to look.
    /// </summary>
    public static class QuarantineGroupId
    {
        /// <summary>With fewer things a group is not worth its own files; more in one would only be held for longer (T750, T751).</summary>
        public const int Fewest = 10, Most = 1000;
        const int Common = 28;
        const string End = "0000";

        public static string New() { return Guid.NewGuid().ToString("N").Substring(0, Common) + End; }

        /// <summary>The name of a folder that may be a group. An entry of its own can end like this too: its description tells (QuarantineMeta).</summary>
        public static bool IsGroup(string id) { return id.EndsWith(End, StringComparison.Ordinal); }

        public static string Of(string group, int n) { return group.Substring(0, Common) + (n + 1).ToString("x4", CultureInfo.InvariantCulture); }

        /// <summary>-1 = no thing of a group has such a number. `id`: seen to be a number of 32 digits already.</summary>
        public static int NumberOf(string id)
        {
            int n = int.Parse(id.Substring(Common), NumberStyles.AllowHexSpecifier, CultureInfo.InvariantCulture) - 1;
            return n < Most ? n : -1;
        }

        /// <summary>The group a thing of this number would lie in; null = in none.</summary>
        public static string GroupOf(string id) { return NumberOf(id) < 0 ? null : id.Substring(0, Common) + End; }

        /// <summary>The name of a thing in the folder of its group. Windows makes no second, short one for it.</summary>
        public static string NameOf(int n) { return n.ToString("x4", CultureInfo.InvariantCulture); }

        /// <summary>-1 = the program has given this name to nothing.</summary>
        public static int Named(string name)
        {
            if (name.Length != 4) return -1;
            int n = 0;
            foreach (char c in name)
            {
                int digit = c >= '0' && c <= '9' ? c - '0' : c >= 'a' && c <= 'f' ? c - 'a' + 10 : -1;
                if (digit < 0) return -1;
                n = n * 16 + digit;
            }
            return n < Most ? n : -1;
        }
    }

    /// <summary>Numbers of things as „0-199,205”: nearly always all of a part, so a line with a thousand of them stays short.</summary>
    public static class QuarantineRanges
    {
        public static string Write(IEnumerable<int> numbers)
        {
            List<int> all = new List<int>(new SortedSet<int>(numbers));
            StringBuilder s = new StringBuilder();
            for (int i = 0; i < all.Count; i++)
            {
                int from = all[i];
                while (i + 1 < all.Count && all[i + 1] == all[i] + 1) i++;
                if (s.Length > 0) s.Append(',');
                s.Append(from.ToString(CultureInfo.InvariantCulture));
                if (all[i] > from) s.Append('-').Append(all[i].ToString(CultureInfo.InvariantCulture));
            }
            return s.ToString();
        }

        /// <summary>Throws FormatException for anything `Write` would have written otherwise. Every number is below `most`.</summary>
        public static List<int> Read(string text, int most)
        {
            if (text == null) throw new FormatException("zakres: brak");
            List<int> all = new List<int>();
            foreach (string part in text.Split(','))
            {
                int cut = part.IndexOf('-'), last = all.Count == 0 ? -1 : all[all.Count - 1];
                int from = Number(cut < 0 ? part : part.Substring(0, cut), most), to = cut < 0 ? from : Number(part.Substring(cut + 1), most);
                // One right after the last would have been a part of it.
                if (from <= last + (all.Count == 0 ? 0 : 1) || (cut >= 0 && to <= from)) throw new FormatException("zakres: kolejność");
                for (int i = from; i <= to; i++) all.Add(i);
            }
            return all;
        }

        static int Number(string text, int most)
        {
            int n = 0;
            if (text.Length == 0 || text.Length > 4 || (text.Length > 1 && text[0] == '0')) throw new FormatException("zakres: liczba");
            foreach (char c in text)
            {
                if (c < '0' || c > '9') throw new FormatException("zakres: liczba");
                n = n * 10 + (c - '0');
            }
            if (n >= most) throw new FormatException("zakres: za duża liczba");
            return n;
        }
    }

    /// <summary>One file of a group, as it was before it came.</summary>
    public sealed class QuarantineThing
    {
        /// <summary>Its number in the group, and that of its folder in the description.</summary>
        public int N, Folder;
        public string Name, ShortName;
        public long Reference, Bytes;
        public uint Attributes;
        /// <summary>As in QuarantineMeta.</summary>
        public long[] Times = new long[4];
    }

    /// <summary>A folder things of a group came from.</summary>
    public sealed class QuarantinePlaceBefore
    {
        /// <summary>Without the letter; „” = the root of the disk.</summary>
        public string Path;
        /// <summary>From the root of the disk to this folder itself.</summary>
        public readonly List<QuarantineParent> Parents = new List<QuarantineParent>();
    }

    /// <summary>The description of a group: written once, before anything moves, and never changed.</summary>
    public sealed class QuarantineGroupMeta
    {
        /// <summary>The second copy: one damaged file must not take the way back from a thousand things (T763).</summary>
        public const string Copy = "meta.kopia.json";
        /// <summary>A bigger one is not read; whoever writes it makes two groups instead.</summary>
        public const int MostBytes = 16 * 1024 * 1024;
        const int Version = 2, Fields = 11;
        const uint DirectoryBit = 0x10;
        const int LongestPath = 32000;

        public string Id, Reason;
        public long MovedAtMs;
        /// <summary>As in QuarantineMeta.</summary>
        public bool NoLog;
        public readonly List<QuarantinePlaceBefore> Folders = new List<QuarantinePlaceBefore>();
        /// <summary>In the order of their numbers, which may have gaps.</summary>
        public readonly List<QuarantineThing> Things = new List<QuarantineThing>();

        Dictionary<int, QuarantineThing> byNumber;

        /// <summary>null = the description says nothing of such a thing.</summary>
        public QuarantineThing Thing(int n)
        {
            if (byNumber == null)
            {
                Dictionary<int, QuarantineThing> all = new Dictionary<int, QuarantineThing>();
                foreach (QuarantineThing t in Things) all[t.N] = t;
                byNumber = all;
            }
            QuarantineThing it;
            return byNumber.TryGetValue(n, out it) ? it : null;
        }

        public string PathOf(QuarantineThing t) { return Folders[t.Folder].Path + "\\" + t.Name; }

        /// <summary>What the description of a single thing would say of this one, so that whoever knows those can use it.</summary>
        public QuarantineMeta Of(QuarantineThing t)
        {
            QuarantineMeta m = new QuarantineMeta();
            m.Id = QuarantineGroupId.Of(Id, t.N);
            m.Path = PathOf(t);
            m.NoLog = NoLog;
            m.Reference = t.Reference;
            m.Bytes = t.Bytes;
            m.Files = 1;
            m.MovedAtMs = MovedAtMs;
            m.Reason = Reason;
            m.ShortName = t.ShortName;
            m.Attributes = t.Attributes;
            m.Times = t.Times;
            m.Parents.AddRange(Folders[t.Folder].Parents);
            return m;
        }

        // ------------------------------------------------------------ writing

        static string Whole(long n) { return n.ToString(CultureInfo.InvariantCulture); }

        public string ToJson()
        {
            List<object> rights = new List<object>(), folders = new List<object>(), things = new List<object>();
            // The same rights over and over: of one folder on the way to many, and of folders beside each other.
            Dictionary<string, int> known = new Dictionary<string, int>();
            foreach (QuarantinePlaceBefore f in Folders)
            {
                List<object> parents = new List<object>();
                foreach (QuarantineParent p in f.Parents)
                {
                    string text = Convert.ToBase64String(p.Security);
                    int at;
                    if (!known.TryGetValue(text, out at))
                    {
                        known[text] = at = rights.Count;
                        rights.Add(text);
                    }
                    parents.Add(new List<object> { p.Name, at });
                }
                folders.Add(new JObj().Set("path", f.Path).Set("parents", parents));
            }
            foreach (QuarantineThing t in Things)
                things.Add(new List<object> { t.N, t.Folder, t.Name, Whole(t.Reference), t.Bytes, (long)t.Attributes, Whole(t.Times[0]), Whole(t.Times[1]), Whole(t.Times[2]), Whole(t.Times[3]), t.ShortName });
            JObj o = new JObj().Set("version", Version).Set("id", Id).Set("movedAt", MovedAtMs).Set("reason", Reason);
            if (NoLog) o.Set("noLog", true);
            return Json.Write(o.Set("rights", rights).Set("folders", folders).Set("things", things));
        }

        // ------------------------------------------------------------ reading

        static FormatException Bad(string what) { return new FormatException("opis grupy: " + what); }

        static long Number(object v, string what, long most)
        {
            if (!(v is double)) throw Bad(what);
            double d = (double)v;
            if (!(d >= 0 && d <= most) || d != Math.Floor(d)) throw Bad(what);
            return (long)d;
        }

        static long Text(object v, string what)
        {
            long n;
            if (!(v is string) || !long.TryParse((string)v, NumberStyles.AllowLeadingSign, CultureInfo.InvariantCulture, out n)) throw Bad(what);
            return n;
        }

        static object Field(Dictionary<string, object> o, string key)
        {
            object v;
            return o != null && o.TryGetValue(key, out v) ? v : null;
        }

        static List<object> Listed(Dictionary<string, object> o, string key)
        {
            List<object> all = Field(o, key) as List<object>;
            if (all == null || all.Count == 0) throw Bad(key);
            return all;
        }

        /// <summary>Throws FormatException for anything the service itself would not have written.</summary>
        public static QuarantineGroupMeta Parse(string json, string id)
        {
            Dictionary<string, object> o = Json.ParseObject(json);
            if (Number(Field(o, "version"), "version", int.MaxValue) != Version) throw Bad("version");
            QuarantineGroupMeta m = new QuarantineGroupMeta();
            m.Id = Json.Str(o, "id");
            if (m.Id != id || !QuarantineGroupId.IsGroup(id)) throw Bad("id");
            m.MovedAtMs = Number(Field(o, "movedAt"), "movedAt", 1L << 53);
            m.Reason = Json.Str(o, "reason");
            if (m.Reason == null) throw Bad("reason");
            object noLog;
            if (o.TryGetValue("noLog", out noLog) && !(noLog is bool)) throw Bad("noLog");
            m.NoLog = noLog is bool && (bool)noLog;
            List<byte[]> rights = Listed(o, "rights").ConvertAll<byte[]>(delegate(object v) { return RightsOf(v); });
            foreach (object f in Listed(o, "folders")) m.Folders.Add(FolderOf(f as Dictionary<string, object>, rights));
            HashSet<long> references = new HashSet<long>();
            int last = -1;
            foreach (object t in Listed(o, "things"))
            {
                QuarantineThing one = ThingOf(t as List<object>, m.Folders);
                // Two things cannot be one file, and one number cannot be two things.
                if (one.N <= last || !references.Add(one.Reference)) throw Bad("things");
                last = one.N;
                m.Things.Add(one);
            }
            return m;
        }

        static byte[] RightsOf(object v)
        {
            byte[] b;
            try { b = Convert.FromBase64String(v as string ?? ""); }
            catch (FormatException) { throw Bad("rights"); }
            if (b.Length < 20) throw Bad("rights");
            return b;
        }

        static QuarantinePlaceBefore FolderOf(Dictionary<string, object> o, List<byte[]> rights)
        {
            QuarantinePlaceBefore f = new QuarantinePlaceBefore();
            f.Path = Json.Str(o, "path");
            if (f.Path == null || f.Path.Length > LongestPath || (f.Path != "" && f.Path[0] != '\\')) throw Bad("path");
            // The root of the disk has an empty name, which is what the text before the first backslash is.
            string[] names = f.Path.Split('\\');
            for (int i = 1; i < names.Length; i++) if (!QuarantineMeta.ValidName(names[i])) throw Bad("path");
            List<object> parents = Listed(o, "parents");
            if (parents.Count != names.Length) throw Bad("parents");
            for (int i = 0; i < names.Length; i++)
            {
                List<object> pair = parents[i] as List<object>;
                if (pair == null || pair.Count != 2 || pair[0] as string != names[i]) throw Bad("parents");
                QuarantineParent p = new QuarantineParent();
                p.Name = names[i];
                p.Security = rights[(int)Number(pair[1], "parents", rights.Count - 1)];
                f.Parents.Add(p);
            }
            return f;
        }

        static QuarantineThing ThingOf(List<object> a, List<QuarantinePlaceBefore> folders)
        {
            if (a == null || a.Count != Fields) throw Bad("things");
            QuarantineThing t = new QuarantineThing();
            t.N = (int)Number(a[0], "numer", QuarantineGroupId.Most - 1);
            t.Folder = (int)Number(a[1], "folder", folders.Count - 1);
            t.Name = a[2] as string;
            if (!QuarantineMeta.ValidName(t.Name) || folders[t.Folder].Path.Length + 1 + t.Name.Length > LongestPath) throw Bad("nazwa");
            t.Reference = Text(a[3], "reference");
            t.Bytes = Number(a[4], "bytes", 1L << 53);
            t.Attributes = (uint)Number(a[5], "attributes", uint.MaxValue);
            if ((t.Attributes & DirectoryBit) != 0) throw Bad("attributes");
            for (int i = 0; i < 4; i++) if ((t.Times[i] = Text(a[6 + i], "times")) < 0) throw Bad("times");
            if (a[10] != null)
            {
                t.ShortName = a[10] as string;
                if (!QuarantineMeta.ValidName(t.ShortName) || t.ShortName.Length > 12) throw Bad("shortName");
            }
            return t;
        }

        /// <summary>
        /// The description from the first of its two files that can be read and is the one the seal knows; `hash` = of its text.
        /// `sealed_` null = no seal says which one it was, and a file that can be read is enough. When neither is that one, the first
        /// that can be read still says where things came from, as that of a single thing does: no seal will fit it, so it puts
        /// nothing where only an administrator writes. null = there is none. `file`: the bytes; null or FormatException = not there or not ours.
        /// </summary>
        public static QuarantineGroupMeta Read(string id, string sealed_, Func<string, byte[]> file, out string hash)
        {
            QuarantineGroupMeta other = null;
            string otherHash = null;
            foreach (string name in new[] { QuarantineMeta.File, Copy })
            {
                try
                {
                    byte[] b = file(name);
                    if (b == null) continue;
                    QuarantineGroupMeta m = Parse(new UTF8Encoding(false, true).GetString(b).TrimEnd('\n'), id);
                    hash = QuarantineMeta.HashOf(b);
                    if (sealed_ == null || hash == sealed_) return m;
                    if (other != null) continue;
                    other = m;
                    otherHash = hash;
                }
                catch (FormatException) { }
                catch (DecoderFallbackException) { }
            }
            hash = otherHash;
            return other;
        }
    }

    /// <summary>
    /// What happened to the things of a group after they came: lines that are only added, each with a mark of its own text. The one that
    /// says what is about to happen is on the disk before it happens, so one that was cut off says that nothing has. The file
    /// has its place on the disk from the beginning, full of ends of lines: on a disk without any room left a thing can still go back.
    /// </summary>
    public sealed class QuarantineGroupLog
    {
        public const string File = "stan.jsonl";
        /// <summary>It is about to go back (`Word.Name`: under another name), about to be removed; the journal has told its end.</summary>
        public const string Back = "powrot", Purge = "usuwanie", Closed = "koniec";
        public const int Room = 4096;
        /// <summary>Above this it is written anew with the last words only, and far above it is not read at all.</summary>
        public const int Long = 1024 * 1024, MostBytes = 16 * 1024 * 1024;
        const int Mark = 16;
        const byte NewLine = (byte)'\n';

        public sealed class Word
        {
            public string What;
            public long AtMs;
            /// <summary>Of one that goes back under another name than it had; null = the same.</summary>
            public string Name;
            /// <summary>What there was of one that is removed, for the journal; null = as the description says.</summary>
            public QuarantineSum Was;

            /// <summary>What a line says of this thing alone; null = nothing.</summary>
            internal object Note { get { return (object)Name ?? Was; } }
        }

        readonly Dictionary<int, Word> words = new Dictionary<int, Word>();
        /// <summary>Where the next line goes, and how long the file is.</summary>
        public int End, Length;

        static byte[] Empty(int length)
        {
            byte[] b = new byte[length];
            for (int i = 0; i < length; i++) b[i] = NewLine;
            return b;
        }

        /// <summary>What a new file holds: nothing but its room.</summary>
        public static byte[] Begun() { return Empty(Room); }

        /// <summary>null = no line that can be read tells of this thing.</summary>
        public Word Of(int n)
        {
            Word w;
            return words.TryGetValue(n, out w) ? w : null;
        }

        public IEnumerable<int> Told { get { return words.Keys; } }

        static string MarkOf(string body) { return QuarantineMeta.HashOf(Encoding.UTF8.GetBytes(body)).Substring(0, Mark); }

        /// <summary>
        /// A line to be written at `End`, and remembered; with very many `notes` more than one, for an object of our JSON has no more than
        /// 256 keys. It begins with the end of a line: what lies before it may be one that was cut off. `notes`: of some of them, the new
        /// name (a text) or what there was (QuarantineSum); null = of none.
        /// </summary>
        public byte[] Add(string what, long atMs, IEnumerable<int> things, IDictionary<int, object> notes)
        {
            const int mostNotes = 200;
            List<int> plain = new List<int>(), noted = new List<int>();
            foreach (int n in new SortedSet<int>(things)) (notes != null && notes.ContainsKey(n) ? noted : plain).Add(n);
            List<byte> all = new List<byte>();
            for (int at = 0; at == 0 || at < noted.Count; at += mostNotes)
            {
                List<int> some = noted.GetRange(at, Math.Min(mostNotes, noted.Count - at));
                JObj said = new JObj();
                foreach (int n in some)
                {
                    QuarantineSum was = notes[n] as QuarantineSum;
                    said.Set(n.ToString(CultureInfo.InvariantCulture), was == null ? notes[n] : new List<object> { was.Files, was.Bytes });
                }
                if (at == 0) some.AddRange(plain);
                JObj o = new JObj().Set("what", what).Set("at", atMs).Set("n", QuarantineRanges.Write(some));
                string body = Json.Write(said.Count == 0 ? o : o.Set(what == Back ? "as" : "was", said));
                all.AddRange(Encoding.UTF8.GetBytes("\n" + MarkOf(body) + " " + body + "\n"));
                foreach (int n in some) Remember(n, what, atMs, notes);
            }
            End += all.Count;
            Length = Math.Max(Length, End);
            return all.ToArray();
        }

        void Remember(int n, string what, long atMs, IDictionary<int, object> notes)
        {
            Word w = new Word();
            w.What = what;
            w.AtMs = atMs;
            object note;
            if (notes != null && notes.TryGetValue(n, out note))
            {
                w.Name = note as string;
                w.Was = note as QuarantineSum;
            }
            words[n] = w;
        }

        public static QuarantineGroupLog Read(byte[] file)
        {
            QuarantineGroupLog log = new QuarantineGroupLog();
            log.Length = file.Length;
            for (int at = 0; at < file.Length; )
            {
                int end = Array.IndexOf(file, NewLine, at);
                if (end < 0) end = file.Length;
                if (end > at)
                {
                    log.Take(file, at, end - at);
                    // Whatever it is, the next line goes behind it and takes the place of the end of this one.
                    log.End = Math.Min(file.Length, end + 1);
                }
                at = end + 1;
            }
            return log;
        }

        /// <summary>A line that is not as the program writes it says nothing.</summary>
        void Take(byte[] file, int at, int length)
        {
            if (length <= Mark + 1 || file[at + Mark] != (byte)' ') return;
            string body, mark;
            try
            {
                UTF8Encoding strict = new UTF8Encoding(false, true);
                mark = strict.GetString(file, at, Mark);
                body = strict.GetString(file, at + Mark + 1, length - Mark - 1);
            }
            catch (DecoderFallbackException) { return; }
            if (MarkOf(body) != mark) return;
            try
            {
                Dictionary<string, object> o = Json.ParseObject(body);
                string what = Json.Str(o, "what");
                long when = Json.Long(o, "at", -1);
                if ((what != Back && what != Purge && what != Closed) || when < 0) return;
                List<int> things = QuarantineRanges.Read(Json.Str(o, "n"), QuarantineGroupId.Most);
                Dictionary<int, object> notes = NotesOf(o, what, things);
                foreach (int n in things) Remember(n, what, when, notes);
            }
            catch (FormatException) { }
        }

        static Dictionary<int, object> NotesOf(Dictionary<string, object> o, string what, List<int> things)
        {
            Dictionary<int, object> notes = new Dictionary<int, object>();
            foreach (string key in new[] { "as", "was" })
            {
                object v;
                if (!o.TryGetValue(key, out v)) continue;
                Dictionary<string, object> all = v as Dictionary<string, object>;
                if (all == null || what != (key == "as" ? Back : Purge)) throw new FormatException(key);
                HashSet<int> of = new HashSet<int>(things);
                foreach (KeyValuePair<string, object> one in all)
                {
                    int n = QuarantineRanges.Read(one.Key, QuarantineGroupId.Most)[0];
                    if (!of.Contains(n)) throw new FormatException(key);
                    if (key == "was") notes[n] = SumOf(one.Value as List<object>);
                    else if (QuarantineMeta.ValidName(one.Value as string)) notes[n] = one.Value;
                    else throw new FormatException(key);
                }
            }
            return notes;
        }

        static QuarantineSum SumOf(List<object> a)
        {
            if (a == null || a.Count != 2) throw new FormatException("was");
            long[] two = new long[2];
            for (int i = 0; i < 2; i++)
            {
                double d = a[i] is double ? (double)a[i] : -1;
                if (!(d >= 0 && d <= 1L << 53) || d != Math.Floor(d)) throw new FormatException("was");
                two[i] = (long)d;
            }
            return new QuarantineSum(two[0], two[1], 1);
        }

        /// <summary>
        /// A whole new file with the last word about each thing and nothing else, and with some room behind it. When it ended for the journal
        /// does not matter any more, so all of those fit in one line. `lies`: this thing lies there, so what was about to happen to it did
        /// not; without the line nobody takes it for done, should the thing ever go without this program.
        /// </summary>
        public byte[] Anew(Func<int, bool> lies, out QuarantineGroupLog log)
        {
            const int spare = Room / 2;
            SortedDictionary<string, List<int>> same = new SortedDictionary<string, List<int>>(StringComparer.Ordinal);
            long closed = 0;
            foreach (KeyValuePair<int, Word> w in words)
            {
                if (lies(w.Key)) continue;
                bool over = w.Value.What == Closed;
                if (over) closed = Math.Max(closed, w.Value.AtMs);
                string key = (over ? "" : w.Value.AtMs.ToString("d19", CultureInfo.InvariantCulture)) + w.Value.What;
                List<int> those;
                if (!same.TryGetValue(key, out those)) same[key] = those = new List<int>();
                those.Add(w.Key);
            }
            log = new QuarantineGroupLog();
            List<byte> all = new List<byte>();
            foreach (List<int> those in same.Values)
            {
                Word first = words[those[0]];
                Dictionary<int, object> notes = new Dictionary<int, object>();
                foreach (int n in those) if (words[n].Note != null) notes[n] = words[n].Note;
                all.AddRange(log.Add(first.What, first.What == Closed ? closed : first.AtMs, those, notes));
            }
            all.AddRange(Empty((all.Count + spare + Room - 1) / Room * Room - all.Count));
            log.Length = all.Count;
            return all.ToArray();
        }

        /// <summary>
        /// The same content for the place of the old file, when the disk has none for another: what was there before is gone where this ends.
        /// null = it does not fit.
        /// </summary>
        public byte[] Within(byte[] anew, int length)
        {
            if (End > length) return null;
            byte[] b = Empty(length);
            Array.Copy(anew, b, End);
            Length = length;
            return b;
        }

        /// <summary>
        /// `item`: a file lies there under its number. `known`: its seal has a mark of it, or the journal says that it came; then one
        /// that is not there and of which no line tells went without this program, and nobody may say that it stayed in its place.
        /// </summary>
        public static QuarantineState StateOf(bool item, string last, bool known)
        {
            if (item) return QuarantineState.Held;
            switch (last)
            {
                case Back: return QuarantineState.Restored;
                case Purge: return QuarantineState.Purged;
                case Closed: return QuarantineState.Closed;
                default: return known ? QuarantineState.Lost : QuarantineState.NotMoved;
            }
        }
    }

    /// <summary>
    /// The seal of a group from its lines, each of them signed: how it begins (the mark of the description and the log of the disk), then the
    /// marks of the things as they came, a part at a time. A thing without one is as one whose own seal was only begun.
    /// </summary>
    public sealed class QuarantineGroupSeal
    {
        /// <summary>The mark of one file takes so many characters; so many signs of „none” stand for a thing that has none.</summary>
        public const int Mark = 16;
        static readonly string None = new string('-', Mark);

        readonly string id;
        readonly Dictionary<int, string> stamps = new Dictionary<int, string>();
        readonly HashSet<int> doubts = new HashSet<int>();
        /// <summary>null = it has no beginning, and then nothing in it counts.</summary>
        public string Meta;
        /// <summary>As in QuarantineSeal; null = Windows kept none.</summary>
        public string Log;

        public QuarantineGroupSeal(string id) { this.id = id; }

        /// <summary>null = there is none.</summary>
        public string Of(int n)
        {
            string stamp;
            return stamps.TryGetValue(n, out stamp) ? stamp : null;
        }

        public bool Doubted(int n) { return doubts.Contains(n); }

        public static JObj Begun(string id, string meta, string log) { return new JObj().Set("id", id).Set("meta", meta).Set("log", log); }

        /// <summary>`marks`: of the things from the number `from` on; null = none.</summary>
        public static JObj Marks(string id, int from, IEnumerable<string> marks)
        {
            StringBuilder s = new StringBuilder();
            foreach (string m in marks) s.Append(m ?? None);
            return new JObj().Set("id", id).Set("from", from).Set("stamps", s.ToString());
        }

        public static JObj Doubt(string id, int n) { return new JObj().Set("id", id).Set("n", n).Set("doubt", true); }

        internal static bool Hex(string s)
        {
            foreach (char c in s) if ((c < '0' || c > '9') && (c < 'a' || c > 'f')) return false;
            return true;
        }

        /// <summary>One line whose signature was right. What is not as this program writes it says nothing.</summary>
        public void Take(Dictionary<string, object> line)
        {
            if (Json.Str(line, "id") != id) return;
            if (Meta == null)
            {
                string meta = Json.Str(line, "meta");
                if (meta == null || meta.Length != 64 || !Hex(meta)) return;
                Meta = meta;
                Log = Json.Str(line, "log");
                return;
            }
            if (Json.Bool(line, "doubt", false))
            {
                long n = Json.Long(line, "n", -1);
                if (n >= 0 && n < QuarantineGroupId.Most) doubts.Add((int)n);
                return;
            }
            string marks = Json.Str(line, "stamps");
            long from = Json.Long(line, "from", -1);
            if (marks == null || from < 0 || marks.Length == 0 || marks.Length % Mark != 0 || from + marks.Length / Mark > QuarantineGroupId.Most) return;
            List<string> all = new List<string>();
            for (int at = 0; at < marks.Length; at += Mark)
            {
                string one = marks.Substring(at, Mark);
                if (one != None && !Hex(one)) return;
                all.Add(one == None ? null : one);
            }
            for (int i = 0; i < all.Count; i++) if (all[i] != null) stamps[(int)from + i] = all[i];
        }
    }

    /// <summary>A thing of a group as it is now.</summary>
    public sealed class QuarantineGroupCount
    {
        public long Files, Bytes, Names;
        /// <summary>QuarantineMarks.Kept, the part of it that says something: another one = somebody has written to it.</summary>
        public string Kept;

        public bool Same(QuarantineGroupCount other) { return Files == other.Files && Bytes == other.Bytes && Kept == other.Kept; }
    }

    /// <summary>
    /// What the ticket of a removal says of the things of one group: each as it was when Windows asked for the consent (T619), and the
    /// description that says which is which.
    /// </summary>
    public sealed class QuarantineGroupTicket
    {
        public string Id, Letter, Serial, Meta;
        public readonly SortedDictionary<int, QuarantineGroupCount> Things = new SortedDictionary<int, QuarantineGroupCount>();

        public JObj ToJson()
        {
            StringBuilder kept = new StringBuilder();
            List<object> files = new List<object>(), bytes = new List<object>();
            foreach (QuarantineGroupCount c in Things.Values)
            {
                kept.Append(c.Kept);
                files.Add(c.Files);
                bytes.Add(c.Bytes);
            }
            return new JObj().Set("id", Id).Set("letter", Letter).Set("serial", Serial).Set("meta", Meta).Set("n", QuarantineRanges.Write(Things.Keys)).Set("kept", kept.ToString()).Set("files", files).Set("bytes", bytes);
        }

        static FormatException Bad(string what) { return new FormatException("grupa w bilecie: " + what); }

        static long Count(object v)
        {
            double d = v is double ? (double)v : -1;
            if (!(d >= 0 && d <= 1L << 53) || d != Math.Floor(d)) throw Bad("liczba");
            return (long)d;
        }

        /// <summary>Throws FormatException for anything the service would not have written.</summary>
        public static QuarantineGroupTicket Parse(Dictionary<string, object> o)
        {
            const int mark = QuarantineGroupSeal.Mark;
            QuarantineGroupTicket t = new QuarantineGroupTicket();
            t.Id = Json.Str(o, "id");
            t.Letter = Json.Str(o, "letter");
            t.Serial = Json.Str(o, "serial");
            t.Meta = Json.Str(o, "meta");
            if (t.Id == null || t.Id.Length != 32 || !QuarantineGroupSeal.Hex(t.Id) || !QuarantineGroupId.IsGroup(t.Id) || t.Letter == null || t.Serial == null || t.Meta == null) throw Bad("numer");
            List<int> n = QuarantineRanges.Read(Json.Str(o, "n"), QuarantineGroupId.Most);
            string kept = Json.Str(o, "kept");
            object files, bytes;
            o.TryGetValue("files", out files);
            o.TryGetValue("bytes", out bytes);
            List<object> f = files as List<object>, b = bytes as List<object>;
            if (kept == null || kept.Length != n.Count * mark || !QuarantineGroupSeal.Hex(kept) || f == null || f.Count != n.Count || b == null || b.Count != n.Count) throw Bad("rzeczy");
            for (int i = 0; i < n.Count; i++) t.Things[n[i]] = new QuarantineGroupCount { Files = Count(f[i]), Bytes = Count(b[i]), Kept = kept.Substring(i * mark, mark) };
            return t;
        }
    }
}
