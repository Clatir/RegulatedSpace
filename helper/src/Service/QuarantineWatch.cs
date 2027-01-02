// What the service remembers of the quarantine, kept in step with the disks (QuarantineMemory): who touched what since the last time is
// told by the log Windows keeps of a disk. A disk that has none is read each time; this program does not begin one (T759).
using System;
using System.Collections.Generic;
using System.ComponentModel;
using Microsoft.Win32.SafeHandles;

namespace RegulatedSpace
{
    public sealed class QuarantineWatch
    {
        readonly QuarantineMemory memory = new QuarantineMemory();

        public void Forget() { memory.Forget(); }

        /// <summary>A store that is missing here could not be looked at, and whoever reads it the long way finds out why.</summary>
        public Dictionary<QuarantineStore, QuarantineMemory.Look> Look(List<QuarantineStore> stores)
        {
            Dictionary<QuarantineStore, QuarantineMemory.Look> looks = new Dictionary<QuarantineStore, QuarantineMemory.Look>();
            HashSet<string> there = new HashSet<string>();
            foreach (QuarantineStore s in stores)
            {
                VolumeFacts v = s.Volume;
                // A disk that was away and is back comes as another device; under another letter its things have other paths.
                string disk = v.Letter + " " + v.Serial + " " + v.Device;
                try
                {
                    looks[s] = See(s, disk);
                    there.Add(disk);
                }
                catch (Win32Exception e) { Log.Warn("kwarantanna na " + v.Letter + ": " + e.Message); }
            }
            memory.Only(there);
            return looks;
        }

        QuarantineMemory.Look See(QuarantineStore s, string disk)
        {
            using (SafeFileHandle volume = Native.CreateFile("\\\\.\\" + s.Volume.Letter + ":", Native.GENERIC_READ, 3, IntPtr.Zero, Native.OPEN_EXISTING, 0, IntPtr.Zero))
            {
                if (volume.IsInvalid) throw new Win32Exception();
                string log = DiskLog.Of(volume);
                long end = log == null ? 0 : DiskLog.Next(volume);
                return memory.See(disk, log, end, delegate(long from, Action<long, long> touched)
                {
                    try { return DiskLog.Since(volume, log, from, end, touched); }
                    catch (FormatException e) { Log.Warn("kwarantanna na " + s.Volume.Letter + ": " + e.Message); }
                    catch (Win32Exception e) { Log.Warn("kwarantanna na " + s.Volume.Letter + ": dziennik zmian: " + e.Message); }
                    return null;
                }, s.FolderNumbers);
            }
        }

        /// <summary>
        /// Puts in order whatever was touched, or is not finished (QuarantineReconcile), and remembers what needs nothing more. The caller
        /// holds the lock. `others`: another program may have held it since the last time.
        /// </summary>
        public void Order(List<QuarantineStore> stores, bool others)
        {
            Dictionary<QuarantineStore, QuarantineMemory.Look> looks = Look(stores);
            Dictionary<QuarantineStore, Dictionary<string, QuarantineMemory.Place>> due = new Dictionary<QuarantineStore, Dictionary<string, QuarantineMemory.Place>>();
            List<KeyValuePair<QuarantineStore, string>> all = new List<KeyValuePair<QuarantineStore, string>>();
            foreach (QuarantineStore s in stores)
            {
                QuarantineMemory.Look look;
                Dictionary<string, QuarantineMemory.Place> some = due[s] = new Dictionary<string, QuarantineMemory.Place>();
                if (looks.TryGetValue(s, out look))
                {
                    foreach (QuarantineMemory.Place p in look.Places) if (!p.Done) some[p.Name] = p;
                    foreach (string name in some.Keys) all.Add(new KeyValuePair<QuarantineStore, string>(s, name));
                }
                else foreach (string name in s.FolderNames(null)) all.Add(new KeyValuePair<QuarantineStore, string>(s, name));
                s.Locked = true;
            }
            QuarantinePoints.Opened("order", all.Count);
            try
            {
                QuarantineReconcile.Run(all, others, delegate(QuarantineStore s, string name, QuarantineEntry e, QuarantineGroup g)
                {
                    QuarantineMemory.Place p;
                    if (!due[s].TryGetValue(name, out p)) return;
                    List<QuarantineShown> things = null;
                    // Of a file with another name somewhere else it depends on that one how much is here. And who writes in it now can go on
                    // doing so without a trace, so it is looked at every time.
                    if (e != null && e.Quiet && !e.Meta.Shared) things = new List<QuarantineShown> { Shown(s, e) };
                    if (g != null && g.Quiet) things = Things(s, g);
                    memory.Keep(looks[s], p, g == null ? 0 : g.ItemsReference, things, g == null ? e.Quiet : g.Quiet);
                });
            }
            finally { foreach (QuarantineStore s in stores) s.Locked = false; }
        }

        static List<QuarantineShown> Things(QuarantineStore s, QuarantineGroup g)
        {
            List<string> ids = new List<string>();
            g.Ids(ids);
            return ids.ConvertAll<QuarantineShown>(delegate(string id) { using (QuarantineEntry e = g.Entry(id, QuarantineGroupId.NumberOf(id))) return Shown(s, e); });
        }

        /// <summary>With the numbers of the day it came.</summary>
        public static QuarantineShown Shown(QuarantineStore s, QuarantineEntry e)
        {
            QuarantineMeta m = e.Meta;
            return new QuarantineShown { Id = e.Id, Path = s.Volume.Letter + ":" + m.Path, Reason = m.Reason, Folder = m.Directory, Shared = m.Shared, Files = m.Files, Bytes = m.Bytes, MovedAt = m.MovedAtMs, Ends = m.Ends };
        }
    }
}
