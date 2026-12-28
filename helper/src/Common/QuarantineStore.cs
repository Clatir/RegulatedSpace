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
        const uint FolderOptions = NtFile.FILE_DIRECTORY_FILE | QuarantineContent.OpenOptions, FileOptions_ = NtFile.FILE_NON_DIRECTORY_FILE | QuarantineContent.OpenOptions;
        const long MostMeta = 4 * 1024 * 1024, MostContent = 512L * 1024 * 1024;

        public readonly VolumeFacts Volume;
        readonly SafeFileHandle folder;

        QuarantineStore(VolumeFacts volume, SafeFileHandle folder)
        {
            Volume = volume;
            this.folder = folder;
        }

        static string FolderName { get { return QuarantineRules.FolderName + (Names.Test ? " Test" : ""); } }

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

        /// <summary>Every disk that has a quarantine now. The caller disposes them.</summary>
        public static List<QuarantineStore> All(string testRoot)
        {
            List<QuarantineStore> all = new List<QuarantineStore>();
            uint letters = Native.GetLogicalDrives();
            for (int i = 0; i < 26; i++)
            {
                string letter = ((char)('A' + i)).ToString();
                if ((letters & (1u << i)) == 0 || (testRoot != null && !testRoot.StartsWith(letter, StringComparison.OrdinalIgnoreCase))) continue;
                VolumeFacts v;
                try { v = Volumes.NeedInternalNtfs(letter); }
                catch (Refusal) { continue; }
                try
                {
                    QuarantineStore s = Open(v, testRoot, false);
                    if (s != null) all.Add(s);
                }
                catch (Win32Exception e) { Log.Warn("kwarantanna na " + letter + ": " + e.Message); }
                catch (Refusal e) { Log.Warn("kwarantanna na " + letter + ": " + e.Message); }
            }
            return all;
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
                        if (why == null) return new QuarantineStore(v, h);
                        h.Dispose();
                        if (!create) { Log.Warn("folder kwarantanny na " + v.Letter + " nie jest nasz: " + why); return null; }
                        SetAside(top, v, why);
                        continue;
                    }
                    if (status != NtFile.STATUS_OBJECT_NAME_NOT_FOUND) throw NtFile.Error(status, "folder kwarantanny");
                    if (!create) return null;
                    status = NtFile.Open(top, FolderName, Look | Native.FILE_WRITE_ATTRIBUTES, NtFile.FILE_CREATE, FolderOptions, Native.SHARE_ALL, Folders.Descriptor(Rights), out h);
                    if (status == NtFile.STATUS_OBJECT_NAME_COLLISION) continue;
                    if (status < 0) throw NtFile.Error(status, "folder kwarantanny");
                    QuarantineFile.Hide(h);
                    return new QuarantineStore(v, h);
                }
                throw new Refusal(Codes.Failed, "Inny program ciągle zajmuje folder kwarantanny na dysku " + v.Letter + ":.");
            }
        }

        static void SetAside(SafeFileHandle top, VolumeFacts v, string why)
        {
            SafeFileHandle h;
            int status = NtFile.Open(top, FolderName, Native.DELETE | Native.FILE_READ_ATTRIBUTES, NtFile.FILE_OPEN, QuarantineContent.OpenOptions, Native.SHARE_ALL, null, out h);
            if (status == NtFile.STATUS_OBJECT_NAME_NOT_FOUND) return;
            if (status >= 0)
                using (h)
                {
                    string other = FolderName + ".obcy-" + Guid.NewGuid().ToString("N").Substring(0, 8);
                    status = NtFile.Rename(h, other);
                    if (status >= 0) Log.Warn("cudzy folder kwarantanny na " + v.Letter + " (" + why + ") ma teraz nazwę " + other);
                }
            if (status < 0) throw new Refusal(Codes.Failed, "Na dysku " + v.Letter + ": jest cudzy folder o nazwie kwarantanny i nie dało się go odsunąć (" + NtFile.Error(status, "zmiana nazwy").Message + ").");
        }

        public void Dispose() { folder.Dispose(); }

        // ------------------------------------------------------------ the entries

        public List<string> Ids()
        {
            List<string> ids = new List<string>();
            foreach (FolderItem i in QuarantineContent.List(folder)) if ((i.Attributes & Native.ATTR_DIRECTORY) != 0 && Tickets.ValidId(i.Name)) ids.Add(i.Name);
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

        /// <summary>null = there is no such entry, or it is not a folder only Windows and administrators can change.</summary>
        public QuarantineEntry Open(string id)
        {
            QuarantineEntry e = new QuarantineEntry();
            e.Id = id;
            int status = NtFile.Open(folder, id, Look, NtFile.FILE_OPEN, FolderOptions, Native.SHARE_ALL, null, out e.Folder);
            if (status == NtFile.STATUS_OBJECT_NAME_NOT_FOUND || status == NtFile.STATUS_NOT_A_DIRECTORY) return null;
            if (status < 0) throw NtFile.Error(status, "wpis kwarantanny");
            bool passed = false;
            try
            {
                string why = Folders.Distrust(e.Folder);
                if (why != null)
                {
                    Log.Warn("wpis kwarantanny " + id + ": " + why);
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
            if (b == null) throw new Refusal(QuarantineExit.Changed, "Brakuje spisu tego, co było w środku, więc program niczego stąd nie usunie.");
            try { return QuarantineMeta.ReadContent(b); }
            catch (FormatException) { throw new Refusal(QuarantineExit.Changed, "Spis tego, co było w środku, jest uszkodzony, więc program niczego stąd nie usunie."); }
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
            int status = NtFile.Open(folder, name, Native.FILE_WRITE_DATA | Native.FILE_READ_ATTRIBUTES, NtFile.FILE_CREATE, Options, 1, null, out h);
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
            int status = NtFile.OpenExact(folder, name, Native.FILE_READ_DATA | Native.FILE_READ_ATTRIBUTES | Native.READ_CONTROL, NtFile.FILE_OPEN, Options, 1, out h);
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
