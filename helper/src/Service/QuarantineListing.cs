// A whole list of the quarantine as it was told at one moment, and what has changed between two of them (docs/kontrakty.md 6, `since`).
// Nothing here calls Windows.
using System;
using System.Collections.Generic;
using System.Security.Cryptography;
using System.Text;

namespace RegulatedSpace
{
    /// <summary>Never changed once it is made, apart from `At`.</summary>
    public sealed class QuarantineListing
    {
        public readonly List<QuarantineShown> All;
        /// <summary>Sentences about what could not be read.</summary>
        public readonly List<object> Told;
        /// <summary>
        /// The same for every page of one list, and another as soon as anything is different in it: then the pages do not fit together and
        /// the window starts anew. The number of things alone would not tell one that came from one that went.
        /// </summary>
        public readonly string Version;
        /// <summary>The moment of it: which things were over their time.</summary>
        public readonly long Now;
        /// <summary>How much had been done on the quarantine then; -1 = somebody was at work, so it is good for one page only.</summary>
        public long At = -1;

        public QuarantineListing(List<QuarantineShown> all, List<object> told, long now)
        {
            // The number as well: things moved in the same moment must not change places between two pages.
            all.Sort(delegate(QuarantineShown a, QuarantineShown b)
            {
                int newer = b.MovedAt.CompareTo(a.MovedAt);
                return newer != 0 ? newer : string.CompareOrdinal(a.Id, b.Id);
            });
            All = all;
            Told = told;
            Now = now;
            Version = VersionOf(all, now);
        }

        static string VersionOf(List<QuarantineShown> all, long now)
        {
            const int part = 1 << 16;
            using (SHA256 h = SHA256.Create())
            {
                StringBuilder s = new StringBuilder();
                foreach (QuarantineShown t in all)
                {
                    // No path and no reason has a sign that ends a line.
                    s.Append(t.Id).Append(t.Folder ? 'd' : '-').Append(t.Shared ? 's' : '-').Append(t.Partial ? 'p' : '-').Append(now >= t.Ends ? 'e' : '-').Append(t.Files).Append(' ').Append(t.Bytes).Append(' ').Append(t.MovedAt).Append('\n')
                        .Append(t.Path).Append('\n').Append(t.Reason).Append('\n');
                    if (s.Length >= part) Take(h, s);
                }
                Take(h, s);
                h.TransformFinalBlock(new byte[0], 0, 0);
                return BitConverter.ToString(h.Hash, 0, 16).Replace("-", "").ToLowerInvariant();
            }
        }

        static void Take(SHA256 h, StringBuilder s)
        {
            byte[] b = Encoding.Unicode.GetBytes(s.ToString());
            h.TransformBlock(b, 0, b.Length, null, 0);
            s.Length = 0;
        }

        /// <summary>What somebody who has the list `was` is missing: those that came or are different, and the numbers of those that went.</summary>
        public void Since(QuarantineListing was, List<QuarantineShown> changed, List<string> gone)
        {
            Dictionary<string, QuarantineShown> old = new Dictionary<string, QuarantineShown>(was.All.Count);
            foreach (QuarantineShown t in was.All) old[t.Id] = t;
            foreach (QuarantineShown t in All)
            {
                QuarantineShown before;
                if (!old.TryGetValue(t.Id, out before) || !QuarantineShown.Same(before, was.Now, t, Now)) changed.Add(t);
                old.Remove(t.Id);
            }
            gone.AddRange(old.Keys);
        }
    }

    /// <summary>The last two lists that were told: the one the window has, and the one it may have missed the answer with.</summary>
    public sealed class QuarantineListings
    {
        readonly int most;
        QuarantineListing last, before;

        public QuarantineListings() : this(QuarantineMemory.Most) { }
        public QuarantineListings(int most) { this.most = most; }

        public QuarantineListing Last { get { lock (this) return last; } }

        public void Add(QuarantineListing l)
        {
            lock (this)
            {
                if (last == null || last.Version != l.Version) before = last;
                last = l.All.Count > most ? null : l;
            }
        }

        /// <summary>null = that one is not known here.</summary>
        public QuarantineListing Of(string version)
        {
            lock (this) return last != null && last.Version == version ? last : before != null && before.Version == version ? before : null;
        }
    }
}
