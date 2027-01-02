// What the journal says of each thing, read from its lines, and the numbers of a removal that was broken off: how much was
// there before it, how much is gone and how much is left. Without any call of Windows: tests/unit/quarantine-journal.test.ts.
using System;
using System.Collections.Generic;

namespace RegulatedSpace
{
    /// <summary>
    /// A journal that is full loses its older half, and its first line says then up to which moment lines about things that came may be
    /// missing. They are not written again: with very many things in the quarantine that would fill it, and the half would go once more, for
    /// ever. What the journal does not say of such a thing is unknown, and not untrue.
    /// </summary>
    public static class QuarantineCut
    {
        const string Until = "cutUntil";

        /// <summary>The newer half, whole lines; `nowMs`: a clock that was wrong once must not keep later lines from being written.</summary>
        public static byte[] Half(byte[] all, long nowMs)
        {
            int from = Array.IndexOf(all, (byte)'\n', all.Length / 2) + 1;
            System.Text.UTF8Encoding utf8 = new System.Text.UTF8Encoding(false);
            long? until = null;
            foreach (string line in utf8.GetString(all, 0, from).Split('\n'))
            {
                long? one = Of(line) ?? Came(line);
                if (until == null || one > until) until = one;
            }
            byte[] said = until == null ? new byte[0] : utf8.GetBytes(Json.Write(new JObj().Set(Until, Math.Min(until.Value, nowMs))) + "\n"), half = new byte[said.Length + all.Length - from];
            said.CopyTo(half, 0);
            Array.Copy(all, from, half, said.Length, all.Length - from);
            return half;
        }

        /// <summary>The moment this line tells of; null = it is an ordinary one.</summary>
        public static long? Of(string line)
        {
            Dictionary<string, object> o = line.StartsWith("{\"" + Until + "\":", StringComparison.Ordinal) ? Parsed(line) : null;
            return o == null ? null : (long?)Json.Long(o, Until, 0);
        }

        static long? Came(string line)
        {
            Dictionary<string, object> o = Parsed(line);
            return o == null || Json.Str(o, "what") != QuarantineTold.Moved || Json.Str(o, "item") == null ? null : (long?)Json.Long(o, "at", 0);
        }

        static Dictionary<string, object> Parsed(string line)
        {
            try { return line.Length == 0 ? null : Json.ParseObject(line); }
            catch (FormatException) { return null; }
        }
    }

    /// <summary>So many files and so much of the disk. null in its place = nobody could count them.</summary>
    public sealed class QuarantineSum
    {
        const long Unsaid = -1;

        public readonly long Files, Bytes;
        /// <summary>
        /// A file counts once however many names it has, so thousands of names can go and the numbers above stay. Only the journal and
        /// the mark of a removal keep this one. Below 0 = not said.
        /// </summary>
        public readonly long Names;

        public QuarantineSum(long files, long bytes, long names)
        {
            Files = files;
            Bytes = bytes;
            Names = names;
        }

        /// <summary>What there was of a thing on the day it came.</summary>
        public static QuarantineSum Came(QuarantineMeta m) { return new QuarantineSum(m.Files, m.Bytes, m.Directory ? Unsaid : 1); }

        bool Zero { get { return Files == 0 && Bytes == 0; } }
        public bool Nothing { get { return Zero && Names == 0; } }
        /// <summary>
        /// Names went, and the files counted here are no fewer. Whether any file went with them nobody can say: another thing of the
        /// quarantine could have lost the first name of a file, and the file counts here since then.
        /// </summary>
        public bool OnlyNames { get { return Zero && Names > 0; } }

        /// <summary>
        /// What is gone when only `left` is there. Never less than nothing: when another name of a file goes elsewhere, the file counts
        /// in the quarantine from then on, and it did not before. null = the numbers are the same, and nobody knows whether names went.
        /// </summary>
        public QuarantineSum Without(QuarantineSum left)
        {
            QuarantineSum gone = new QuarantineSum(Math.Max(0, Files - left.Files), Math.Max(0, Bytes - left.Bytes), Names < 0 || left.Names < 0 ? Unsaid : Math.Max(0, Names - left.Names));
            return gone.Zero && gone.Names < 0 ? null : gone;
        }

        public JObj Into(JObj o) { return o.Set("files", Files).Set("bytes", Bytes); }

        /// <summary>The same with the names, for the journal and the mark of a removal.</summary>
        public JObj Whole(JObj o) { return Names < 0 ? Into(o) : Into(o).Set("names", Names); }

        /// <summary>null also when the numbers are not there.</summary>
        public static QuarantineSum From(Dictionary<string, object> o)
        {
            long files = o == null ? -1 : Json.Long(o, "files", -1), bytes = o == null ? -1 : Json.Long(o, "bytes", -1);
            return files < 0 || bytes < 0 ? null : new QuarantineSum(files, bytes, Json.Long(o, "names", Unsaid));
        }
    }

    public sealed class QuarantineTold
    {
        public const string Moved = "przeniesienie", Restored = "przywrocenie", Purged = "usuniecie";

        /// <summary>What was moved, restored or removed whole, as `Mark` names it.</summary>
        readonly HashSet<string> done = new HashSet<string>();
        /// <summary>Where each thing that came was before.</summary>
        readonly Dictionary<string, string> came = new Dictionary<string, string>();
        /// <summary>What stayed after the last removal that was broken off; null = nobody could count it, or the line is from before these numbers.</summary>
        readonly Dictionary<string, QuarantineSum> left = new Dictionary<string, QuarantineSum>();

        /// <summary>QuarantineCut; null = the journal has all its lines.</summary>
        readonly long? cut;

        /// <summary>The lines from the oldest one. Those that cannot be read say nothing.</summary>
        public QuarantineTold(List<string> lines)
        {
            if (lines.Count > 0) cut = QuarantineCut.Of(lines[0]);
            foreach (string line in lines)
            {
                Dictionary<string, object> o;
                try { o = Json.ParseObject(line); }
                catch (FormatException) { continue; }
                string what = Json.Str(o, "what"), item = Json.Str(o, "item");
                if (item == null) continue;
                if (what == Moved) came[item] = Json.Str(o, "path");
                object stayed;
                if (Json.Bool(o, "ok", false)) done.Add(Mark(what, item));
                else if (what == Purged) left[item] = QuarantineSum.From(o.TryGetValue("stayed", out stayed) ? stayed as Dictionary<string, object> : null);
            }
        }

        static string Mark(string what, string item) { return what + " " + item; }

        public bool Says(string what, string item) { return done.Contains(Mark(what, item)); }

        /// <summary>It has lost its older half once, so a thing it does not know may have come all the same.</summary>
        public bool Short { get { return cut != null; } }

        /// <summary>Nothing has to be written about the coming of this thing: the line is there, or it went with the older half.</summary>
        public bool Settled(string item, long movedAtMs) { return Says(Moved, item) || movedAtMs <= cut; }

        /// <summary>It was put back or removed, all of it.</summary>
        public bool Ended(string item) { return Says(Restored, item) || Says(Purged, item); }

        /// <summary>It came and did not leave, so it should lie in the quarantine now, on whatever disk: letters change.</summary>
        public bool Lies(string item) { return came.ContainsKey(item) && !Ended(item); }

        public HashSet<string> Kept()
        {
            HashSet<string> kept = new HashSet<string>();
            foreach (string item in came.Keys) if (!Ended(item)) kept.Add(item);
            return kept;
        }

        /// <summary>The full path it came from; null = there is no line about that.</summary>
        public string PathOf(string item)
        {
            string path;
            return came.TryGetValue(item, out path) ? path : null;
        }

        public static Refusal Over() { return new Refusal(Codes.Missing, "Nie ma tej rzeczy w kwarantannie."); }

        /// <summary>
        /// Why a thing that lies on no disk in sight cannot be used. Only one whose end is known is not in the quarantine; the code
        /// says so to the window too. `told` null = the journal cannot be read; `others`: this path lies with another account.
        /// </summary>
        public static Refusal Absent(QuarantineTold told, string item, Func<string, bool> others)
        {
            if (told != null && told.Ended(item)) return Over();
            if (told == null || !told.Lies(item))
                return new Refusal(QuarantineExit.Unknown, "Nie wiadomo, gdzie jest ta rzecz: nie ma jej na podłączonych dyskach, a dziennik" + (told == null ? "a nie da się teraz odczytać" : " nic o niej nie mówi") + ". Jeśli leży na dysku, który nie jest podłączony, podłącz go i spróbuj jeszcze raz.");
            string path = told.PathOf(item);
            string was = path == null || path.Length < 2 || path[1] != ':' || others(path) ? "" : " (miał literę " + path.Substring(0, 2) + ")";
            return new Refusal(Codes.Failed, "Ta rzecz leży w kwarantannie na dysku, który nie jest teraz podłączony albo nie daje się odczytać" + was + ". Podłącz go i spróbuj jeszcze raz.");
        }

        /// <summary>What there was of a thing before the last thing that happened to it; `first` when no part of it is known to have gone before.</summary>
        public QuarantineSum Rest(string item, QuarantineSum first)
        {
            QuarantineSum rest;
            return left.TryGetValue(item, out rest) ? rest : first;
        }

        /// <summary>
        /// Whether a removal was broken off without a line of its own. `first` = what there was before the first one, `now` = what
        /// there is. The first one has always left at least its mark, so it gets its line whatever it took; of a later one only what is missing since
        /// the last line tells, names of files included. `gone` null = nobody can say how much.
        /// </summary>
        public bool Owes(string item, QuarantineSum first, QuarantineSum now, out QuarantineSum gone)
        {
            bool again = left.ContainsKey(item);
            QuarantineSum before = Rest(item, first);
            gone = before == null || now == null ? null : before.Without(now);
            return !again || (gone != null && !gone.Nothing);
        }
    }
}
