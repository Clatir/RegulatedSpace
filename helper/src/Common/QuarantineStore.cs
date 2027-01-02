// The folder of the quarantine on one disk and the entries in it: one folder per thing, with the thing itself under the name
// „item” and its description beside it. Everything is opened by handles, from the root of the disk down.
using System;
using System.Collections.Generic;
using System.ComponentModel;
using System.IO;
using System.Text;
using Microsoft.Win32.SafeHandles;

namespace RegulatedSpace
{
    public sealed class QuarantineEntry : IDisposable
    {
        public string Id;
        public SafeFileHandle Folder;
        /// <summary>null = there is none, or it is not one the service has written.</summary>
        public QuarantineMeta Meta;
        /// <summary>QuarantineMeta.HashOf the very text `Meta` was read from.</summary>
        public string MetaHash;
        /// <summary>Its seal, once QuarantineSeal.Broken has found it whole; a new one is made of nothing else.</summary>
        public Dictionary<string, object> Seal;
        public QuarantineState State;
        /// <summary>The number of „item” in the file table; 0 = there is none.</summary>
        public long Item;
        /// <summary>The last change of the folder of the entry (DiskLog) from before its rights were checked: another one later, and somebody may have been let in.</summary>
        public long Last;
        /// <summary>It lies in this group under the number `N`, and `Folder` is null; the group is closed with its store. null = it has a folder of its own.</summary>
        public QuarantineGroup Group;
        public int N;

        /// <summary>
        /// When its description was read nobody had it open to write to it. Whoever had could go on and no log would tell of it
        /// (QuarantineMemory): a change is noted once for as long as the file is open.
        /// </summary>
        public bool Quiet;

        /// <summary>The folder the thing itself lies in, and its name there.</summary>
        public SafeFileHandle Place { get { return Group == null ? Folder : Group.Items; } }
        public string Name { get { return Group == null ? QuarantineMeta.Item : QuarantineGroupId.NameOf(N); } }

        /// <summary>It can be put back or removed.</summary>
        public bool Kept { get { return State == QuarantineState.Held || State == QuarantineState.PartlyPurged; } }

        public void Dispose()
        {
            if (Folder != null) Folder.Dispose();
        }
    }

    /// <summary>Sentences for the person about what could not be read or is not used; null in its place = nobody asks. Entries are read several at a time.</summary>
    public sealed class QuarantineGaps
    {
        /// <summary>More would push the things themselves out of an answer, and anybody may lay thousands of folders of these names on a disk.</summary>
        public const int Most = 50;

        /// <summary>What may well be a thing of the quarantine, and what is only named like one.</summary>
        public readonly List<string> Ours = new List<string>(), Strange = new List<string>();
        /// <summary>Those of them that got no sentence any more.</summary>
        public int More;
        readonly Func<string, bool> others;
        HashSet<string> known;
        bool asked;

        /// <summary>`others`: this path lies with another account, so nobody here is told of it.</summary>
        public QuarantineGaps(Func<string, bool> others) { this.others = others; }

        public bool OfOthers(string path) { return others(path); }

        /// <summary>`sentence` is made, and what it needs read, only while there is room for it.</summary>
        public void Add(bool ours, Func<string> sentence)
        {
            lock (Ours)
            {
                List<string> all = ours ? Ours : Strange;
                if (all.Count < Most) all.Add(sentence());
                else More++;
            }
        }

        /// <summary>QuarantineStore.Known, read once for all of them.</summary>
        public HashSet<string> Known()
        {
            lock (Ours)
            {
                if (!asked) known = QuarantineStore.Known();
                asked = true;
                return known;
            }
        }
    }

    public sealed class QuarantineStore : IDisposable
    {
        const string Rights = "O:SYG:SYD:PAI(A;OICI;FA;;;SY)(A;OICI;FA;;;BA)";
        const uint Look = Native.FILE_READ_DATA | Native.FILE_TRAVERSE | Native.FILE_READ_ATTRIBUTES | Native.READ_CONTROL;
        const uint FolderOptions = QuarantineContent.FolderOptions;
        const int AsideDigits = 8;
        const long MostMeta = 4 * 1024 * 1024, MostContent = 512L * 1024 * 1024;
        /// <summary>A description of somebody else is read only for one path in it.</summary>
        const long MostForeign = 256 * 1024, MostForeignGroup = 1024 * 1024;

        public readonly VolumeFacts Volume;
        readonly string testRoot;
        readonly SafeFileHandle folder;
        /// <summary>QuarantineMeta.Path of the entries `Origin` was asked about.</summary>
        readonly Dictionary<string, string> origins = new Dictionary<string, string>();
        /// <summary>Several things may be counted at once, and all of them ask for the same store.</summary>
        readonly object asked = new object();
        /// <summary>The groups that were opened, null = under this number lies none; for as long as this store, or until `Forget`.</summary>
        readonly Dictionary<string, QuarantineGroup> groups = new Dictionary<string, QuarantineGroup>();
        string home;
        /// <summary>The caller holds the lock, so none of ours is writing in a group, and nobody is stopped by looking who is.</summary>
        public volatile bool Locked;

        QuarantineStore(VolumeFacts volume, string testRoot, SafeFileHandle folder)
        {
            Volume = volume;
            this.testRoot = testRoot;
            this.folder = folder;
        }

        /// <summary>
        /// Now, for a disk can fill up while many things go back: a cluster for each of the marks on their way would not be missed here.
        /// Some disks have clusters of 2 MB. false also when Windows does not say.
        /// </summary>
        public bool Roomy
        {
            get
            {
                const long spare = 64L << 20, clusters = 256;
                ulong available, total, free;
                return Native.GetDiskFreeSpaceEx(Volume.Root, out available, out total, out free) && available > (ulong)Math.Max(spare, clusters * Volume.ClusterBytes);
            }
        }

        static string FolderName { get { return QuarantineRules.FolderName + (Names.Test ? " Test" : ""); } }
        static string AsideName { get { return FolderName + ".obcy-"; } }

        // ------------------------------------------------------------ which disks

        /// <summary>The disk of the letter, or a refusal that says the quarantine does not work there.</summary>
        public static VolumeFacts NeedVolume(string letter)
        {
            try { return Volumes.NeedInternalNtfs(letter); }
            catch (Refusal e)
            {
                // The service does not see the letters of network disks: they belong to the account.
                if (e.Code == Codes.Missing) throw new Refusal(e.Code, e.Message + " Jeśli to dysk sieciowy, kwarantanna tam nie działa.");
                if (e.Code != Codes.Refused) throw;
                throw new Refusal(e.Code, e.Message + " Kwarantanna tam nie działa, więc nic nie zostało przeniesione.");
            }
        }

        /// <summary>
        /// Every disk that has a quarantine now; the caller disposes them. A disk that could not be looked at gets a sentence in
        /// `gaps`, and so does every thing in a folder that is not used: what lies there must not seem to be gone.
        /// </summary>
        public static List<QuarantineStore> All(string testRoot, QuarantineGaps gaps)
        {
            List<QuarantineStore> all = new List<QuarantineStore>();
            uint letters = Native.GetLogicalDrives();
            for (int i = 0; i < 26; i++)
            {
                string letter = ((char)('A' + i)).ToString();
                if ((letters & (1u << i)) == 0 || (testRoot != null && !testRoot.StartsWith(letter, StringComparison.OrdinalIgnoreCase))) continue;
                VolumeFacts v;
                try { v = Volumes.NeedInternalNtfs(letter); }
                catch (Refusal e)
                {
                    // The other codes mean a disk that cannot have a quarantine at all.
                    if (gaps != null && e.Code == Codes.Failed && !Unformatted(letter)) gaps.Ours.Add(e.Message + " Nie wiadomo, co leży na nim w kwarantannie.");
                    continue;
                }
                try
                {
                    QuarantineStore s = Open(v, testRoot, false, gaps);
                    if (s != null) all.Add(s);
                }
                catch (Win32Exception e) { Unread(letter, e, gaps); }
                catch (Refusal e) { Unread(letter, e, gaps); }
                if (gaps == null) continue;
                try { Aside(v, testRoot, gaps); }
                catch (Win32Exception e) { Log.Warn("odłożone na " + letter + ": " + e.Message); }
                catch (Refusal e) { Log.Warn("odłożone na " + letter + ": " + e.Message); }
            }
            return all;
        }

        /// <summary>
        /// What had the name of the quarantine and got another one from `SetAside`: it is not ours, so it only gets a sentence, and
        /// so does whatever in it looks like a thing of the quarantine.
        /// </summary>
        static void Aside(VolumeFacts v, string testRoot, QuarantineGaps gaps)
        {
            string place = PlaceOf(testRoot);
            SafeFileHandle top;
            int status = NtFile.Open(null, v.Device + "\\" + place, Look, NtFile.FILE_OPEN, FolderOptions, Native.SHARE_ALL, null, out top);
            if (status < 0) throw NtFile.Error(status, "miejsce kwarantanny");
            using (top)
                foreach (FolderItem i in QuarantineContent.List(top))
                {
                    if (!i.Name.StartsWith(AsideName, StringComparison.OrdinalIgnoreCase) || !SetAsideByUs(i.Name.Substring(AsideName.Length))) continue;
                    SafeFileHandle h;
                    string why = null, full = v.Letter + ":\\" + place + i.Name;
                    if (NtFile.OpenExact(top, i.Name, Look, NtFile.FILE_OPEN, QuarantineContent.OpenOptions, Native.SHARE_ALL, out h) >= 0)
                        using (h)
                            try
                            {
                                why = Folders.Distrust(h);
                                uint tag, attributes = Folders.Attributes(h, out tag);
                                if ((attributes & (Native.ATTR_REPARSE | Native.ATTR_DIRECTORY)) == Native.ATTR_DIRECTORY) Tell(h, full, gaps);
                            }
                            catch (Win32Exception e) { Log.Warn(i.Name + ": " + e.Message); }
                    gaps.Add(false, delegate() { return "„" + full + "” miało nazwę folderu kwarantanny, ale nie wiadomo, kto to założył" + (why == null ? "" : " (" + why + ")")
                        + ". Dlatego program nadał temu inną nazwę, nie używa tego i niczego tam nie rusza. Sprawdź to w Eksploratorze."; });
                }
        }

        /// <summary>The end of a name `SetAside` gives. Anybody may make other names on a disk, and they do not get into a sentence.</summary>
        static bool SetAsideByUs(string end)
        {
            if (end.Length != AsideDigits) return false;
            foreach (char c in end) if ((c < '0' || c > '9') && (c < 'a' || c > 'f')) return false;
            return true;
        }

        static void Unread(string letter, Exception e, QuarantineGaps gaps)
        {
            Log.Warn("kwarantanna na " + letter + ": " + e.Message);
            if (gaps != null) gaps.Ours.Add("Dysk " + letter + ": folderu kwarantanny nie udało się odczytać (" + e.Message + "). To, co w nim jest, nadal tam leży.");
        }

        /// <summary>„” or the place of the test with a backslash at its end, without the letter.</summary>
        static string PlaceOf(string testRoot)
        {
            return testRoot == null || testRoot.Length <= 3 ? "" : testRoot.Substring(3).TrimEnd('\\') + "\\";
        }

        /// <summary>The full path of the folder of the quarantine, for a sentence.</summary>
        string FullName { get { return Volume.Letter + ":\\" + PlaceOf(testRoot) + FolderName; } }

        /// <summary>A sentence for each thing in a folder the program does not use.</summary>
        static void Tell(SafeFileHandle folder, string full, QuarantineGaps gaps)
        {
            List<string> ids = Entries(QuarantineContent.List(folder));
            if (ids.Count == 0) return;
            HashSet<string> known = gaps.Known();
            foreach (string id in ids) gaps.Add(known == null || known.Contains(id), delegate() { return Foreign(folder, id, full, null, gaps); });
        }

        /// <summary>
        /// What the journal says lies in the quarantine, and the groups these things would lie in; null = it cannot be read or has lost its
        /// older half, so nobody can say of a thing that it was never one of these.
        /// </summary>
        internal static HashSet<string> Known()
        {
            try
            {
                QuarantineTold told = new QuarantineTold(QuarantineJournal.Read());
                if (told.Short) return null;
                HashSet<string> kept = told.Kept();
                foreach (string id in new List<string>(kept))
                {
                    string group = Tickets.ValidId(id) ? QuarantineGroupId.GroupOf(id) : null;
                    if (group != null) kept.Add(group);
                }
                return kept;
            }
            catch (IOException e) { Log.Warn("dziennik: " + e.Message); }
            catch (UnauthorizedAccessException e) { Log.Warn("dziennik: " + e.Message); }
            return null;
        }

        /// <summary>
        /// Nothing that lies here was ever a thing of this quarantine: any account may make a folder of this name before the
        /// program does, and that must not keep the quarantine closed. Whose it is does not say so alone, because a person may
        /// take over what is ours; the journal, which nobody else writes, does.
        /// </summary>
        static bool Planted(QuarantineStore s, QuarantineGaps gaps)
        {
            HashSet<string> known = gaps == null ? Known() : gaps.Known();
            if (known == null) return false;
            foreach (string id in Entries(QuarantineContent.List(s.folder)))
            {
                SafeFileHandle h;
                if (known.Contains(id) || NtFile.OpenExact(s.folder, id, Native.FILE_READ_ATTRIBUTES | Native.READ_CONTROL, NtFile.FILE_OPEN, QuarantineContent.OpenOptions, Native.SHARE_ALL, out h) < 0) return false;
                using (h) if (QuarantineFile.OfWindows(h)) return false;
            }
            return true;
        }

        /// <summary>
        /// Where a thing lies that the program neither gives back nor removes, or a whole group of them, and where it came from. That is read
        /// from a file anybody may have written, so it is only words.
        /// </summary>
        static string Foreign(SafeFileHandle folder, string id, string full, string why, QuarantineGaps gaps)
        {
            const int most = 300;
            string from = null, place = id + "\\" + QuarantineMeta.Item;
            int many = 0;
            SafeFileHandle h;
            if (NtFile.OpenExact(folder, id, Look, NtFile.FILE_OPEN, FolderOptions, Native.SHARE_ALL, out h) >= 0) using (h) from = FromOf(h, id, -1, out many);
            else if (QuarantineGroupId.GroupOf(id) != null && NtFile.OpenExact(folder, QuarantineGroupId.GroupOf(id), Look, NtFile.FILE_OPEN, FolderOptions, Native.SHARE_ALL, out h) >= 0)
            {
                int n = QuarantineGroupId.NumberOf(id);
                place = QuarantineGroupId.GroupOf(id) + "\\" + QuarantineMeta.Item + "\\" + QuarantineGroupId.NameOf(n);
                using (h) from = FromOf(h, QuarantineGroupId.GroupOf(id), n, out many);
            }
            if (from != null) from = full.Substring(0, 2) + from;
            bool others = from != null && gaps.OfOthers(from);
            string begin = "Program nie przywróci ani nie usunie rzeczy z „" + full + "\\" + place + "”" + (why == null ? "" : ", bo " + why) + ". ";
            if (many > 1) return begin + "Według opisu " + (others ? "należą do innego konta Windowsa." : "było ich " + many + ", na przykład „" + QuarantineWords.Shown(from, most) + "”.") + " Nadal tam leżą: możesz je skopiować w Eksploratorze.";
            return begin + (from == null ? "Nie wiadomo, skąd pochodzi." : others ? "Według opisu należy do innego konta Windowsa." : "Według opisu pochodzi z „" + QuarantineWords.Shown(from, most) + "”.") + " Nadal tam leży: możesz ją skopiować w Eksploratorze.";
        }

        /// <summary>The path in the description without the letter; null = there is none to be read. `n`: a thing of a group; -1 = all of what lies there, and `many` says how many a group had.</summary>
        static string FromOf(SafeFileHandle folder, string id, int n, out int many)
        {
            many = 1;
            try
            {
                if (QuarantineGroupId.IsGroup(id))
                {
                    string hash;
                    QuarantineGroupMeta all = QuarantineGroupMeta.Read(id, null, delegate(string name) { return QuarantineFile.ReadAny(folder, name, MostForeignGroup); }, out hash);
                    if (all != null)
                    {
                        if (n < 0) many = all.Things.Count;
                        QuarantineThing t = n < 0 ? all.Things[0] : all.Thing(n);
                        return t == null ? null : all.PathOf(t);
                    }
                }
                return QuarantineMeta.Parse(new UTF8Encoding(false, true).GetString(QuarantineFile.ReadAny(folder, QuarantineMeta.File, MostForeign) ?? new byte[0]).TrimEnd('\n'), id).Path;
            }
            catch (FormatException) { }
            catch (DecoderFallbackException) { }
            catch (IOException) { }
            catch (UnauthorizedAccessException) { }
            catch (Win32Exception) { }
            return null;
        }

        internal static List<string> Entries(List<FolderItem> items)
        {
            List<string> ids = new List<string>();
            foreach (FolderItem i in items) if (IsEntry(i)) ids.Add(i.Name);
            return ids;
        }

        static bool IsEntry(FolderItem i) { return (i.Attributes & Native.ATTR_DIRECTORY) != 0 && Tickets.ValidId(i.Name); }

        /// <summary>A partition with a letter and nothing on it that Windows knows, so no quarantine either.</summary>
        static bool Unformatted(string letter)
        {
            const int unrecognizedVolume = 1005;
            StringBuilder label = new StringBuilder(261), fs = new StringBuilder(261);
            uint serial, max, flags;
            return !Native.GetVolumeInformation(letter + ":\\", label, 261, out serial, out max, out flags, fs, 261) && System.Runtime.InteropServices.Marshal.GetLastWin32Error() == unrecognizedVolume;
        }

        /// <summary>For rs-setup: null = nothing lies in the quarantine of any disk, otherwise what does or what could not be checked.</summary>
        public static string Kept(string testRoot)
        {
            // Read only by the log of the administrator.
            QuarantineGaps gaps = new QuarantineGaps(delegate(string path) { return false; });
            List<QuarantineStore> stores = All(testRoot, gaps);
            try
            {
                foreach (QuarantineStore s in stores)
                    foreach (string id in s.Ids(gaps))
                        using (QuarantineEntry e = s.OpenOrTell(id, gaps)) if (e != null && e.Item != 0) return "na dysku " + s.Volume.Letter + ": leży " + id;
            }
            finally { foreach (QuarantineStore s in stores) s.Dispose(); }
            return gaps.Ours.Count > 0 ? gaps.Ours[0] : null;
        }

        // ------------------------------------------------------------ the folder

        internal static SafeFileHandle Top(VolumeFacts v, string testRoot)
        {
            SafeFileHandle root = PathGuard.OpenRoot(v);
            if (testRoot == null || testRoot.Length <= 3) return root;
            using (root)
            {
                SafeFileHandle top;
                int status = NtFile.Open(root, testRoot.Substring(3), Look, NtFile.FILE_OPEN, FolderOptions, Native.SHARE_ALL, null, out top);
                if (status < 0) throw NtFile.Error(status, "miejsce testu");
                return top;
            }
        }

        /// <summary>
        /// null = there is no quarantine on this disk. A folder, file or link of somebody else under this name is never used;
        /// with `create` it gets another name and a new one is made.
        /// </summary>
        public static QuarantineStore Open(VolumeFacts v, string testRoot, bool create)
        {
            return Open(v, testRoot, create, null);
        }

        /// <summary>`gaps` hear about things in a folder that is not used.</summary>
        static QuarantineStore Open(VolumeFacts v, string testRoot, bool create, QuarantineGaps gaps)
        {
            using (SafeFileHandle top = Top(v, testRoot))
            {
                for (int attempt = 0; attempt < 5; attempt++)
                {
                    SafeFileHandle h;
                    int status = NtFile.Open(top, FolderName, Look, NtFile.FILE_OPEN, QuarantineContent.OpenOptions, Native.SHARE_ALL, null, out h);
                    if (status >= 0)
                    {
                        string why;
                        try { why = Folders.Distrust(h); }
                        catch (Win32Exception e) { why = e.Message; }
                        if (why == null) return new QuarantineStore(v, testRoot, h);
                        QuarantineStore s = new QuarantineStore(v, testRoot, h);
                        bool ours = false;
                        try
                        {
                            bool entries;
                            ours = Mended(top, s, why, out entries);
                            if (ours) return s;
                            Log.Warn("folder kwarantanny na " + v.Letter + " nie jest nasz: " + why);
                            bool planted = entries && (create || gaps != null) && Planted(s, gaps);
                            // Another name would only make harder to find what somebody has in it.
                            if (entries && create && !planted) throw new Refusal(Codes.Refused, "Folder „" + s.FullName + "” ma zmienione uprawnienia (" + why + "), a w środku leżą rzeczy z kwarantanny. Program go nie używa, więc nic nie zostało przeniesione. Skopiuj stamtąd to, czego potrzebujesz, usuń ten folder i spróbuj jeszcze raz.");
                            if (entries && gaps != null)
                            {
                                (planted ? gaps.Strange : gaps.Ours).Add("Dysk " + v.Letter + ": folder kwarantanny ma zmienione uprawnienia (" + why + "), więc program go nie używa. To, co w nim jest, nadal tam leży.");
                                Tell(h, s.FullName, gaps);
                            }
                            if (!create) return null;
                        }
                        finally { if (!ours) h.Dispose(); }
                        SetAside(top, v, why);
                        continue;
                    }
                    if (status != NtFile.STATUS_OBJECT_NAME_NOT_FOUND) throw NtFile.Error(status, "folder kwarantanny");
                    if (!create) return null;
                    status = NtFile.Open(top, FolderName, Look | Native.FILE_WRITE_ATTRIBUTES, NtFile.FILE_CREATE, FolderOptions, Native.SHARE_ALL, Folders.Descriptor(Rights), out h);
                    if (status == NtFile.STATUS_OBJECT_NAME_COLLISION) continue;
                    if (status < 0) throw NtFile.Error(status, "folder kwarantanny");
                    QuarantineFile.Hide(h);
                    return new QuarantineStore(v, testRoot, h);
                }
                throw new Refusal(Codes.Failed, "Inny program ciągle zajmuje folder kwarantanny na dysku " + v.Letter + ":.");
            }
        }

        /// <summary>
        /// Explorer gives an account that wants to look into the folder the right to change it. While Windows owns it, or with a
        /// thing of ours inside, it is still our folder, so it gets its rights back; every entry has rights of its own and is
        /// checked on its own. false = it is not ours; `entries` = something in it looks like an entry.
        /// </summary>
        static bool Mended(SafeFileHandle top, QuarantineStore s, string why, out bool entries)
        {
            entries = false;
            uint tag;
            uint attributes = Folders.Attributes(s.folder, out tag);
            if ((attributes & Native.ATTR_REPARSE) != 0 || (attributes & Native.ATTR_DIRECTORY) == 0) return false;
            List<string> ids = Entries(QuarantineContent.List(s.folder));
            entries = ids.Count > 0;
            bool ours = QuarantineFile.OfWindows(s.folder);
            for (int i = 0; i < ids.Count && !ours; i++) ours = s.Described(ids[i]);
            if (!ours) return false;
            SafeFileHandle own;
            int status = NtFile.Open(top, FolderName, Native.WRITE_DAC | Native.WRITE_OWNER | Native.FILE_READ_ATTRIBUTES, NtFile.FILE_OPEN, FolderOptions, Native.SHARE_ALL, null, out own);
            if (status < 0) throw NtFile.Error(status, "uprawnienia folderu");
            using (own)
            {
                if (QuarantineContent.ReferenceOf(own) != QuarantineContent.ReferenceOf(s.folder)) throw new Refusal(Codes.Failed, "inny program podmienia folder");
                if (QuarantineFile.OfWindows(s.folder)) Folders.SetRights(own, Rights);
                else Folders.SetSecurity(own, Rights);
            }
            string still = Folders.Distrust(s.folder);
            if (still != null) throw new Refusal(Codes.Failed, "uprawnień folderu nie udało się przywrócić: " + still);
            Log.Warn("folder kwarantanny na " + s.Volume.Letter + " dostał z powrotem swoje uprawnienia, było: " + why);
            return true;
        }

        /// <summary>A folder in the quarantine with a description only Windows could have written.</summary>
        bool Described(string name)
        {
            try
            {
                QuarantineGroup g = Group(name);
                if (g != null) return g.Meta != null;
            }
            catch (Win32Exception e)
            {
                Log.Warn("grupa w kwarantannie " + name + ": " + e.Message);
                return false;
            }
            using (QuarantineEntry e = OpenOrTell(name, null)) return e != null && e.Meta != null;
        }

        static void SetAside(SafeFileHandle top, VolumeFacts v, string why)
        {
            SafeFileHandle h;
            int status = NtFile.Open(top, FolderName, Native.DELETE | Native.FILE_READ_ATTRIBUTES, NtFile.FILE_OPEN, QuarantineContent.OpenOptions, Native.SHARE_ALL, null, out h);
            if (status == NtFile.STATUS_OBJECT_NAME_NOT_FOUND) return;
            if (status >= 0)
                using (h)
                {
                    string other = AsideName + Guid.NewGuid().ToString("N").Substring(0, AsideDigits);
                    status = NtFile.Rename(h, other);
                    if (status >= 0) Log.Warn("cudzy folder kwarantanny na " + v.Letter + " (" + why + ") ma teraz nazwę " + other);
                }
            if (status < 0) throw DiskFull.Refused(NtFile.Error(status, "zmiana nazwy"), v.Letter, "Na dysku " + v.Letter + ": jest cudzy folder o nazwie kwarantanny i nie dało się go odsunąć (", ").");
        }

        public void Dispose()
        {
            Forget();
            folder.Dispose();
        }

        /// <summary>
        /// The folder goes as soon as it is empty: its name in the root of a disk then says that something lies there, and that is
        /// all an ordinary account and the uninstaller can see. Windows itself refuses to remove one that is not empty. The caller
        /// holds the lock; a store that is gone leaves the list.
        /// </summary>
        public static void Tidy(List<QuarantineStore> stores)
        {
            for (int i = stores.Count - 1; i >= 0; i--)
            {
                try { if (!stores[i].RemoveEmpty()) continue; }
                catch (Win32Exception e) { Log.Warn("pusty folder kwarantanny na " + stores[i].Volume.Letter + " został: " + e.Message); continue; }
                catch (Refusal e) { Log.Warn("pusty folder kwarantanny na " + stores[i].Volume.Letter + " został: " + e.Message); continue; }
                stores[i].Dispose();
                stores.RemoveAt(i);
            }
        }

        bool RemoveEmpty()
        {
            using (SafeFileHandle h = Again(Native.DELETE | Native.FILE_READ_ATTRIBUTES))
            {
                if (h == null) return true;
                int status = NtFile.DeleteNow(h);
                if (status == NtFile.STATUS_DIRECTORY_NOT_EMPTY) return false;
                if (status < 0) throw NtFile.Error(status, "usunięcie folderu");
                return true;
            }
        }

        /// <summary>The same folder opened by its name once more; null = it is gone, or the name belongs to another one now.</summary>
        SafeFileHandle Again(uint access)
        {
            using (SafeFileHandle top = Top(Volume, testRoot))
            {
                SafeFileHandle h;
                int status = NtFile.Open(top, FolderName, access, NtFile.FILE_OPEN, QuarantineContent.OpenOptions, Native.SHARE_ALL, null, out h);
                if (status == NtFile.STATUS_OBJECT_NAME_NOT_FOUND) return null;
                if (status < 0) throw NtFile.Error(status, "folder kwarantanny");
                bool same = false;
                try { same = QuarantineContent.ReferenceOf(h) == QuarantineContent.ReferenceOf(folder); }
                finally { if (!same) h.Dispose(); }
                return same ? h : null;
            }
        }

        /// <summary>For a list read beside an operation: the last thing has left and the folder with it, so nothing is missing.</summary>
        bool Gone()
        {
            try { using (SafeFileHandle h = Again(Native.FILE_READ_ATTRIBUTES)) return h == null; }
            catch (Win32Exception) { return false; }
            catch (Refusal) { return false; }
        }

        // ------------------------------------------------------------ the entries

        /// <summary>The numbers of all that lies here, each thing of a group by its own.</summary>
        public List<string> Ids(QuarantineGaps gaps) { return IdsIn(FolderNames(gaps)); }

        /// <summary>The same for these folders.</summary>
        public List<string> IdsIn(List<string> folders)
        {
            List<string> ids = new List<string>();
            foreach (string name in folders)
            {
                QuarantineGroup g = null;
                try { g = Group(name); }
                // Whoever opens it next by this number is told why it cannot be.
                catch (Win32Exception e) { Log.Warn("grupa w kwarantannie " + name + ": " + e.Message); }
                if (g == null) ids.Add(name);
                else g.Ids(ids);
            }
            return ids;
        }

        /// <summary>The folders in the quarantine that look like an entry or a group.</summary>
        internal List<string> FolderNames(QuarantineGaps gaps)
        {
            List<FolderItem> items = new List<FolderItem>();
            try { items = QuarantineContent.List(folder); }
            catch (Win32Exception e)
            {
                if (!Gone()) Unread(Volume.Letter, e, gaps);
            }
            return Entries(items);
        }

        /// <summary>The same, each with its number in the file table.</summary>
        public List<KeyValuePair<string, long>> FolderNumbers()
        {
            List<KeyValuePair<string, long>> all = new List<KeyValuePair<string, long>>();
            foreach (FolderItem i in QuarantineContent.List(folder)) if (IsEntry(i)) all.Add(new KeyValuePair<string, long>(i.Name, i.Reference));
            return all;
        }

        /// <summary>
        /// Held by whoever adds a name to a folder or takes one away while many threads do so in the same folder. NTFS lets in one at
        /// a time, and those who queue there wait many times longer than it would take them all one after another.
        /// </summary>
        static readonly SleepingLock Turn = new SleepingLock();

        // ------------------------------------------------------------ the groups

        /// <summary>null = no group lies under this number, or `why` it is not used.</summary>
        QuarantineGroup Group(string id, out string why)
        {
            why = null;
            if (!QuarantineGroupId.IsGroup(id)) return null;
            lock (groups)
            {
                QuarantineGroup g;
                if (groups.TryGetValue(id, out g)) return g;
                g = QuarantineGroup.Open(folder, id, Locked, out why);
                // One whose rights were changed may get them back.
                if (why == null) groups[id] = g;
                return g;
            }
        }

        public QuarantineGroup Group(string id)
        {
            string why;
            QuarantineGroup g = Group(id, out why);
            if (why != null) Log.Warn("grupa w kwarantannie " + id + ": " + why);
            return g;
        }

        /// <summary>The next one who asks about a group has it read anew.</summary>
        public void Forget()
        {
            lock (groups)
            {
                foreach (QuarantineGroup g in groups.Values) if (g != null) g.Dispose();
                groups.Clear();
            }
        }

        void Forget(string id)
        {
            lock (groups)
            {
                QuarantineGroup g;
                if (groups.TryGetValue(id, out g) && g != null) g.Dispose();
                groups.Remove(id);
            }
        }

        /// <summary>A new group, all of it on the disk before the first thing comes. `text` = `m` as it goes to the file.</summary>
        public QuarantineGroup CreateGroup(QuarantineGroupMeta m, byte[] text)
        {
            QuarantineGroup g = QuarantineGroup.Create(folder, m, text, Rights);
            lock (groups) groups[g.Id] = g;
            return g;
        }

        /// <summary>As `Clear`, for a group in which nothing lies any more.</summary>
        public void Clear(QuarantineGroup g)
        {
            if (!g.Empty) throw new InvalidOperationException("grupa nie jest pusta");
            QuarantineSeal.Remove(g.Id);
            g.Remove(folder);
            Forget(g.Id);
        }

        // ------------------------------------------------------------ one thing

        public QuarantineEntry Create()
        {
            QuarantineEntry e = new QuarantineEntry();
            e.Id = Guid.NewGuid().ToString("N");
            byte[] rights = Folders.Descriptor(Rights);
            int status;
            using (Turn.Take())
            {
                status = NtFile.Open(folder, e.Id, Look | Native.DELETE, NtFile.FILE_CREATE, FolderOptions, Native.SHARE_ALL, rights, out e.Folder);
                if (status >= 0) QuarantineFile.OneName(e.Folder);
            }
            if (status < 0) throw NtFile.Error(status, "wpis kwarantanny");
            return e;
        }

        /// <summary>As `Open`, but what cannot be read becomes a sentence for the person: the thing is still there.</summary>
        public QuarantineEntry OpenOrTell(string id, QuarantineGaps gaps)
        {
            // With many of them the waiting would add up, and then it is no operation that is just taking one away.
            const int waitMs = 50, many = 20;
            int attempts = gaps != null && gaps.Ours.Count < many ? 3 : 1;
            for (int i = 1; ; i++)
            {
                string why = null;
                QuarantineEntry e = null;
                try { e = Open(id, out why); }
                catch (Win32Exception x)
                {
                    if (Gone()) return null;
                    why = x.Message;
                }
                if (e != null && e.State == QuarantineState.Unknown) why = "jej opis jest nieczytelny, zmieniony przez kogoś innego albo go brakuje";
                if (why == null) return e;
                if (i < attempts)
                {
                    // An operation that goes on beside this takes entries away one file after another.
                    if (e != null) e.Dispose();
                    System.Threading.Thread.Sleep(waitMs);
                    continue;
                }
                Log.Warn("wpis kwarantanny " + id + ": " + why);
                if (gaps != null) gaps.Add(true, delegate() { return Foreign(folder, id, FullName, why, gaps); });
                return e;
            }
        }

        /// <summary>null = there is no such entry, or it is not a folder only Windows and administrators can change.</summary>
        public QuarantineEntry Open(string id)
        {
            string why;
            QuarantineEntry e = Open(id, out why);
            if (why != null) Log.Warn("wpis kwarantanny " + id + ": " + why);
            return e;
        }

        /// <summary>`why`: as for OpenOrTell. A healthy group is no thing itself, only what lies in it is.</summary>
        QuarantineEntry Open(string id, out string why)
        {
            string home = QuarantineGroupId.GroupOf(id);
            QuarantineGroup g = null;
            // Most things of a full quarantine lie in a group that is open already: no need to look for a folder of their own first.
            if (home != null) lock (groups) groups.TryGetValue(home, out g);
            if (g != null)
            {
                why = null;
                return g.Entry(id, QuarantineGroupId.NumberOf(id));
            }
            g = Group(id, out why);
            if (g != null) return g.Whole();
            if (why != null) return null;
            QuarantineEntry e = Alone(id, out why);
            if (e != null || why != null || home == null) return e;
            g = Group(home, out why);
            return g == null ? null : g.Entry(id, QuarantineGroupId.NumberOf(id));
        }

        /// <summary>The same for one with a folder of its own.</summary>
        QuarantineEntry Alone(string id, out string why)
        {
            why = null;
            QuarantineEntry e = new QuarantineEntry();
            e.Id = id;
            int status = NtFile.Open(folder, id, Look, NtFile.FILE_OPEN, FolderOptions, Native.SHARE_ALL, null, out e.Folder);
            if (status == NtFile.STATUS_OBJECT_NAME_NOT_FOUND || status == NtFile.STATUS_NOT_A_DIRECTORY) return null;
            if (status < 0) throw NtFile.Error(status, "wpis kwarantanny");
            bool passed = false;
            try
            {
                e.Last = DiskLog.Last(e.Folder);
                why = Folders.Distrust(e.Folder);
                if (why != null)
                {
                    why = "jej folder ma zmienione uprawnienia: " + why;
                    return null;
                }
                e.Item = ItemOf(e.Folder);
                e.Meta = MetaOf(e);
                e.State = QuarantineMeta.StateOf(e.Item != 0, e.Meta != null, QuarantineFile.Exists(e.Folder, QuarantineMeta.Restoring), QuarantineFile.Exists(e.Folder, QuarantineMeta.Purging));
                passed = true;
                return e;
            }
            finally { if (!passed) e.Dispose(); }
        }

        /// <summary>
        /// Gives an entry its rights back when somebody was let into it (Explorer again) and Windows still owns all of it. The
        /// caller holds the lock. What was written there meanwhile stays, and that is no harm: such an entry only gives a thing
        /// back where the account could put it itself (QuarantineAccess, QuarantineSeal).
        /// </summary>
        public void Mend(string id)
        {
            SafeFileHandle h;
            int status = NtFile.Open(folder, id, Look | Native.WRITE_DAC, NtFile.FILE_OPEN, FolderOptions, Native.SHARE_ALL, null, out h);
            if (status == NtFile.STATUS_OBJECT_NAME_NOT_FOUND || status == NtFile.STATUS_NOT_A_DIRECTORY)
            {
                string group = QuarantineGroupId.GroupOf(id);
                // A thousand things may ask for the same one.
                if (group == null) return;
                lock (groups) if (groups.ContainsKey(group) && groups[group] != null) return;
                Mend(group);
                Group(group);
                return;
            }
            if (status < 0) throw NtFile.Error(status, "wpis kwarantanny");
            using (h)
            {
                uint tag;
                if ((Folders.Attributes(h, out tag) & Native.ATTR_REPARSE) != 0) return;
                if (QuarantineGroupId.IsGroup(id) && QuarantineGroup.Mend(h, id, Rights)) return;
                if (!QuarantineFile.OfWindows(h)) return;
                string why = Folders.Distrust(h);
                string[] files = { QuarantineMeta.File, QuarantineMeta.Content };
                foreach (string name in files)
                {
                    bool ours;
                    string loose = QuarantineFile.Loose(h, name, out ours);
                    if (!ours) return;
                    why = why ?? loose;
                }
                if (why == null) return;
                Folders.SetRights(h, Rights);
                foreach (string name in files) QuarantineFile.Close(h, name, Rights);
                // Who let somebody in may have it open still: the next time is to be noted as well.
                DiskLog.End(h);
                Log.Warn("wpis kwarantanny " + id + " dostał z powrotem swoje uprawnienia, było: " + why);
            }
        }

        static long ItemOf(SafeFileHandle entry)
        {
            SafeFileHandle h;
            int status = NtFile.OpenExact(entry, QuarantineMeta.Item, Native.FILE_READ_ATTRIBUTES, NtFile.FILE_OPEN, QuarantineContent.OpenOptions, Native.SHARE_ALL, out h);
            if (status == NtFile.STATUS_OBJECT_NAME_NOT_FOUND) return 0;
            if (status < 0) throw NtFile.Error(status, "rzecz w kwarantannie");
            using (h) return QuarantineContent.ReferenceOf(h);
        }

        static QuarantineMeta MetaOf(QuarantineEntry e)
        {
            try
            {
                byte[] b = QuarantineFile.Read(e.Folder, QuarantineMeta.File, MostMeta, out e.Quiet);
                if (b == null) return null;
                e.MetaHash = QuarantineMeta.HashOf(b);
                return QuarantineMeta.Parse(new UTF8Encoding(false, true).GetString(b).TrimEnd('\n'), e.Id);
            }
            catch (FormatException x) { Log.Warn("wpis kwarantanny " + e.Id + ": " + x.Message); }
            catch (DecoderFallbackException x) { Log.Warn("wpis kwarantanny " + e.Id + ": " + x.Message); }
            return null;
        }

        /// <summary>What was inside when the thing came.</summary>
        public static HashSet<long> ContentOf(QuarantineEntry e)
        {
            if (e.Group != null) return new HashSet<long> { e.Meta.Reference };
            byte[] b = QuarantineFile.Read(e.Folder, QuarantineMeta.Content, MostContent);
            if (b == null) throw new Refusal(Codes.Changed, "Brakuje spisu tego, co było w środku, więc program niczego stąd nie usunie.");
            try { return QuarantineMeta.ReadContent(b); }
            catch (FormatException) { throw new Refusal(Codes.Changed, "Spis tego, co było w środku, jest uszkodzony, więc program niczego stąd nie usunie."); }
        }

        /// <summary>
        /// Removes what the program itself wrote into an entry that holds nothing any more, and then the entry. A file under any
        /// other name stays, and the folder with it.
        /// </summary>
        public void Clear(QuarantineEntry e)
        {
            if (e.Group != null) throw new InvalidOperationException("rzecz grupy nie ma własnego wpisu");
            if (e.Item != 0 && ItemOf(e.Folder) != 0) throw new InvalidOperationException("wpis nie jest pusty");
            QuarantineSeal.Remove(e.Id);
            // The marks last: while they are there, the entry still says how it ended.
            foreach (string name in new[] { QuarantineMeta.Content, QuarantineMeta.File, QuarantineMeta.Purging, QuarantineMeta.Restoring })
            {
                QuarantineFile.Remove(e.Folder, name);
                QuarantinePoints.At("clear." + name);
            }
            e.Folder.Dispose();
            SafeFileHandle h;
            int status = NtFile.Open(folder, e.Id, Native.DELETE | Native.FILE_READ_ATTRIBUTES, NtFile.FILE_OPEN, FolderOptions, Native.SHARE_ALL, null, out h);
            if (status < 0) return;
            using (h) using (Turn.Take()) status = NtFile.DeleteNow(h);
            if (status < 0) Log.Warn("wpis kwarantanny " + e.Id + " nie jest pusty");
        }

        /// <summary>Counted under the name the thing had before, so that its files with more names count as they did there.</summary>
        public static QuarantineContent Count(QuarantineEntry e, QuarantineVolume volume)
        {
            return Count(e.Place, e.Name, e.Meta, volume, 0);
        }

        /// <summary>The same for wherever the thing lies now: `name` in `folder`. `except`: as for QuarantineContent.Count.</summary>
        public static QuarantineContent Count(SafeFileHandle folder, string name, QuarantineMeta m, QuarantineVolume volume, long except)
        {
            SafeFileHandle h;
            uint access = m.Directory ? QuarantineContent.FolderAccess : Native.FILE_READ_ATTRIBUTES;
            int status = NtFile.OpenExact(folder, name, access, NtFile.FILE_OPEN, QuarantineContent.OpenOptions, Native.SHARE_ALL, out h);
            if (status < 0) throw new Refusal(Codes.Failed, "Rzecz z kwarantanny nie dała się otworzyć (" + NtFile.Error(status, "otwarcie").Message + ").");
            using (h) return QuarantineContent.Count(h, QuarantineContent.ReferenceOf(h), m.Path, QuarantineContent.ReferenceOf(folder) & 0xFFFFFFFFFFFFL, volume, null, except);
        }

        /// <summary>The folder as NTFS writes it, without the letter and with a backslash at its end.</summary>
        string Home
        {
            get { return home = home ?? PathGuard.PathOnVolume(folder, Volume) + "\\"; }
        }

        /// <summary>The number of the entry this path (without the letter) lies in; null = in none.</summary>
        string EntryOf(string path)
        {
            if (!path.StartsWith(Home, StringComparison.OrdinalIgnoreCase)) return null;
            string id = path.Substring(Home.Length).Split('\\')[0];
            return Tickets.ValidId(id) ? id : null;
        }

        /// <summary>Where a path that lies in the quarantine was before; any other one as it is.</summary>
        public string Origin(string path)
        {
            const string item = "\\" + QuarantineMeta.Item;
            string id, was;
            lock (asked)
            {
                id = EntryOf(path);
                if (id == null) return path;
                QuarantineGroup g = Group(id);
                if (g != null) return g.Origin(path.Substring(Home.Length + id.Length)) ?? path;
                if (!origins.TryGetValue(id, out was)) using (QuarantineEntry e = Open(id)) origins[id] = was = e == null || e.Meta == null ? null : e.Meta.Path;
            }
            string below = path.Substring(Home.Length + id.Length);
            return was == null || !below.StartsWith(item, StringComparison.Ordinal) ? path : was + below.Substring(item.Length);
        }

        /// <summary>The entries that hold a name of this open file, apart from `id`.</summary>
        public List<string> WithNamesOf(SafeFileHandle file, string id)
        {
            List<string> all = new List<string>();
            using (SafeFileHandle root = PathGuard.OpenRoot(Volume))
                foreach (NtFile.Link link in NtFile.Links(file))
                    using (SafeFileHandle parent = PathGuard.OpenById(root, link.Parent))
                    {
                        string other = parent == null ? null : EntryOf(PathGuard.PathOnVolume(parent, Volume) + "\\");
                        if (other != null && other != id && !all.Contains(other)) all.Add(other);
                    }
            return all;
        }
    }

    /// <summary>The file tables of the disks with a quarantine: each has room for one question at a time, so every thread takes one of its own.</summary>
    public sealed class QuarantineTables : IDisposable
    {
        readonly List<QuarantineVolume> idle = new List<QuarantineVolume>();

        public QuarantineContent Count(QuarantineStore s, QuarantineEntry e)
        {
            QuarantineVolume v = null;
            lock (idle)
            {
                int at = idle.FindIndex(delegate(QuarantineVolume x) { return x.Volume == s.Volume; });
                if (at >= 0)
                {
                    v = idle[at];
                    idle.RemoveAt(at);
                }
            }
            if (v == null)
            {
                v = new QuarantineVolume(s.Volume);
                v.Origin = s.Origin;
            }
            try { return QuarantineStore.Count(e, v); }
            finally { lock (idle) idle.Add(v); }
        }

        /// <summary>The same only for its numbers; null = it cannot be counted, and that is no reason to stop what they are for.</summary>
        public QuarantineSum Sum(QuarantineStore s, QuarantineEntry e) { return SumOf(e.Id, delegate() { return Count(s, e); }); }

        public static QuarantineSum SumOf(string id, Func<QuarantineContent> count)
        {
            string why;
            try
            {
                QuarantinePoints.Asked("sum");
                return count().Sum;
            }
            catch (IOException e) { why = e.Message; }
            catch (UnauthorizedAccessException e) { why = e.Message; }
            catch (Refusal e) { why = e.Message; }
            catch (Win32Exception e) { why = e.Message; }
            catch (BadRecord e) { why = e.Message; }
            Log.Warn("liczenie tego, co zostało, " + id + ": " + why);
            return null;
        }

        public void Dispose() { foreach (QuarantineVolume v in idle) v.Dispose(); }
    }

    /// <summary>What is in this file nobody can say while another program holds it. That says nothing about what is in it.</summary>
    public sealed class QuarantineFileHeld : FormatException
    {
        public QuarantineFileHeld(string name) : base("ktoś trzyma plik " + name) { }
    }

    /// <summary>The small files beside a thing in the quarantine, by the handle of their folder.</summary>
    public static class QuarantineFile
    {
        const uint Options = NtFile.FILE_NON_DIRECTORY_FILE | NtFile.FILE_OPEN_REPARSE_POINT | NtFile.FILE_OPEN_FOR_BACKUP_INTENT;
        const string LocalSystem = "S-1-5-18";

        /// <summary>
        /// Waits for nothing. That there is such a file is in the log of NTFS before whatever is done on this disk after it, so when that
        /// is still there after a loss of power, the file is too. Its content may be missing: only for marks that say all by their name.
        /// </summary>
        public static void Mark(SafeFileHandle folder, string name, byte[] content)
        {
            Made(folder, name, content, false).Dispose();
        }

        /// <summary>
        /// Without the short name Windows adds to every longer one (`META~1.JSO`). Nobody asks for these, and with them the names of
        /// an entry do not fit in its record of the file table: the mark a restoring or a removal puts there would need a block
        /// of its own on the disk, written at once. A disk without short names refuses, and there is nothing to take away.
        /// </summary>
        public static void OneName(SafeFileHandle h) { NtFile.SetShortName(h, ""); }

        /// <summary>Written and not waited for: for whoever waits for several files at once (DiskFlush.Lasting). The caller closes it.</summary>
        public static FileStream Sent(SafeFileHandle folder, string name, byte[] content) { return Made(folder, name, content, true); }

        static FileStream Made(SafeFileHandle folder, string name, byte[] content, bool apart)
        {
            // Named, because Windows makes Administrators the owner of what its own account creates, and `Read` tells the two apart.
            // The rights come from the folder.
            string rights = System.Security.Principal.WindowsIdentity.GetCurrent().IsSystem ? "O:SYG:SY" : "O:BAG:BA";
            SafeFileHandle h;
            const uint access = Native.FILE_WRITE_DATA | Native.FILE_READ_ATTRIBUTES | Native.DELETE;
            int status = apart ? NtFile.OpenApart(folder, name, access, NtFile.FILE_CREATE, Options, 1, Folders.Descriptor(rights), content.Length, out h)
                : NtFile.Open(folder, name, access, NtFile.FILE_CREATE, Options, 1, Folders.Descriptor(rights), out h);
            if (status < 0) throw NtFile.Error(status, name);
            FileStream f = new FileStream(h, FileAccess.Write, 1, false);
            try
            {
                if (name == QuarantineMeta.File) OneName(h);
                f.Write(content, 0, content.Length);
                f.Flush();
                return f;
            }
            catch
            {
                f.Dispose();
                throw;
            }
        }

        /// <summary>
        /// On the disk when it returns. A place of its own (NtFile.OpenApart) makes the wait for many of them shorter, but only a
        /// `roomy` disk is asked for it: on a full one a thing can still go back or be removed, and that begins with such a mark.
        /// </summary>
        public static void Write(SafeFileHandle folder, string name, JObj content, bool roomy)
        {
            using (FileStream f = Made(folder, name, Lines.Bytes(Json.Write(content)), roomy)) DiskFlush.Lasting(f.SafeFileHandle);
        }

        /// <summary>What was done on this disk until now is there for good when it returns: for that one of its files is needed, this one.</summary>
        public static void Settle(SafeFileHandle folder, string name)
        {
            SafeFileHandle h;
            int status = NtFile.Open(folder, name, Native.FILE_WRITE_DATA | Native.FILE_READ_ATTRIBUTES, NtFile.FILE_OPEN, Options, Native.SHARE_ALL, null, out h);
            if (status < 0) throw NtFile.IoError(status, name);
            using (h) DiskFlush.Lasting(h);
        }

        /// <summary>
        /// null = there is none. Only what the service wrote is read: rs-admin and people run as somebody else, and nobody else may
        /// have the right to write over it.
        /// </summary>
        public static byte[] Read(SafeFileHandle folder, string name, long most)
        {
            bool quiet;
            return Read(folder, name, most, true, Native.SHARE_ALL, out quiet);
        }

        /// <summary>The same. `quiet`: nobody had it open to write to it, and nobody could begin to while it was read.</summary>
        public static byte[] Read(SafeFileHandle folder, string name, long most, out bool quiet)
        {
            return Read(folder, name, most, true, SHARE_READ | SHARE_DELETE, out quiet);
        }

        /// <summary>The same whoever wrote it: only for words in a sentence.</summary>
        public static byte[] ReadAny(SafeFileHandle folder, string name, long most)
        {
            bool quiet;
            return Read(folder, name, most, false, Native.SHARE_ALL, out quiet);
        }

        const uint SHARE_READ = 1, SHARE_DELETE = 4;

        static byte[] Read(SafeFileHandle folder, string name, long most, bool trusted, uint share, out bool quiet)
        {
            SafeFileHandle h;
            quiet = (share & ~(SHARE_READ | SHARE_DELETE)) == 0;
            int status = NtFile.OpenExact(folder, name, Native.FILE_READ_DATA | Native.FILE_READ_ATTRIBUTES | Native.READ_CONTROL, NtFile.FILE_OPEN, Options | NtFile.FILE_COMPLETE_IF_OPLOCKED, share, out h);
            if (quiet && status == NtFile.STATUS_SHARING_VIOLATION) return Read(folder, name, most, trusted, Native.SHARE_ALL, out quiet);
            if (status == NtFile.STATUS_OBJECT_NAME_NOT_FOUND) return null;
            if (status < 0) throw NtFile.Error(status, name);
            using (h)
            {
                if (status == NtFile.STATUS_OPLOCK_BREAK_IN_PROGRESS) throw new QuarantineFileHeld(name);
                if (trusted && !OfWindows(h)) throw new FormatException("obcy właściciel pliku " + name);
                string writer = trusted ? Folders.Writer(Folders.SecurityOf(h, Folders.OwnerAndDacl)) : null;
                if (writer != null) throw new FormatException("plik " + name + ": " + writer);
                using (FileStream f = new FileStream(h, FileAccess.Read, 4096, false))
                {
                    if (f.Length > most) throw new FormatException("za duży plik " + name);
                    byte[] b = new byte[f.Length];
                    for (int at = 0, n; at < b.Length; at += n) if ((n = f.Read(b, at, b.Length - at)) == 0) throw new FormatException("niepełny plik " + name);
                    return b;
                }
            }
        }

        /// <summary>Its owner is Windows itself. An account can be given every right to a thing and still not make that so.</summary>
        public static bool OfWindows(SafeFileHandle h)
        {
            System.Security.Principal.SecurityIdentifier owner = Folders.SecurityOf(h, 1).Owner;
            return owner != null && owner.Value == LocalSystem;
        }

        /// <summary>Who else may write over it; null = nobody. `ours` = there is such a file and Windows owns it.</summary>
        public static string Loose(SafeFileHandle folder, string name, out bool ours)
        {
            ours = false;
            SafeFileHandle h;
            int status = NtFile.OpenExact(folder, name, Native.FILE_READ_ATTRIBUTES | Native.READ_CONTROL, NtFile.FILE_OPEN, Options, Native.SHARE_ALL, out h);
            if (status == NtFile.STATUS_OBJECT_NAME_NOT_FOUND) return null;
            if (status < 0) throw NtFile.Error(status, name);
            using (h)
            {
                ours = OfWindows(h);
                return Folders.Writer(Folders.SecurityOf(h, Folders.OwnerAndDacl));
            }
        }

        public static void Close(SafeFileHandle folder, string name, string rights)
        {
            SafeFileHandle h;
            int status = NtFile.OpenExact(folder, name, Native.WRITE_DAC | Native.FILE_READ_ATTRIBUTES, NtFile.FILE_OPEN, Options, Native.SHARE_ALL, out h);
            if (status < 0) throw NtFile.Error(status, name);
            using (h) Folders.SetRights(h, rights);
        }

        public static bool Exists(SafeFileHandle folder, string name)
        {
            SafeFileHandle h;
            int status = NtFile.OpenExact(folder, name, Native.FILE_READ_ATTRIBUTES, NtFile.FILE_OPEN, Options, Native.SHARE_ALL, out h);
            if (status == NtFile.STATUS_OBJECT_NAME_NOT_FOUND) return false;
            if (status < 0) throw NtFile.Error(status, name);
            h.Dispose();
            return true;
        }

        public static void Remove(SafeFileHandle folder, string name)
        {
            SafeFileHandle h;
            int status = NtFile.OpenExact(folder, name, Native.DELETE | Native.FILE_READ_ATTRIBUTES, NtFile.FILE_OPEN, Options, Native.SHARE_ALL, out h);
            if (status == NtFile.STATUS_OBJECT_NAME_NOT_FOUND) return;
            if (status >= 0) using (h) status = NtFile.DeleteNow(h);
            if (status < 0) throw NtFile.Error(status, name);
        }

        // ------------------------------------------------------------ dates and attributes

        [System.Runtime.InteropServices.DllImport("kernel32.dll", SetLastError = true)]
        static extern bool SetFileInformationByHandle(SafeFileHandle file, int infoClass, byte[] info, int size);

        const int FileBasicInfo = 0;
        /// <summary>What Windows lets a program set; the rest (compressed, sparse, encrypted) belongs to the file itself.</summary>
        const uint Settable = 0x1 | 0x2 | 0x4 | 0x20 | 0x100 | 0x2000, Normal = 0x80;

        public static void Basic(SafeFileHandle h, long[] times, out uint attributes)
        {
            byte[] b = new byte[40];
            if (!Native.GetFileInformationByHandleEx(h, FileBasicInfo, b, b.Length)) throw new Win32Exception();
            for (int i = 0; i < 4; i++) times[i] = BitConverter.ToInt64(b, i * 8);
            attributes = BitConverter.ToUInt32(b, 32);
        }

        /// <summary>Needs FILE_WRITE_ATTRIBUTES. A time of 0 is left as it is, as Windows understands it.</summary>
        public static void SetBasic(SafeFileHandle h, long[] times, uint attributes)
        {
            byte[] b = new byte[40];
            for (int i = 0; i < 4; i++) BitConverter.GetBytes(times[i]).CopyTo(b, i * 8);
            BitConverter.GetBytes((attributes & Settable) == 0 ? Normal : attributes & Settable).CopyTo(b, 32);
            if (!SetFileInformationByHandle(h, FileBasicInfo, b, b.Length)) throw new Win32Exception();
        }

        public static void Hide(SafeFileHandle h)
        {
            const uint hidden = 2;
            SetBasic(h, new long[4], hidden);
        }
    }
}
