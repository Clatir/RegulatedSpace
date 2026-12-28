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
        public QuarantineState State;
        /// <summary>The number of „item” in the file table; 0 = there is none.</summary>
        public long Item;

        /// <summary>It can be put back or removed.</summary>
        public bool Kept { get { return State == QuarantineState.Held || State == QuarantineState.PartlyPurged; } }

        public void Dispose()
        {
            if (Folder != null) Folder.Dispose();
        }
    }

    public sealed class QuarantineStore : IDisposable
    {
        const string Rights = "O:SYG:SYD:PAI(A;OICI;FA;;;SY)(A;OICI;FA;;;BA)";
        const uint Look = Native.FILE_READ_DATA | Native.FILE_TRAVERSE | Native.FILE_READ_ATTRIBUTES | Native.READ_CONTROL;
        const uint FolderOptions = QuarantineContent.FolderOptions;
        const int AsideDigits = 8;
        const long MostMeta = 4 * 1024 * 1024, MostContent = 512L * 1024 * 1024;

        public readonly VolumeFacts Volume;
        readonly string testRoot;
        readonly SafeFileHandle folder;

        QuarantineStore(VolumeFacts volume, string testRoot, SafeFileHandle folder)
        {
            Volume = volume;
            this.testRoot = testRoot;
            this.folder = folder;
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
        /// `gaps`: what lies there must not seem to be gone. `aside`: sentences about what was set aside; null = not asked for.
        /// </summary>
        public static List<QuarantineStore> All(string testRoot, List<string> gaps, List<string> aside)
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
                    if (e.Code == Codes.Failed && !Unformatted(letter)) gaps.Add(e.Message + " Nie wiadomo, co leży na nim w kwarantannie.");
                    continue;
                }
                try
                {
                    string foreign;
                    QuarantineStore s = Open(v, testRoot, false, out foreign);
                    if (s != null) all.Add(s);
                    if (foreign != null) gaps.Add("Dysk " + letter + ": folder kwarantanny ma zmienione uprawnienia (" + foreign + "), więc program go nie używa. To, co w nim jest, nadal tam leży.");
                }
                catch (Win32Exception e) { gaps.Add(Unread(letter, e)); }
                catch (Refusal e) { gaps.Add(Unread(letter, e)); }
                if (aside == null) continue;
                try { Aside(v, testRoot, aside); }
                catch (Win32Exception e) { Log.Warn("odłożone na " + letter + ": " + e.Message); }
                catch (Refusal e) { Log.Warn("odłożone na " + letter + ": " + e.Message); }
            }
            return all;
        }

        /// <summary>What had the name of the quarantine and got another one from `SetAside`: it is not ours, so it only gets a sentence.</summary>
        static void Aside(VolumeFacts v, string testRoot, List<string> told)
        {
            string place = testRoot == null || testRoot.Length <= 3 ? "" : testRoot.Substring(3);
            SafeFileHandle top;
            int status = NtFile.Open(null, v.Device + "\\" + place, Look, NtFile.FILE_OPEN, FolderOptions, Native.SHARE_ALL, null, out top);
            if (status < 0) throw NtFile.Error(status, "miejsce kwarantanny");
            using (top)
                foreach (FolderItem i in QuarantineContent.List(top))
                {
                    if (!i.Name.StartsWith(AsideName, StringComparison.OrdinalIgnoreCase) || !SetAsideByUs(i.Name.Substring(AsideName.Length))) continue;
                    SafeFileHandle h;
                    string why = null;
                    if (NtFile.OpenExact(top, i.Name, Native.FILE_READ_ATTRIBUTES | Native.READ_CONTROL, NtFile.FILE_OPEN, QuarantineContent.OpenOptions, Native.SHARE_ALL, out h) >= 0)
                        using (h)
                            try { why = Folders.Distrust(h); }
                            catch (Win32Exception e) { Log.Warn(i.Name + ": " + e.Message); }
                    told.Add("„" + v.Letter + ":\\" + (place == "" ? "" : place + "\\") + i.Name + "” miało nazwę folderu kwarantanny, ale nie wiadomo, kto to założył" + (why == null ? "" : " (" + why + ")")
                        + ". Dlatego program nadał temu inną nazwę, nie używa tego i niczego tam nie rusza. Sprawdź to w Eksploratorze.");
                }
        }

        /// <summary>The end of a name `SetAside` gives. Anybody may make other names on a disk, and they do not get into a sentence.</summary>
        static bool SetAsideByUs(string end)
        {
            if (end.Length != AsideDigits) return false;
            foreach (char c in end) if ((c < '0' || c > '9') && (c < 'a' || c > 'f')) return false;
            return true;
        }

        static string Unread(string letter, Exception e)
        {
            Log.Warn("kwarantanna na " + letter + ": " + e.Message);
            return "Dysk " + letter + ": folderu kwarantanny nie udało się odczytać (" + e.Message + "). To, co w nim jest, nadal tam leży.";
        }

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
            List<string> gaps = new List<string>();
            List<QuarantineStore> stores = All(testRoot, gaps, null);
            try
            {
                foreach (QuarantineStore s in stores)
                    foreach (string id in s.Ids(gaps))
                        using (QuarantineEntry e = s.OpenOrTell(id, gaps)) if (e != null && e.Item != 0) return "na dysku " + s.Volume.Letter + ": leży " + id;
            }
            finally { foreach (QuarantineStore s in stores) s.Dispose(); }
            return gaps.Count > 0 ? gaps[0] : null;
        }

        // ------------------------------------------------------------ the folder

        static SafeFileHandle Top(VolumeFacts v, string testRoot)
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
            string foreign;
            return Open(v, testRoot, create, out foreign);
        }

        /// <summary>`foreign` = why the folder is not used although something in it looks like an entry.</summary>
        static QuarantineStore Open(VolumeFacts v, string testRoot, bool create, out string foreign)
        {
            foreign = null;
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
                        bool ours = false, entries = false;
                        try { ours = Mended(top, new QuarantineStore(v, testRoot, h), why, out entries); }
                        finally { if (!ours) h.Dispose(); }
                        if (ours) return new QuarantineStore(v, testRoot, h);
                        if (!create)
                        {
                            Log.Warn("folder kwarantanny na " + v.Letter + " nie jest nasz: " + why);
                            if (entries) foreign = why;
                            return null;
                        }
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
        /// Explorer gives an account that wants to look into the folder the right to change it. With a thing of ours inside it is
        /// still our folder, so it gets its rights back; every entry has rights of its own and is checked on its own. false = it
        /// is not ours; `entries` = something in it looks like an entry.
        /// </summary>
        static bool Mended(SafeFileHandle top, QuarantineStore s, string why, out bool entries)
        {
            entries = false;
            uint tag;
            uint attributes = Folders.Attributes(s.folder, out tag);
            if ((attributes & Native.ATTR_REPARSE) != 0 || (attributes & Native.ATTR_DIRECTORY) == 0) return false;
            bool ours = false;
            foreach (string id in s.Ids(null))
            {
                entries = true;
                using (QuarantineEntry e = s.OpenOrTell(id, null)) if (e != null && e.Meta != null) { ours = true; break; }
            }
            if (!ours) return false;
            SafeFileHandle own;
            int status = NtFile.Open(top, FolderName, Native.WRITE_DAC | Native.WRITE_OWNER | Native.FILE_READ_ATTRIBUTES, NtFile.FILE_OPEN, FolderOptions, Native.SHARE_ALL, null, out own);
            if (status < 0) throw NtFile.Error(status, "uprawnienia folderu");
            using (own)
            {
                if (QuarantineContent.ReferenceOf(own) != QuarantineContent.ReferenceOf(s.folder)) throw new Refusal(Codes.Failed, "inny program podmienia folder");
                Folders.SetSecurity(own, Rights);
            }
            string still = Folders.Distrust(s.folder);
            if (still != null) throw new Refusal(Codes.Failed, "uprawnień folderu nie udało się przywrócić: " + still);
            Log.Warn("folder kwarantanny na " + s.Volume.Letter + " dostał z powrotem swoje uprawnienia, było: " + why);
            return true;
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
            if (status < 0) throw new Refusal(Codes.Failed, "Na dysku " + v.Letter + ": jest cudzy folder o nazwie kwarantanny i nie dało się go odsunąć (" + NtFile.Error(status, "zmiana nazwy").Message + ").");
        }

        public void Dispose() { folder.Dispose(); }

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

        public List<string> Ids(List<string> gaps)
        {
            List<string> ids = new List<string>();
            List<FolderItem> items = new List<FolderItem>();
            try { items = QuarantineContent.List(folder); }
            catch (Win32Exception e)
            {
                if (Gone()) return ids;
                string gap = Unread(Volume.Letter, e);
                if (gaps != null) gaps.Add(gap);
            }
            foreach (FolderItem i in items) if ((i.Attributes & Native.ATTR_DIRECTORY) != 0 && Tickets.ValidId(i.Name)) ids.Add(i.Name);
            return ids;
        }

        public QuarantineEntry Create()
        {
            QuarantineEntry e = new QuarantineEntry();
            e.Id = Guid.NewGuid().ToString("N");
            int status = NtFile.Open(folder, e.Id, Look, NtFile.FILE_CREATE, FolderOptions, Native.SHARE_ALL, Folders.Descriptor(Rights), out e.Folder);
            if (status < 0) throw NtFile.Error(status, "wpis kwarantanny");
            return e;
        }

        /// <summary>As `Open`, but what cannot be read becomes a sentence for the person: the thing is still there.</summary>
        public QuarantineEntry OpenOrTell(string id, List<string> gaps)
        {
            // With many of them the waiting would add up, and then it is no operation that is just taking one away.
            const int waitMs = 50, many = 20;
            int attempts = gaps != null && gaps.Count < many ? 3 : 1;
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
                if (e != null && e.State == QuarantineState.Unknown) why = "opis jest nieczytelny albo go brakuje";
                if (why == null) return e;
                if (i < attempts)
                {
                    // An operation that goes on beside this takes entries away one file after another.
                    if (e != null) e.Dispose();
                    System.Threading.Thread.Sleep(waitMs);
                    continue;
                }
                Log.Warn("wpis kwarantanny " + id + ": " + why);
                if (gaps != null) gaps.Add("Dysk " + Volume.Letter + ": jednej rzeczy z kwarantanny nie da się odczytać (" + why + "). Nadal leży w kwarantannie, w folderze " + id + ".");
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

        QuarantineEntry Open(string id, out string why)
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
                byte[] b = QuarantineFile.Read(e.Folder, QuarantineMeta.File, MostMeta);
                return b == null ? null : QuarantineMeta.Parse(new UTF8Encoding(false, true).GetString(b).TrimEnd('\n'), e.Id);
            }
            catch (FormatException x) { Log.Warn("wpis kwarantanny " + e.Id + ": " + x.Message); }
            catch (DecoderFallbackException x) { Log.Warn("wpis kwarantanny " + e.Id + ": " + x.Message); }
            return null;
        }

        /// <summary>What was inside when the thing came.</summary>
        public static HashSet<long> ContentOf(QuarantineEntry e)
        {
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
            if (e.Item != 0 && ItemOf(e.Folder) != 0) throw new InvalidOperationException("wpis nie jest pusty");
            // The marks last: while they are there, the entry still says how it ended.
            foreach (string name in new[] { QuarantineMeta.Content, QuarantineMeta.File, QuarantineMeta.Purging, QuarantineMeta.Restoring })
            {
                QuarantineFile.Remove(e.Folder, name);
                QuarantinePoints.At("clear." + name);
            }
            e.Folder.Dispose();
            SafeFileHandle h;
            if (NtFile.Open(folder, e.Id, Native.DELETE | Native.FILE_READ_ATTRIBUTES, NtFile.FILE_OPEN, FolderOptions, Native.SHARE_ALL, null, out h) < 0) return;
            using (h) if (NtFile.DeleteNow(h) < 0) Log.Warn("wpis kwarantanny " + e.Id + " nie jest pusty");
        }

        /// <summary>Counted under the name the thing had before, so that its files with more names count as they did there.</summary>
        public static QuarantineContent Count(QuarantineEntry e, QuarantineVolume volume)
        {
            SafeFileHandle h;
            uint access = e.Meta.Directory ? QuarantineContent.FolderAccess : Native.FILE_READ_ATTRIBUTES;
            int status = NtFile.OpenExact(e.Folder, QuarantineMeta.Item, access, NtFile.FILE_OPEN, QuarantineContent.OpenOptions, Native.SHARE_ALL, out h);
            if (status < 0) throw new Refusal(Codes.Failed, "Rzecz w kwarantannie nie dała się otworzyć (" + NtFile.Error(status, "otwarcie").Message + ").");
            using (h) return QuarantineContent.Count(h, QuarantineContent.ReferenceOf(h), e.Meta.Path, QuarantineContent.ReferenceOf(e.Folder) & 0xFFFFFFFFFFFFL, volume, null);
        }
    }

    /// <summary>The small files beside a thing in the quarantine, by the handle of their folder.</summary>
    public static class QuarantineFile
    {
        const uint Options = NtFile.FILE_NON_DIRECTORY_FILE | NtFile.FILE_OPEN_REPARSE_POINT | NtFile.FILE_OPEN_FOR_BACKUP_INTENT;
        const string LocalSystem = "S-1-5-18";

        /// <summary>Written and on the disk when it returns the open file; the caller closes it.</summary>
        public static FileStream Create(SafeFileHandle folder, string name, byte[] content)
        {
            SafeFileHandle h;
            // Named, because Windows makes Administrators the owner of what its own account creates, and `Read` tells the two apart.
            // The rights come from the folder.
            byte[] owner = Folders.Descriptor(System.Security.Principal.WindowsIdentity.GetCurrent().IsSystem ? "O:SYG:SY" : "O:BAG:BA");
            int status = NtFile.Open(folder, name, Native.FILE_WRITE_DATA | Native.FILE_READ_ATTRIBUTES, NtFile.FILE_CREATE, Options, 1, owner, out h);
            if (status < 0) throw NtFile.Error(status, name);
            FileStream f = new FileStream(h, FileAccess.Write, 1, false);
            try
            {
                f.Write(content, 0, content.Length);
                f.Flush(true);
                return f;
            }
            catch
            {
                f.Dispose();
                throw;
            }
        }

        public static void Write(SafeFileHandle folder, string name, JObj content)
        {
            Create(folder, name, Lines.Bytes(Json.Write(content))).Dispose();
        }

        /// <summary>null = there is none. Only what the service wrote is read: rs-admin and people run as somebody else.</summary>
        public static byte[] Read(SafeFileHandle folder, string name, long most)
        {
            SafeFileHandle h;
            int status = NtFile.OpenExact(folder, name, Native.FILE_READ_DATA | Native.FILE_READ_ATTRIBUTES | Native.READ_CONTROL, NtFile.FILE_OPEN, Options, Native.SHARE_ALL, out h);
            if (status == NtFile.STATUS_OBJECT_NAME_NOT_FOUND) return null;
            if (status < 0) throw NtFile.Error(status, name);
            using (h)
            {
                System.Security.Principal.SecurityIdentifier owner = Folders.SecurityOf(h, 1).Owner;
                if (owner == null || owner.Value != LocalSystem) throw new FormatException("obcy właściciel pliku " + name);
                using (FileStream f = new FileStream(h, FileAccess.Read, 4096, false))
                {
                    if (f.Length > most) throw new FormatException("za duży plik " + name);
                    byte[] b = new byte[f.Length];
                    for (int at = 0, n; at < b.Length; at += n) if ((n = f.Read(b, at, b.Length - at)) == 0) throw new FormatException("niepełny plik " + name);
                    return b;
                }
            }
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
