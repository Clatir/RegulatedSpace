// What the agent writes beside a thing it put into the quarantine of a network disk (docs/kontrakty.md 10), and how that is
// read back. Everybody who may write to the share can change it, so each field is checked as if from a stranger.
// Without any call of Windows: tests/unit/net-rules.test.ts.
using System;
using System.Collections.Generic;
using System.Security.Cryptography;
using System.Text;

namespace RegulatedSpace
{
    public sealed class NetMeta
    {
        /// <summary>
        /// `Purging` = an empty file: a removal has begun. `Marked` = the description under another name, which says the same where a
        /// full server takes no new file.
        /// </summary>
        public const string Item = "item", File = "meta.json", Purging = "purge.json", Marked = "meta-purge.json";
        public const int MostText = 256 * 1024;
        const int FormatNow = 1, StampLength = 48;

        /// <summary>The account that moved it (SID).</summary>
        public string Owner;
        /// <summary>From the root of the disk, without a backslash at either end.</summary>
        public string Rel;
        /// <summary>The address of that root; "" = Windows did not say it.</summary>
        public string Share;
        public string Reason;
        /// <summary>What `files.measure` calls so: names, sizes, dates and attributes of everything in it.</summary>
        public string Stamp;
        /// <summary>The same of its files alone, without the folders a server adds by itself. While it agrees, nobody has put or changed a file here.</summary>
        public string Content;
        public bool Directory, Shared;
        /// <summary>There was a link in it that the server follows by itself. Led by a relative path, it leads nowhere from here, and then no list shows it.</summary>
        public bool Links;
        public long MovedAtMs, Files, Bytes;
        /// <summary>The latest date among its files (ms since 1601): what is left of it after a removal that broke off has none later.</summary>
        public long Newest;

        public string Name { get { return Rel.Substring(Rel.LastIndexOf('\\') + 1); } }

        public bool Expired(long nowMs) { return nowMs - MovedAtMs >= QuarantineMeta.Days * 24L * 60 * 60 * 1000; }

        public string ToJson()
        {
            JObj o = new JObj().Set("format", FormatNow).Set("owner", Owner).Set("rel", Rel).Set("share", Share).Set("movedAt", MovedAtMs).Set("reason", Reason)
                .Set("files", Files).Set("bytes", Bytes).Set("stamp", Stamp).Set("content", Content).Set("newest", Newest).Set("dir", Directory);
            if (Shared) o.Set("shared", true);
            if (Links) o.Set("links", true);
            return Json.Write(o);
        }

        static FormatException Bad(string what) { return new FormatException("meta.json: " + what); }

        static long Number(Dictionary<string, object> o, string key)
        {
            object v;
            if (!o.TryGetValue(key, out v) || !(v is double)) throw Bad(key);
            double d = (double)v;
            if (!(d >= 0 && d <= 1L << 53) || d != Math.Floor(d)) throw Bad(key);
            return (long)d;
        }

        static bool Flag(Dictionary<string, object> o, string key, bool needed)
        {
            object v;
            if (o.TryGetValue(key, out v) ? !(v is bool) : needed) throw Bad(key);
            return v is bool && (bool)v;
        }

        static string Mark(Dictionary<string, object> o, string key)
        {
            string s = Json.Str(o, key);
            if (!Hex(s, StampLength)) throw Bad(key);
            return s;
        }

        static bool ValidRel(string rel)
        {
            if (string.IsNullOrEmpty(rel) || rel.Length > 32000) return false;
            foreach (string name in rel.Split('\\')) if (!QuarantineMeta.ValidName(name)) return false;
            return true;
        }

        static bool ValidAccount(string sid)
        {
            if (sid == null || sid.Length < 8 || sid.Length > 190 || !sid.StartsWith("S-1-", StringComparison.Ordinal)) return false;
            foreach (char c in sid.Substring(4)) if (c != '-' && (c < '0' || c > '9')) return false;
            return true;
        }

        /// <summary>Throws FormatException for anything the agent itself would not have written.</summary>
        public static NetMeta Parse(string json)
        {
            Dictionary<string, object> o = Json.ParseObject(json);
            if (Number(o, "format") != FormatNow) throw Bad("format");
            NetMeta m = new NetMeta();
            m.Owner = Json.Str(o, "owner");
            if (!ValidAccount(m.Owner)) throw Bad("owner");
            m.Rel = Json.Str(o, "rel");
            if (!ValidRel(m.Rel)) throw Bad("rel");
            m.Share = Json.Str(o, "share");
            if (m.Share == null || m.Share.Length > 32000) throw Bad("share");
            m.Reason = Json.Str(o, "reason");
            if (m.Reason == null || m.Reason.Length > 1000) throw Bad("reason");
            m.MovedAtMs = Number(o, "movedAt");
            m.Files = Number(o, "files");
            m.Bytes = Number(o, "bytes");
            m.Stamp = Mark(o, "stamp");
            m.Content = Mark(o, "content");
            m.Newest = Number(o, "newest");
            m.Directory = Flag(o, "dir", true);
            m.Shared = Flag(o, "shared", false);
            m.Links = Flag(o, "links", false);
            return m;
        }

        // ------------------------------------------------------------ marks

        public static bool Hex(string text, int length)
        {
            if (text == null || text.Length != length) return false;
            foreach (char c in text) if ((c < '0' || c > '9') && (c < 'a' || c > 'f')) return false;
            return true;
        }

        static string HashOf(string text)
        {
            // Not through Encoding: half of a surrogate pair must stay what it is.
            byte[] b = new byte[text.Length * 2];
            Buffer.BlockCopy(text.ToCharArray(), 0, b, 0, b.Length);
            using (SHA256 h = SHA256.Create()) return BitConverter.ToString(h.ComputeHash(b)).Replace("-", "").ToLowerInvariant();
        }

        /// <summary>
        /// The description before it has its name. The account is in the name, so what a cut-off left half-written is still known
        /// as one's own.
        /// </summary>
        public static string Draft(string owner) { return HashOf(owner).Substring(0, 16) + ".new"; }

        /// <summary>
        /// What a consent is about: these things as they lie there now, whatever the order they were named in. `stamps` = the number
        /// of each thing with the mark of what is in it.
        /// </summary>
        public static string Proof(IDictionary<string, string> stamps)
        {
            List<string> ids = new List<string>(stamps.Keys);
            ids.Sort(StringComparer.Ordinal);
            StringBuilder all = new StringBuilder();
            foreach (string id in ids) all.Append(id).Append(' ').Append(stamps[id]).Append('\n');
            return HashOf(all.ToString());
        }

        public static bool ValidProof(string text) { return Hex(text, 64); }
    }
}
