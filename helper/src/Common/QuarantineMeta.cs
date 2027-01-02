// What the quarantine writes beside the thing it keeps, and how that is read back. The file lies where only administrators
// can write, but it says where a program with every right will put a file, so each field is checked as if from a stranger.
// Without any call of Windows: tests/unit/quarantine-rules.test.ts.
using System;
using System.Collections.Generic;
using System.Globalization;

namespace RegulatedSpace
{
    public enum QuarantineState
    {
        /// <summary>In the quarantine, whole.</summary>
        Held,
        /// <summary>Its removal was cut off: what is left can still be removed or put back.</summary>
        PartlyPurged,
        /// <summary>The move did not happen; the file is where it always was.</summary>
        NotMoved,
        Restored,
        Purged,
        /// <summary>A thing without its description. Nothing here ever touches it.</summary>
        Unknown,
        /// <summary>Of a group: it is not here any more, and the journal has told how it ended.</summary>
        Closed,
        /// <summary>Of a group: it came, and is gone without this program. Nobody knows where it is.</summary>
        Lost
    }

    public sealed class QuarantineParent
    {
        public string Name;
        /// <summary>The owner and rights of the folder, in the form of Windows (self-relative descriptor).</summary>
        public byte[] Security;
    }

    public sealed class QuarantineMeta
    {
        public const string Item = "item", File = "meta.json", Content = "content.bin", Restoring = "restore.json", Purging = "purge.json";
        public const int Days = 14;
        const long DayMs = 24L * 60 * 60 * 1000;
        const int VersionNow = 1;

        public string Id;
        /// <summary>The full path without the letter: the disk may get another one.</summary>
        public string Path;
        /// <summary>`Shared`: some of its files had another name elsewhere, so its removal will not give all of its space back.</summary>
        public bool Directory, Shared;
        /// <summary>Windows kept no log of changes on this disk then, so the thing has no seal (QuarantineSeal).</summary>
        public bool NoLog;
        public long Reference, Bytes, Files, MovedAtMs;
        public string Reason, ShortName;
        public uint Attributes;
        /// <summary>Created, accessed, written, changed, in units of Windows.</summary>
        public long[] Times = new long[4];
        /// <summary>From the root of the disk to the folder the thing was in.</summary>
        public readonly List<QuarantineParent> Parents = new List<QuarantineParent>();

        public string Name { get { return Path.Substring(Path.LastIndexOf('\\') + 1); } }

        /// <summary>From this moment on its time is over.</summary>
        public long Ends { get { return MovedAtMs + Days * DayMs; } }

        /// <summary>The mark of a description, by which it is known again (QuarantineSeal).</summary>
        public static string HashOf(byte[] text)
        {
            using (System.Security.Cryptography.SHA256 h = System.Security.Cryptography.SHA256.Create()) return BitConverter.ToString(h.ComputeHash(text)).Replace("-", "").ToLowerInvariant();
        }

        /// <summary>
        /// The state follows from what is on the disk alone, so a cut-off at any moment is read the same way. A removal
        /// withdraws a restoring that did not come to be, hence both marks together mean the restoring was the later one.
        /// </summary>
        public static QuarantineState StateOf(bool item, bool meta, bool restoring, bool purging)
        {
            if (item) return !meta ? QuarantineState.Unknown : purging ? QuarantineState.PartlyPurged : QuarantineState.Held;
            if (restoring) return QuarantineState.Restored;
            return purging ? QuarantineState.Purged : QuarantineState.NotMoved;
        }

        // ------------------------------------------------------------ writing

        static string Whole(long n) { return n.ToString(CultureInfo.InvariantCulture); }

        public string ToJson()
        {
            List<object> parents = new List<object>();
            foreach (QuarantineParent p in Parents) parents.Add(new JObj().Set("name", p.Name).Set("security", Convert.ToBase64String(p.Security)));
            // Numbers of Windows go as text: the reader of numbers keeps 53 bits.
            JObj o = new JObj().Set("version", VersionNow).Set("id", Id).Set("path", Path).Set("dir", Directory).Set("reference", Whole(Reference)).Set("bytes", Bytes).Set("files", Files)
                .Set("movedAt", MovedAtMs).Set("reason", Reason).Set("shortName", ShortName).Set("attributes", (long)Attributes)
                .Set("times", new List<object> { Whole(Times[0]), Whole(Times[1]), Whole(Times[2]), Whole(Times[3]) }).Set("parents", parents);
            if (Shared) o.Set("shared", true);
            if (NoLog) o.Set("noLog", true);
            return Json.Write(o);
        }

        // ------------------------------------------------------------ reading

        static FormatException Bad(string what) { return new FormatException("meta.json: " + what); }

        static long Number(Dictionary<string, object> o, string key, long most)
        {
            object v;
            if (!o.TryGetValue(key, out v) || !(v is double)) throw Bad(key);
            double d = (double)v;
            if (!(d >= 0 && d <= most) || d != Math.Floor(d)) throw Bad(key);
            return (long)d;
        }

        static long Text(object v, string key)
        {
            long n;
            if (!(v is string) || !long.TryParse((string)v, NumberStyles.AllowLeadingSign, CultureInfo.InvariantCulture, out n)) throw Bad(key);
            return n;
        }

        public static bool ValidName(string name)
        {
            if (string.IsNullOrEmpty(name) || name.Length > 255 || name == "." || name == "..") return false;
            foreach (char c in name) if (c < 32 || c == '\\' || c == '/' || c == ':' || c == '*' || c == '?' || c == '"' || c == '<' || c == '>' || c == '|') return false;
            return true;
        }

        /// <summary>Throws FormatException for anything the service itself would not have written.</summary>
        public static QuarantineMeta Parse(string json, string id)
        {
            Dictionary<string, object> o = Json.ParseObject(json);
            if (Number(o, "version", int.MaxValue) != VersionNow) throw Bad("version");
            QuarantineMeta m = new QuarantineMeta();
            m.Id = Json.Str(o, "id");
            if (m.Id != id) throw Bad("id");
            m.Path = Json.Str(o, "path");
            if (m.Path == null || m.Path.Length < 2 || m.Path.Length > 32000 || m.Path[0] != '\\') throw Bad("path");
            string[] names = m.Path.Substring(1).Split('\\');
            foreach (string n in names) if (!ValidName(n)) throw Bad("path");
            object dir;
            if (!o.TryGetValue("dir", out dir) || !(dir is bool)) throw Bad("dir");
            m.Directory = (bool)dir;
            object shared;
            if (o.TryGetValue("shared", out shared) && !(shared is bool)) throw Bad("shared");
            m.Shared = shared is bool && (bool)shared;
            object noLog;
            if (o.TryGetValue("noLog", out noLog) && !(noLog is bool)) throw Bad("noLog");
            m.NoLog = noLog is bool && (bool)noLog;
            m.Reference = Text(o.ContainsKey("reference") ? o["reference"] : null, "reference");
            m.Bytes = Number(o, "bytes", 1L << 53);
            m.Files = Number(o, "files", 1L << 53);
            m.MovedAtMs = Number(o, "movedAt", 1L << 53);
            m.Reason = Json.Str(o, "reason");
            if (m.Reason == null) throw Bad("reason");
            m.ShortName = Json.Str(o, "shortName");
            if (m.ShortName != null && (m.ShortName.Length > 12 || !ValidName(m.ShortName))) throw Bad("shortName");
            m.Attributes = (uint)Number(o, "attributes", uint.MaxValue);
            object v;
            List<object> times = o.TryGetValue("times", out v) ? v as List<object> : null;
            if (times == null || times.Count != 4) throw Bad("times");
            for (int i = 0; i < 4; i++) if ((m.Times[i] = Text(times[i], "times")) < 0) throw Bad("times");
            List<object> parents = o.TryGetValue("parents", out v) ? v as List<object> : null;
            // The root of the disk and one folder for every name but the last.
            if (parents == null || parents.Count != names.Length) throw Bad("parents");
            for (int i = 0; i < parents.Count; i++)
            {
                Dictionary<string, object> p = parents[i] as Dictionary<string, object>;
                QuarantineParent parent = new QuarantineParent();
                parent.Name = Json.Str(p, "name");
                if (parent.Name != (i == 0 ? "" : names[i - 1])) throw Bad("parents");
                try { parent.Security = Convert.FromBase64String(Json.Str(p, "security") ?? ""); }
                catch (FormatException) { throw Bad("parents"); }
                if (parent.Security.Length < 20) throw Bad("parents");
                m.Parents.Add(parent);
            }
            return m;
        }

        // ------------------------------------------------------------ the list of what was inside

        const long Magic = 0x3130305444435352;

        /// <summary>The numbers of all files and folders that were there when the thing came: nothing else may ever be removed with it.</summary>
        public static byte[] WriteContent(ICollection<long> references)
        {
            byte[] b = new byte[16 + 8L * references.Count];
            BitConverter.GetBytes(Magic).CopyTo(b, 0);
            BitConverter.GetBytes((long)references.Count).CopyTo(b, 8);
            int at = 16;
            foreach (long r in references)
            {
                BitConverter.GetBytes(r).CopyTo(b, at);
                at += 8;
            }
            return b;
        }

        public static HashSet<long> ReadContent(byte[] b)
        {
            if (b.Length < 16 || BitConverter.ToInt64(b, 0) != Magic || BitConverter.ToInt64(b, 8) != (b.Length - 16) / 8 || b.Length % 8 != 0) throw new FormatException("content.bin");
            HashSet<long> all = new HashSet<long>();
            for (int at = 16; at < b.Length; at += 8) all.Add(BitConverter.ToInt64(b, at));
            return all;
        }
    }
}
