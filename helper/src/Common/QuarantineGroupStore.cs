// What a group is on the disk (docs/kontrakty.md 6, D60): its folder, in it the folder `item` with the things under their numbers, two
// copies of the description and the list of what happened since; its seal lies with the others. What is in these files is made and read
// in QuarantineGroup.cs. Everything is opened by handles, as in QuarantineStore, which owns the groups it has opened.
using System;
using System.Collections.Generic;
using System.ComponentModel;
using System.IO;
using Microsoft.Win32.SafeHandles;

namespace RegulatedSpace
{
    public sealed class QuarantineGroup : IDisposable
    {
        /// <summary>The list written anew, until it takes the place of the old one.</summary>
        const string Fresh = QuarantineGroupLog.File + ".new";
        const uint Look = Native.FILE_READ_DATA | Native.FILE_TRAVERSE | Native.FILE_READ_ATTRIBUTES | Native.READ_CONTROL;
        /// <summary>The list gets room for so much more before it is needed: on a disk that is full by then a thing can still go back.</summary>
        const int Spare = 1024;

        public readonly string Id;
        /// <summary>Its own folder.</summary>
        public SafeFileHandle Folder;
        /// <summary>The folder its things lie in; null = there is none any more, or not yet.</summary>
        public SafeFileHandle Items;
        /// <summary>null = neither copy of it can be read.</summary>
        public QuarantineGroupMeta Meta;
        /// <summary>QuarantineMeta.HashOf the very text `Meta` was read from.</summary>
        public string MetaHash;
        /// <summary>As it was when the group was opened; null = there is none that says anything.</summary>
        public QuarantineGroupSeal Seal;
        /// <summary>Something in its file is not as the program wrote it.</summary>
        public bool SealDamaged;

        /// <summary>As QuarantineEntry.Last, of both folders.</summary>
        long last, lastItems;
        /// <summary>What lies there: the number in the file table by the number in the group.</summary>
        readonly Dictionary<int, long> lying = new Dictionary<int, long>();
        /// <summary>How many names there the program has given to nothing.</summary>
        int strange;
        /// <summary>null = it cannot be read, or somebody else could write to it: then it says nothing, and the next line makes a new one.</summary>
        QuarantineGroupLog log;
        FileStream writing;
        /// <summary>Look whether somebody is writing in it: while one of ours may be, that would stop him.</summary>
        bool locked;
        /// <summary>As QuarantineEntry.Quiet, for all its files.</summary>
        public bool Quiet;

        QuarantineGroup(string id) { Id = id; }

        public void Dispose()
        {
            Rest();
            if (Items != null) Items.Dispose();
            if (Folder != null) Folder.Dispose();
        }

        /// <summary>The file of the list is let go.</summary>
        void Rest()
        {
            if (writing != null) writing.Dispose();
            writing = null;
        }

        // ------------------------------------------------------------ opening

        /// <summary>
        /// A group and no entry of its own whose number ends the same way. The list is the first file that is made and the last one that
        /// goes, so a group that was cut off while it came to be or went is known as well. The descriptions tell one whose list somebody has taken.
        /// </summary>
        static bool Is(SafeFileHandle folder, string id)
        {
            if (QuarantineFile.Exists(folder, QuarantineGroupLog.File) || QuarantineFile.Exists(folder, QuarantineGroupMeta.Copy)) return true;
            string hash;
            return QuarantineGroupMeta.Read(id, null, delegate(string name) { return QuarantineFile.ReadAny(folder, name, QuarantineGroupMeta.MostBytes); }, out hash) != null;
        }

        /// <summary>null = no group lies there, or, with `why`, one of which somebody has changed the rights.</summary>
        internal static QuarantineGroup Open(SafeFileHandle store, string id, bool locked, out string why)
        {
            why = null;
            QuarantineGroup g = new QuarantineGroup(id);
            g.locked = g.Quiet = locked;
            int status = NtFile.Open(store, id, Look, NtFile.FILE_OPEN, QuarantineContent.FolderOptions, Native.SHARE_ALL, null, out g.Folder);
            if (status == NtFile.STATUS_OBJECT_NAME_NOT_FOUND || status == NtFile.STATUS_NOT_A_DIRECTORY) return null;
            if (status < 0) throw NtFile.Error(status, "grupa w kwarantannie");
            bool passed = false;
            try
            {
                g.last = DiskLog.Last(g.Folder);
                if (!Is(g.Folder, id)) return null;
                why = Folders.Distrust(g.Folder);
                status = NtFile.OpenExact(g.Folder, QuarantineMeta.Item, Look, NtFile.FILE_OPEN, QuarantineContent.FolderOptions, Native.SHARE_ALL, out g.Items);
                if (status == NtFile.STATUS_NOT_A_DIRECTORY) g.strange++;
                else if (status < 0 && status != NtFile.STATUS_OBJECT_NAME_NOT_FOUND) throw NtFile.Error(status, "rzeczy grupy");
                if (g.Items != null)
                {
                    g.lastItems = DiskLog.Last(g.Items);
                    why = why ?? Folders.Distrust(g.Items);
                }
                if (why != null)
                {
                    why = "jej folder ma zmienione uprawnienia: " + why;
                    return null;
                }
                g.Read();
                passed = true;
                return g;
            }
            finally { if (!passed) g.Dispose(); }
        }

        void Read()
        {
            if (Items != null)
                foreach (FolderItem i in QuarantineContent.List(Items))
                {
                    int n = QuarantineGroupId.Named(i.Name);
                    if (n < 0 || (i.Attributes & Native.ATTR_DIRECTORY) != 0) strange++;
                    else lying[n] = i.Reference;
                }
            Seal = QuarantineSeal.OfGroup(Id, out SealDamaged);
            Win32Exception trouble = null;
            Meta = QuarantineGroupMeta.Read(Id, Seal == null ? null : Seal.Meta, delegate(string name) { return Bytes(name, QuarantineGroupMeta.MostBytes, ref trouble); }, out MetaHash);
            // Not because of what is in them: it may be otherwise in a moment.
            if (Meta == null && trouble != null) throw trouble;
            byte[] b = List();
            log = b == null ? null : QuarantineGroupLog.Read(b);
        }

        /// <summary>
        /// null = there is none, or none of ours. One that cannot be read right now is no reason to think so: what left would seem to have gone
        /// without this program, and a new list would take the place of a good one. There is no second copy, so whoever holds it gets a moment.
        /// </summary>
        byte[] List()
        {
            for (int i = 1; ; i++)
            {
                Win32Exception trouble = null;
                try { return Bytes(QuarantineGroupLog.File, QuarantineGroupLog.MostBytes, ref trouble); }
                catch (FormatException e)
                {
                    if (trouble == null) Log.Warn("grupa w kwarantannie " + Id + ": " + e.Message);
                    // Nor will it come back from a bad place on the disk, and nothing that lies here may stay for that.
                    if (trouble == null || Damaged(trouble.NativeErrorCode)) return null;
                }
                if (i == Tries) throw new Win32Exception(trouble.NativeErrorCode, "spis rzeczy przeniesionych razem nie dał się teraz odczytać (" + trouble.Message + ")");
                System.Threading.Thread.Sleep(WaitMs);
            }
        }

        /// <summary>The last is ERROR_SHARING_VIOLATION.</summary>
        const int Tries = 4, WaitMs = 50, InUse = 32;

        /// <summary>
        /// ERROR_CRC, ERROR_SECTOR_NOT_FOUND, ERROR_DEVICE_HARDWARE_ERROR, ERROR_IO_DEVICE, ERROR_DISK_OPERATION_FAILED, ERROR_FILE_CORRUPT,
        /// ERROR_DISK_CORRUPT: what was there is lost.
        /// </summary>
        static bool Damaged(int error) { return Array.IndexOf(new[] { 23, 27, 483, 1117, 1127, 1392, 1393 }, error) >= 0; }

        /// <summary>A file the disk does not give back counts as one that cannot be read, like one of somebody else: that is what the second copy is for.</summary>
        byte[] Bytes(string name, long most, ref Win32Exception trouble)
        {
            try
            {
                if (name == QuarantineGroupLog.File) QuarantinePoints.Asked("group.list");
                if (!locked) return QuarantineFile.Read(Folder, name, most);
                bool quiet;
                byte[] b = QuarantineFile.Read(Folder, name, most, out quiet);
                Quiet &= quiet;
                return b;
            }
            catch (Win32Exception e) { trouble = e; }
            catch (IOException e) { trouble = new Win32Exception(System.Runtime.InteropServices.Marshal.GetHRForException(e) & 0xFFFF, e.Message); }
            Log.Warn("grupa w kwarantannie " + Id + ": " + name + ": " + trouble.Message);
            throw new FormatException(name + ": " + trouble.Message);
        }

        // ------------------------------------------------------------ making

        /// <summary>
        /// A new one with everything it needs before the first thing comes, all of it on the disk when this returns. `text`: what `m` says, as
        /// it goes to the file. When it fails, nothing of it stays.
        /// </summary>
        internal static QuarantineGroup Create(SafeFileHandle store, QuarantineGroupMeta m, byte[] text, string rights)
        {
            QuarantineGroup g = new QuarantineGroup(m.Id);
            List<FileStream> files = new List<FileStream>();
            bool passed = false;
            try
            {
                byte[] own = Folders.Descriptor(rights);
                int status = NtFile.Open(store, g.Id, Look | Native.DELETE, NtFile.FILE_CREATE, QuarantineContent.FolderOptions, Native.SHARE_ALL, own, out g.Folder);
                if (status < 0) throw NtFile.Error(status, "grupa w kwarantannie");
                QuarantineFile.OneName(g.Folder);
                QuarantinePoints.At("group.folder");
                byte[] begun = QuarantineGroupLog.Begun();
                files.Add(Sent(g.Folder, QuarantineGroupLog.File, begun));
                files.Add(Sent(g.Folder, QuarantineMeta.File, text));
                files.Add(Sent(g.Folder, QuarantineGroupMeta.Copy, text));
                status = NtFile.Open(g.Folder, QuarantineMeta.Item, Look, NtFile.FILE_CREATE, QuarantineContent.FolderOptions, Native.SHARE_ALL, own, out g.Items);
                if (status < 0) throw NtFile.Error(status, "rzeczy grupy");
                g.last = DiskLog.End(g.Folder);
                g.lastItems = DiskLog.End(g.Items);
                QuarantinePoints.At("group.written");
                DiskFlush.Lasting(files.ConvertAll<SafeFileHandle>(delegate(FileStream f) { return f.SafeFileHandle; }).ToArray());
                g.Meta = m;
                g.MetaHash = QuarantineMeta.HashOf(text);
                g.log = QuarantineGroupLog.Read(begun);
                passed = true;
                return g;
            }
            finally
            {
                foreach (FileStream f in files) f.Dispose();
                if (!passed)
                {
                    try { g.Remove(store); }
                    catch (Win32Exception e) { Log.Warn("grupa w kwarantannie " + g.Id + ": " + e.Message); }
                    g.Dispose();
                }
            }
        }

        static FileStream Sent(SafeFileHandle folder, string name, byte[] content)
        {
            FileStream f = QuarantineFile.Sent(folder, name, content);
            QuarantineFile.OneName(f.SafeFileHandle);
            return f;
        }

        // ------------------------------------------------------------ its things

        public bool Anything { get { return lying.Count + strange > 0; } }

        /// <summary>For a program that looks once more: whatever came there since it was opened counts.</summary>
        public bool Empty { get { return Items == null ? strange == 0 : QuarantineContent.List(Items).Count == 0; } }

        /// <summary>Somebody has changed one of its two folders since it was opened, or may have been let in.</summary>
        public bool Touched { get { return DiskLog.Last(Folder) != last || DiskLog.Last(Items) != lastItems; } }

        /// <summary>A file has come under this number, or has left; told by whoever moved it.</summary>
        public void Came(int n, long reference) { lying[n] = reference; }
        public void Left(int n) { lying.Remove(n); }

        public long ItemsNumber { get { return ItemsReference & 0xFFFFFFFFFFFFL; } }
        public long ItemsReference { get { return QuarantineContent.ReferenceOf(Items); } }

        /// <summary>`told`: the journal knows that it came.</summary>
        public QuarantineState StateOf(int n, bool told)
        {
            long there;
            QuarantineThing t = Meta == null ? null : Meta.Thing(n);
            // It is a file of this number and no other than the description says.
            if (lying.TryGetValue(n, out there) && (t == null || there != t.Reference)) return QuarantineState.Unknown;
            QuarantineGroupLog.Word w = WordOf(n);
            return QuarantineGroupLog.StateOf(lying.ContainsKey(n), w == null ? null : w.What, told || (Seal != null && Seal.Of(n) != null));
        }

        /// <summary>The last that was said of it; null = nothing.</summary>
        public QuarantineGroupLog.Word WordOf(int n) { return log == null ? null : log.Of(n); }

        /// <summary>The thing as an entry of its own would be; null = neither the folder nor the description knows of one.</summary>
        public QuarantineEntry Entry(string id, int n)
        {
            QuarantineThing t = Meta == null ? null : Meta.Thing(n);
            long there;
            if (!lying.TryGetValue(n, out there) && t == null) return null;
            QuarantineEntry e = new QuarantineEntry();
            e.Id = id;
            e.Group = this;
            e.N = n;
            e.Item = there;
            e.State = StateOf(n, false);
            if (e.State == QuarantineState.Unknown) return e;
            e.Meta = Meta.Of(t);
            e.MetaHash = MetaHash;
            e.Last = last;
            return e;
        }

        /// <summary>All of it as one thing nobody here touches: its description is gone, or something lies in it that is not ours. null = it is as it should be.</summary>
        public QuarantineEntry Whole()
        {
            if (!Anything || (Meta != null && strange == 0)) return null;
            QuarantineEntry e = new QuarantineEntry();
            e.Id = Id;
            e.Group = this;
            e.N = -1;
            e.Item = -1;
            e.State = QuarantineState.Unknown;
            return e;
        }

        /// <summary>
        /// The numbers of what lies there, and of what left while the journal does not know it yet: until then nobody may say that they are
        /// gone for some other reason. One number for all of it, when nobody can tell them apart.
        /// </summary>
        public void Ids(List<string> ids)
        {
            if (Whole() != null) ids.Add(Id);
            if (Meta == null) return;
            foreach (int n in lying.Keys) ids.Add(QuarantineGroupId.Of(Id, n));
            if (log == null) return;
            foreach (int n in log.Told) if (!lying.ContainsKey(n) && log.Of(n).What != QuarantineGroupLog.Closed && Meta.Thing(n) != null) ids.Add(QuarantineGroupId.Of(Id, n));
        }

        /// <summary>`below`: the rest of a path behind the folder of the group. null = that is no thing of it.</summary>
        public string Origin(string below)
        {
            string[] names = below.Split('\\');
            int n = names.Length == 3 && names[1] == QuarantineMeta.Item ? QuarantineGroupId.Named(names[2]) : -1;
            QuarantineThing t = n < 0 || Meta == null ? null : Meta.Thing(n);
            return t == null ? null : Meta.PathOf(t);
        }

        // ------------------------------------------------------------ what happened to them

        /// <summary>
        /// What is about to happen to these things, or that the journal knows how it ended; `lasting` = on the disk when this returns. `notes`:
        /// as in QuarantineGroupLog.Add. What fails here has not been said, so what it was about must not happen.
        /// </summary>
        public void Say(string what, IEnumerable<int> things, IDictionary<int, object> notes, bool lasting)
        {
            if (log == null) Anew();
            FileStream f = Writing();
            f.Seek(log.End, SeekOrigin.Begin);
            byte[] lines = log.Add(what, Tickets.NowMs(), things, notes);
            f.Write(lines, 0, lines.Length);
            f.Flush();
            if (lasting) Settle();
        }

        FileStream Writing()
        {
            if (writing != null) return writing;
            SafeFileHandle h;
            int status;
            for (int i = 1; ; i++)
            {
                status = NtFile.OpenExact(Folder, QuarantineGroupLog.File, Native.FILE_WRITE_DATA | Native.FILE_READ_ATTRIBUTES, NtFile.FILE_OPEN, NtFile.FILE_NON_DIRECTORY_FILE | NtFile.FILE_OPEN_REPARSE_POINT, 1, out h);
                // As in `List`.
                if (status != NtFile.STATUS_SHARING_VIOLATION || i == Tries) break;
                System.Threading.Thread.Sleep(WaitMs);
            }
            if (status == NtFile.STATUS_SHARING_VIOLATION) throw new IOException("inny program trzyma spis rzeczy przeniesionych razem", unchecked((int)0x80070000) | InUse);
            if (status < 0) throw NtFile.IoError(status, QuarantineGroupLog.File);
            return writing = new FileStream(h, FileAccess.Write, 1, false);
        }

        /// <summary>All that was done on its disk until now is there for good when this returns.</summary>
        public void Settle()
        {
            // A list somebody has taken, or that says nothing, is no reason to wait for nothing.
            if (log == null) Anew();
            DiskFlush.Lasting(Writing().SafeFileHandle);
        }

        /// <summary>
        /// For a removal: there is a list to say it in, with room for it also on a disk that is full. rs-admin may not make one, because
        /// Windows would not be its owner, and then the service would not believe it.
        /// </summary>
        public void NeedList()
        {
            if (log == null) Anew();
            else Tidily(Tighten);
        }
        public bool Lists { get { return log != null; } }

        /// <summary>What was said in all of these, on one disk, is there for good when this returns, with one wait.</summary>
        public static void Settle(List<QuarantineGroup> all) { DiskFlush.Lasting(all.ConvertAll<SafeFileHandle>(delegate(QuarantineGroup g) { return g.Writing().SafeFileHandle; }).ToArray()); }

        /// <summary>Apart from these there is nothing that has left and of which the journal does not know how it ended.</summary>
        public bool Known(HashSet<int> over)
        {
            if (log != null) foreach (int n in log.Told) if (!lying.ContainsKey(n) && !over.Contains(n) && log.Of(n).What != QuarantineGroupLog.Closed) return false;
            return true;
        }

        /// <summary>All that lies there is whole and known, nothing is said of it, and of what has left the journal knows how it ended.</summary>
        public bool Finished
        {
            get
            {
                if (!Anything || Whole() != null || !Known(new HashSet<int>())) return false;
                foreach (int n in lying.Keys) if (WordOf(n) != null || StateOf(n, false) != QuarantineState.Held) return false;
                return true;
            }
        }

        /// <summary>As `Over`, for rs-admin: the service makes the list shorter when it has grown long.</summary>
        public void Closed(IEnumerable<int> things) { Tidily(delegate() { Say(QuarantineGroupLog.Closed, things, null, false); }); }

        /// <summary>The journal knows how it ended with these. Without this line the next look into the journal would only find the same once more.</summary>
        public void Over(IEnumerable<int> things)
        {
            Tidily(delegate()
            {
                Say(QuarantineGroupLog.Closed, things, null, false);
                Tighten();
            });
        }

        /// <summary>
        /// Once nothing is on its way: a list that grew long, or has hardly any room left in its place on the disk, is written anew.
        /// </summary>
        void Tighten()
        {
            if (log != null && log.Length - log.End >= Spare && log.Length < QuarantineGroupLog.Long) return;
            Anew();
        }

        /// <summary>Nothing of what was about to happen to the things that lie there did. Without this it would only look so once they are gone.</summary>
        public void Unsay()
        {
            if (log != null) foreach (int n in lying.Keys) if (log.Of(n) != null)
            {
                Tidily(Anew);
                return;
            }
        }

        void Tidily(Action work)
        {
            try { work(); }
            catch (IOException e) { Log.Warn("grupa w kwarantannie " + Id + ": " + e.Message); }
            catch (Win32Exception e) { Log.Warn("grupa w kwarantannie " + Id + ": " + e.Message); }
        }

        /// <summary>
        /// With the last words only. The old one is there until the new one is on the disk, and then the new one takes its name. A disk
        /// without room for a second one gets it in the place of the old one, or there would soon be no way back for anything that lies
        /// here. A loss of power in that moment can take words the journal has as well (QuarantineGroupTidy).
        /// </summary>
        void Anew()
        {
            QuarantineGroupLog next;
            byte[] b = (log ?? QuarantineGroupLog.Read(new byte[0])).Anew(lying.ContainsKey, out next);
            Rest();
            try { Replaced(b); }
            catch (Exception e)
            {
                QuarantineFile.Remove(Folder, Fresh);
                b = log == null || !DiskFull.Is(e) ? null : next.Within(b, log.Length);
                if (b == null) throw;
                FileStream f = Writing();
                f.Seek(0, SeekOrigin.Begin);
                f.Write(b, 0, b.Length);
                f.Flush();
                DiskFlush.Lasting(f.SafeFileHandle);
            }
            log = next;
        }

        void Replaced(byte[] b)
        {
            QuarantineFile.Remove(Folder, Fresh);
            using (FileStream f = Sent(Folder, Fresh, b))
            {
                DiskFlush.Lasting(f.SafeFileHandle);
                int status = NtFile.Replace(f.SafeFileHandle, QuarantineGroupLog.File);
                if (status < 0) throw NtFile.Error(status, QuarantineGroupLog.File);
            }
        }

        // ------------------------------------------------------------ the end, and its rights

        /// <summary>
        /// The folder with everything the program itself wrote into it, when nothing lies in it any more. false = something does: whatever
        /// could not go stays, and it is still a group.
        /// </summary>
        internal bool Remove(SafeFileHandle store)
        {
            Rest();
            if (Items != null) Items.Dispose();
            Items = null;
            if (!Gone(Folder, QuarantineMeta.Item)) return false;
            QuarantinePoints.At("group.drop.item");
            foreach (string name in new[] { QuarantineMeta.File, QuarantineGroupMeta.Copy, Fresh, QuarantineGroupLog.File })
            {
                QuarantineFile.Remove(Folder, name);
                QuarantinePoints.At("group.drop." + name);
            }
            Folder.Dispose();
            return Gone(store, Id);
        }

        static bool Gone(SafeFileHandle at, string name)
        {
            SafeFileHandle h;
            int status = NtFile.OpenExact(at, name, Native.DELETE | Native.FILE_READ_ATTRIBUTES, NtFile.FILE_OPEN, QuarantineContent.FolderOptions, Native.SHARE_ALL, out h);
            if (status == NtFile.STATUS_OBJECT_NAME_NOT_FOUND) return true;
            if (status >= 0) using (h) status = NtFile.DeleteNow(h);
            if (status >= 0) return true;
            Log.Warn("folder grupy w kwarantannie „" + name + "” został: " + NtFile.Error(status, "usunięcie").Message);
            return false;
        }

        /// <summary>
        /// As QuarantineStore.Mend, for all that makes the group. `folder`: opened with WRITE_DAC. false = it is not a group. What is missing
        /// does not matter: each of its files can be lost and the things still go back.
        /// </summary>
        internal static bool Mend(SafeFileHandle folder, string id, string rights)
        {
            if (!Is(folder, id)) return false;
            if (!QuarantineFile.OfWindows(folder)) return true;
            string why = Folders.Distrust(folder);
            List<string> files = new List<string>();
            foreach (string name in new[] { QuarantineMeta.File, QuarantineGroupMeta.Copy, QuarantineGroupLog.File })
            {
                bool ours;
                if (!QuarantineFile.Exists(folder, name)) continue;
                string loose = QuarantineFile.Loose(folder, name, out ours);
                // Whoever owns it can write to it whatever its rights say, so it counts for nothing, and the rest can still be ours.
                if (!ours) continue;
                files.Add(name);
                why = why ?? loose;
            }
            SafeFileHandle items;
            int status = NtFile.OpenExact(folder, QuarantineMeta.Item, Native.WRITE_DAC | Look, NtFile.FILE_OPEN, QuarantineContent.FolderOptions, Native.SHARE_ALL, out items);
            if (status < 0 && status != NtFile.STATUS_OBJECT_NAME_NOT_FOUND && status != NtFile.STATUS_NOT_A_DIRECTORY) throw NtFile.Error(status, "rzeczy grupy");
            using (items)
            {
                if (items != null)
                {
                    if (!QuarantineFile.OfWindows(items)) return true;
                    why = why ?? Folders.Distrust(items);
                }
                if (why == null) return true;
                Folders.SetRights(folder, rights);
                if (items != null) Folders.SetRights(items, rights);
                // As in QuarantineStore.Mend.
                if (items != null) DiskLog.End(items);
            }
            foreach (string name in files) QuarantineFile.Close(folder, name, rights);
            DiskLog.End(folder);
            Log.Warn("grupa w kwarantannie " + id + " dostała z powrotem swoje uprawnienia, było: " + why);
            return true;
        }
    }
}
