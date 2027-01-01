// The two ends of a move on a network disk: opening them without following a link, telling whether two ways lead to one
// place, and trying what the server keeps of a file. The trying is done in a folder of its own in the chosen folder, which
// goes when it is closed, also when this program ends suddenly. Of a server that went off itself it stays, until this program
// or the next trial in the same place takes it away (T564).
using System;
using System.Collections.Generic;
using System.ComponentModel;
using System.Globalization;
using System.IO;
using System.Runtime.InteropServices;
using System.Text;
using System.Threading;
using Microsoft.Win32.SafeHandles;
using RegulatedSpace.Walk;

namespace RegulatedSpace.Files
{
    /// <summary>Folders of a server for MoveLinks, each asked with a limit of time.</summary>
    sealed class NetReader : IFolderReader, IPlaceReader
    {
        readonly MoveAsk ask;

        public NetReader(MoveAsk ask) { this.ask = ask; }

        /// <summary>The date of its last opening stays, where this account may see to that.</summary>
        public static FolderPlace Listed(MoveAsk ask, Func<uint, SafeFileHandle> open, bool numbers, List<FolderEntry> into)
        {
            const uint list = Native.FILE_READ_DATA | Native.FILE_READ_ATTRIBUTES;
            SafeFileHandle h;
            bool dated = true;
            try { h = open(list | Native.FILE_WRITE_ATTRIBUTES); }
            catch (DiskProblem p)
            {
                if (p.Error != DiskProblem.AccessDenied) throw;
                dated = false;
                h = open(list);
            }
            try
            {
                if (dated) ask.KeepAccessed(h);
                FolderPlace place = new FolderPlace();
                into.AddRange(ask.Ask(delegate { return FileApi.Entries(h, numbers, out place); }));
                return place;
            }
            finally { ask.Close(h); }
        }

        public FolderPlace Read(string path, List<FolderEntry> into) { return Read(path, false, into); }
        public FolderPlace Place(string path) { return Read(path, true, new List<FolderEntry>()); }

        FolderPlace Read(string path, bool numbers, List<FolderEntry> into)
        {
            const uint openReparsePoint = 0x200000;
            try
            {
                return Listed(ask, delegate(uint access)
                {
                    return ask.Ask(delegate
                    {
                        SafeFileHandle h = Native.CreateFile(NetPlace.Exactly(path), access, Native.SHARE_ALL, IntPtr.Zero, Native.OPEN_EXISTING, Native.FILE_FLAG_BACKUP_SEMANTICS | openReparsePoint, IntPtr.Zero);
                        if (h.IsInvalid) throw new Win32Exception(Marshal.GetLastWin32Error());
                        return h;
                    });
                }, numbers, into);
            }
            catch (DiskProblem p)
            {
                if (p.Lost) throw;
                throw new FolderException("denied", p.Message);
            }
        }
    }

    /// <summary>The thing that moves, or the folder its copy goes to, with every folder on the way to it held open.</summary>
    sealed class NetEnd : IDisposable
    {
        const uint Options = NtFile.FILE_OPEN_REPARSE_POINT | NtFile.FILE_OPEN_FOR_BACKUP_INTENT | NtFile.FILE_OPEN_NO_RECALL;
        const uint NamedStreams = 0x40000;

        [DllImport("kernel32.dll", CharSet = CharSet.Unicode, SetLastError = true)]
        static extern uint GetLongPathNameW(string path, StringBuilder to, uint size);

        public readonly NetPlace Place;
        public readonly MoveAsk Ask;
        readonly List<SafeFileHandle> way = new List<SafeFileHandle>();
        /// <summary>How each is called from the one before it; "" = the root.</summary>
        readonly List<string> names = new List<string>();
        public readonly List<ItemFacts> Facts = new List<ItemFacts>();
        /// <summary>A Windows starts from this disk.</summary>
        public bool Windows { get; private set; }
        /// <summary>The server says where in the journal of its disk the last change of a file is.</summary>
        public bool Journal { get; private set; }
        public bool HasStreams { get; private set; }
        /// <summary>FAT, FAT32: no file of 4 GB or more.</summary>
        public bool Fat { get; private set; }
        public int Cluster { get; private set; }
        /// <summary>The number of the disk, for a guess alone; 0 = not known.</summary>
        public uint Serial { get; private set; }

        NetEnd(NetPlace place, MoveAsk ask)
        {
            Place = place;
            Ask = ask;
            Cluster = 4096;
        }

        public SafeFileHandle Handle { get { return way[way.Count - 1]; } }
        public ItemFacts Thing { get { return Facts[Facts.Count - 1]; } }
        /// <summary>„N:” or „\\server\folder”.</summary>
        public string Disk { get { return DiskOf(Place); } }

        public static string DiskOf(NetPlace p) { return p.Root[1] == ':' ? p.Root.Substring(0, 2) : p.Share; }

        /// <summary>To be asked inside Ask.Ask.</summary>
        public SafeFileHandle OpenRoot()
        {
            SafeFileHandle h = Native.CreateFile(NetPlace.Exactly(Place.Root), Native.FILE_READ_ATTRIBUTES, Native.SHARE_ALL, IntPtr.Zero, Native.OPEN_EXISTING, Native.FILE_FLAG_BACKUP_SEMANTICS, IntPtr.Zero);
            if (h.IsInvalid) throw new Win32Exception(Marshal.GetLastWin32Error());
            return h;
        }

        static Refusal No(string why) { return new Refusal(Codes.Refused, why); }

        /// <summary>
        /// Each name is opened from the folder before it: a server follows its own links without a word, so a link is seen only
        /// by asking for it.
        /// </summary>
        public static NetEnd Open(NetPlace place, MoveAsk ask)
        {
            string why = MoveNet.PathReason(place.Rest);
            if (why != null) throw No(why);
            NetEnd e = new NetEnd(place, ask);
            bool ready = false;
            try
            {
                e.Step("", ask.Ask<SafeFileHandle>(e.OpenRoot));
                string[] parts = place.Rest.Length == 0 ? new string[0] : place.Rest.Split('\\');
                string name = "";
                for (int i = 0; i < parts.Length; i++)
                {
                    name += parts[i];
                    SafeFileHandle h = null;
                    int status = ask.Open(out h, delegate(out SafeFileHandle o) { return NtFile.Open(e.Handle, name, Native.FILE_READ_ATTRIBUTES, NtFile.FILE_OPEN, Options, Native.SHARE_ALL, null, out o); });
                    // A folder above that says nothing about itself does not close what is in it.
                    if (status == NtFile.STATUS_ACCESS_DENIED && i + 1 < parts.Length)
                    {
                        name += "\\";
                        continue;
                    }
                    if (status == NtFile.STATUS_ACCESS_DENIED) throw No("Serwer nie pozwala Twojemu kontu tego otworzyć.");
                    if (status < 0)
                    {
                        DiskProblem p = ask.Refused(status);
                        if (p.Lost) throw p;
                        throw PathGuard.Failure(status);
                    }
                    e.Step(name, h);
                    if ((e.Thing.Attributes & ItemFacts.Reparse) != 0 && (e.Thing.Tag & 0x20000000) != 0)
                        throw No(i + 1 < parts.Length ? "Na tej ścieżce jest dowiązanie do innego miejsca." : "To dowiązanie do innego miejsca, a nie plik ani folder.");
                    name = "";
                }
                why = e.Doubt(e.Handle);
                if (why != null) throw No(why);
                e.LongName();
                e.Journal = e.Thing.Usn != 0;
                e.About();
                ready = true;
                return e;
            }
            finally { if (!ready) e.Dispose(); }
        }

        void Step(string name, SafeFileHandle h)
        {
            way.Add(h);
            names.Add(name);
            Facts.Add(Ask.Ask(delegate { return FileApi.Facts(h); }));
        }

        /// <summary>A short name („PROGRA~1”) opens the file too, but the rules are about the long one.</summary>
        void LongName()
        {
            if (Place.Rest.IndexOf('~') < 0) return;
            StringBuilder sb = new StringBuilder(33000);
            string exact = Place.Exact;
            Ask.Do(delegate { if (GetLongPathNameW(exact, sb, (uint)sb.Capacity) == 0) throw new Win32Exception(Marshal.GetLastWin32Error()); });
            if (!string.Equals(sb.ToString(), exact, StringComparison.OrdinalIgnoreCase)) throw No("Ścieżka prowadzi do innego pliku, niż mówi jej nazwa (skrócona nazwa 8.3).");
        }

        void About()
        {
            try
            {
                Ask.Do(delegate
                {
                    uint serial, longest;
                    string kind;
                    HasStreams = (FileApi.DiskFlags(Handle, out serial, out longest, out kind) & NamedStreams) != 0;
                    Fat = kind.StartsWith("FAT", StringComparison.OrdinalIgnoreCase);
                    Serial = serial;
                });
                Ask.Do(delegate
                {
                    long free;
                    int cluster;
                    FileApi.Space(Handle, out free, out cluster);
                    Cluster = cluster;
                });
            }
            catch (DiskProblem p) { if (p.Lost) throw; }
            Windows = Exists(way[0], "Windows\\System32\\config");
        }

        MoveLinks links;
        /// <summary>One for the whole move: what it has learned of the server it need not ask again.</summary>
        public MoveLinks Links { get { return links ?? (links = new MoveLinks(new NetReader(Ask), Place.Root)); } }

        /// <summary>The thing lies in the root of the disk, or is it.</summary>
        public bool InRoot { get { return way.Count < 3; } }

        FolderPlace? above;
        /// <summary>What the folder with the thing says of itself.</summary>
        public FolderPlace Above
        {
            get
            {
                if (above == null)
                {
                    List<FolderEntry> all;
                    above = way.Count < 2 ? new FolderPlace() : PlaceOf(way.Count - 2, out all);
                }
                return above.Value;
            }
        }

        /// <summary>The list of a folder on the way; one that does not open for this says nothing.</summary>
        FolderPlace PlaceOf(int i, out List<FolderEntry> all)
        {
            all = new List<FolderEntry>();
            try
            {
                return NetReader.Listed(Ask, delegate(uint access)
                {
                    SafeFileHandle h = null;
                    int status = Ask.Open(out h, delegate(out SafeFileHandle o) { return NtFile.Open(way[i], "", access, NtFile.FILE_OPEN, Options, Native.SHARE_ALL, null, out o); });
                    if (status < 0) throw Ask.Refused(status);
                    return h;
                }, false, all);
            }
            catch (DiskProblem p)
            {
                if (p.Lost) throw;
                return new FolderPlace();
            }
        }

        /// <summary>
        /// null = no folder on the way, and not the thing itself, is a link the server follows by itself. `unsure`: the thing has
        /// folders in it, and the server does not say of any where it lies.
        /// </summary>
        public string LinkReason(out bool unsure)
        {
            unsure = false;
            FolderPlace from = new FolderPlace();
            string path = Place.Root.TrimEnd('\\');
            for (int i = 0; i < way.Count; i++)
            {
                List<FolderEntry> all;
                if (i > 0) path += "\\" + names[i];
                if (!Facts[i].Folder) break;
                FolderPlace own = PlaceOf(i, out all);
                bool last = i == way.Count - 1;
                if (i > 0 && !last && Links.Leads(path, from, i == 1, own, all)) return "Na tej ścieżce jest dowiązanie do innego miejsca.";
                string link = i > 0 && last ? Links.Find(path, from, i == 1, own, all) : null;
                if (link != null) return MoveRules.Link + (link.Length == 0 ? "" : " (" + names[i] + link + ")");
                if (last) unsure = i > 0 && Links.Unsure(path, from, own, all);
                from = own;
            }
            return null;
        }

        /// <summary>null = this one is on the server itself; otherwise the sentence why it may not be. Asks this computer alone.</summary>
        public string Doubt(SafeFileHandle h)
        {
            uint protocol, flags;
            bool told = OfflineFiles.Way(h, out protocol, out flags);
            return MoveNet.DoubtReason(told, (flags & OfflineFiles.Offline) != 0, protocol == OfflineFiles.Smb, Ask.Copy, OfflineFiles.Why);
        }

        /// <summary>
        /// null = this account may take the thing away afterwards: it goes by its name into the quarantine in the root of its disk
        /// (NetStore.cs). Opened with those rights and closed; nothing changes.
        /// </summary>
        public string Kept()
        {
            const uint makeFolder = FileApi.FILE_APPEND_DATA;
            if (Denied(Handle, "", Native.DELETE)) return MoveNet.OnlyRead;
            if (Exists(way[0], NetKept.FolderName) ? Denied(way[0], NetKept.FolderName, makeFolder) : Denied(way[0], "", makeFolder)) return MoveNet.NoRoot;
            return null;
        }

        /// <summary>The server says no to this account. Another answer, as that somebody has it open, tells nothing of its rights.</summary>
        bool Denied(SafeFileHandle folder, string name, uint access)
        {
            const int writeProtected = 19;
            SafeFileHandle h = null;
            int status = Ask.Open(out h, delegate(out SafeFileHandle o) { return NtFile.Open(folder, name, access | Native.FILE_READ_ATTRIBUTES, NtFile.FILE_OPEN, Options, Native.SHARE_ALL, null, out o); });
            if (h != null) Ask.Close(h);
            if (status >= 0) return false;
            DiskProblem p = Ask.Refused(status);
            if (p.Lost) throw p;
            return p.Error == DiskProblem.AccessDenied || p.Error == writeProtected;
        }

        /// <summary>Something of this name is there, also when this account may not open it.</summary>
        public bool Exists(SafeFileHandle folder, string name)
        {
            SafeFileHandle h = null;
            int status = Ask.Open(out h, delegate(out SafeFileHandle o) { return NtFile.Open(folder, name, Native.FILE_READ_ATTRIBUTES, NtFile.FILE_OPEN, Options, Native.SHARE_ALL, null, out o); });
            if (h != null) Ask.Close(h);
            if (status >= 0) return true;
            if (status == NtFile.STATUS_OBJECT_NAME_NOT_FOUND || status == NtFile.STATUS_OBJECT_PATH_NOT_FOUND || status == NtFile.STATUS_NOT_A_DIRECTORY || status == NtFile.STATUS_OBJECT_NAME_INVALID) return false;
            DiskProblem p = Ask.Refused(status);
            if (p.Lost) throw p;
            return true;
        }

        /// <summary>The first of these marks in the folders on the way, in the last one only when `inside`; null = there is none.</summary>
        public string Mark(IEnumerable<string> marks, bool inside)
        {
            for (int i = way.Count - (inside ? 1 : 2); i >= 0; i--)
                if (Facts[i].Folder) foreach (string mark in marks) if (Exists(way[i], mark)) return mark;
            return null;
        }

        /// <summary>A folder above is a repository without a working folder, which has no mark but all of these.</summary>
        public bool InBareRepository()
        {
            for (int i = way.Count - 2; i >= 0; i--)
                if (Array.TrueForAll(QuarantineRules.BareMarks, delegate(string mark) { return Exists(way[i], mark); })) return true;
            return false;
        }

        /// <summary>What lies in the last folder of `other` under this name is seen from this end too; null = the two ends are different places.</summary>
        public string SamePlace(NetEnd other, string name)
        {
            return MoveNet.SameReason(Facts, other.Facts, delegate(int f, int t)
            {
                List<string> rest = other.names.GetRange(t + 1, other.names.Count - t - 1);
                rest.Add(name);
                return Exists(way[f], string.Join("\\", rest.ToArray()));
            });
        }

        public void Dispose() { foreach (SafeFileHandle h in way) Ask.Close(h); }
    }

    /// <summary>
    /// The copies left on network disks, found by their name, which no other file can have. All of them together get little
    /// time: the window waits, and a server that is away today is asked again another day.
    /// </summary>
    sealed class NetLeft
    {
        const int All = 15000, One = 5000;
        readonly System.Diagnostics.Stopwatch since = System.Diagnostics.Stopwatch.StartNew();
        readonly HashSet<string> silent = new HashSet<string>(StringComparer.OrdinalIgnoreCase);

        /// <summary>null = it cannot be told where it is; `gone` = its folder is there and it is not.</summary>
        public string PathOf(Leftover l, out bool gone)
        {
            gone = false;
            NetPlace place = NetLetters.PlaceOf(l.Folder);
            // Its letter is not connected today.
            if (place == null || silent.Contains(l.Volume)) return null;
            foreach (NetPlace n in NetLetters.All())
            {
                // The letter the user knows it by.
                if (n.Address.Length == 0 || !Protected.Within(place.Unc, n.Address)) continue;
                place = NetLetters.PlaceOf((n.Root + place.Unc.Substring(n.Address.Length).TrimStart('\\')));
                break;
            }
            int left = All - (int)since.ElapsedMilliseconds;
            if (left <= 0) return null;
            using (MoveAsk ask = new MoveAsk(true, delegate { return false; }))
            {
                ask.Patience = Math.Min(One, left);
                try
                {
                    using (NetEnd folder = NetEnd.Open(place, ask))
                    {
                        if (folder.Exists(folder.Handle, l.Name)) return place.Path.TrimEnd('\\') + "\\" + l.Name;
                        gone = true;
                    }
                }
                catch (DiskProblem) { silent.Add(l.Volume); }
                // The folder has another name now, or is closed to this account: nothing says that the copy is gone.
                catch (Refusal) { }
                return null;
            }
        }
    }

    /// <summary>A shared folder may lead back to a disk of this computer; the number of a file is then the same on both ways.</summary>
    static class NetHome
    {
        /// <summary>The path here of what has this number, when `proves` says it is that very thing; null = it is not on this computer.</summary>
        public static string PathOf(long number, Func<SafeFileHandle, string, bool> proves)
        {
            if (number == 0) return null;
            uint letters = Native.GetLogicalDrives();
            for (int i = 0; i < 26; i++)
            {
                if ((letters & (1u << i)) == 0) continue;
                try
                {
                    VolumeFacts v = Volumes.NeedInternalNtfs(((char)('A' + i)).ToString());
                    using (SafeFileHandle root = PathGuard.OpenRoot(v))
                    using (SafeFileHandle h = PathGuard.OpenById(root, number))
                    {
                        if (h == null) continue;
                        string path = v.Letter + ":" + PathGuard.PathOnVolume(h, v);
                        if (proves(h, path)) return path;
                    }
                }
                catch (Refusal) { }
                catch (Win32Exception) { }
            }
            return null;
        }
    }

    /// <summary>Tries on files of its own what the server keeps, so that it is known before the first byte is copied.</summary>
    sealed class NetTry : IDisposable
    {
        const uint DeleteOnClose = 0x1000;
        const uint Work = Native.FILE_READ_DATA | Native.FILE_WRITE_DATA | Native.FILE_READ_ATTRIBUTES | Native.FILE_WRITE_ATTRIBUTES | Native.DELETE;
        const uint Options = NtFile.FILE_OPEN_REPARSE_POINT | NtFile.FILE_OPEN_FOR_BACKUP_INTENT;
        /// <summary>Dates no disk has trouble with: 1980 to the first days of 2038.</summary>
        const long Early = 119600064000000000, Late = 137919168000000000;

        readonly NetEnd end;
        readonly MoveAsk ask;
        SafeFileHandle folder;
        /// <summary>`made`: the server was asked for the folder, so it may be there. `unsure`: it has not answered that.</summary>
        bool made, unsure;
        /// <summary>The path of the folder, when it was still there at the end.</summary>
        string stayed;
        /// <summary>Not the name of a copy (isMovingCopy in src/shared/files.ts): if it ever stayed, a scan would call it the only one left.</summary>
        const string Start = "~RegulatedSpace proba ", End = ".tmp";
        public string Name { get; private set; }
        /// <summary>
        /// What the trial makes in it: a file, the second name it gets for a moment, a file that begins with a dot, one for a date, a
        /// folder, and a folder where a file gets another name. None of them has more than a byte (Ours).
        /// </summary>
        const string Item = "a", Second = "c", Dot = ".a", Dated = "e", Inner = "b", Renaming = "d";
        public readonly MoveLimits Limits = new MoveLimits();
        /// <summary>The server gives every file a number of its own, the same each time (MoveNet.Lasting).</summary>
        public bool Numbers { get; private set; }
        public long Number { get; private set; }

        const long LongestOfFat = uint.MaxValue;
        long held = LongestOfFat;
        readonly HashSet<char> taken = new HashSet<char>();
        int length = 100;

        public NetTry(NetEnd end)
        {
            this.end = end;
            ask = end.Ask;
            for (char c = ' '; c < 127; c++) taken.Add(c);
            Limits.Remote = Limits.Unpacks = true;
            Limits.Rights = Limits.LetterCase = false;
            if (end.Fat) Limits.Largest = LongestOfFat;
            bool ready = false;
            try
            {
                Make();
                ready = true;
            }
            catch (Refusal r)
            {
                Dispose();
                if (stayed == null) throw;
                throw new Refusal(r.Code, r.Message + " Na serwerze mógł zostać folder próbny: „" + stayed + "”.");
            }
            catch (DiskProblem p)
            {
                if (p.Full) throw new Refusal(Codes.Failed, "Na dysku " + NetEnd.DiskOf(end.Place) + " skończyło się miejsce.");
                throw;
            }
            finally { if (!ready) Dispose(); }
        }

        static Refusal No(string why) { return new Refusal(Codes.Refused, why); }

        /// <summary>What the last `Can` was refused with; null = the server did it, in its own way or not at all.</summary>
        DiskProblem refused;
        /// <summary>For the log: what was refused, and the number of the error.</summary>
        readonly List<string> refusals = new List<string>();

        /// <summary>
        /// False = this server cannot do it. A server that goes away is another matter.
        /// </summary>
        bool Can(string what, Func<bool> how)
        {
            refused = null;
            try { return ask.Ask(how); }
            catch (DiskProblem p)
            {
                if (p.Lost) throw;
                refused = p;
                refusals.Add(what + " " + p.Error.ToString(CultureInfo.InvariantCulture));
                return false;
            }
        }

        /// <summary>A file of the trial, closed as any other on a server: with a limit of time.</summary>
        sealed class Held : IDisposable
        {
            readonly MoveAsk ask;
            readonly SafeFileHandle h;

            public Held(MoveAsk ask, SafeFileHandle h)
            {
                this.ask = ask;
                this.h = h;
            }

            public static implicit operator SafeFileHandle(Held held) { return held.h; }

            public void Dispose() { ask.Close(h); }
        }

        Held Need(SafeFileHandle root, string name, uint access, uint disposition, uint options) { return new Held(ask, Opened(root, name, access, disposition, options)); }

        static SafeFileHandle Opened(SafeFileHandle root, string name, uint access, uint disposition, uint options)
        {
            SafeFileHandle h;
            int status = NtFile.Open(root, name, access, disposition, options, Native.SHARE_ALL, null, out h);
            if (status < 0) throw NtFile.Error(status, "próba");
            return h;
        }

        const string NoRight = "Serwer nie pozwala Twojemu kontu tworzyć i usuwać plików w tym folderze. Wybierz inne miejsce docelowe.";

        /// <summary>The first thing of each kind the trial makes: what stands in the way of these is the right of the account.</summary>
        SafeFileHandle First(SafeFileHandle root, string name, uint access, uint options)
        {
            try { return ask.Ask(delegate { return Opened(root, name, access, NtFile.FILE_CREATE, options); }); }
            catch (DiskProblem p)
            {
                const int writeProtected = 19;
                if (p.Error == DiskProblem.AccessDenied || p.Error == writeProtected) throw No(NoRight);
                throw;
            }
        }

        /// <summary>
        /// Another folder each time: the last one may still be on its way out (Later). From its second opening on it goes by itself
        /// when it is closed. To be asked for that already as it is made, in a folder where one may add and not take away, a Samba
        /// since 4.20 refuses, and leaves the folder it has made. Who has made it may still remove it, until it is closed.
        /// </summary>
        void Begin()
        {
            Name = Start + Guid.NewGuid().ToString("N") + End;
            made = unsure = true;
            SafeFileHandle first;
            try { first = First(end.Handle, Name, Work, NtFile.FILE_DIRECTORY_FILE); }
            catch (DiskProblem p)
            {
                unsure = p.Lost;
                throw;
            }
            // A server may refuse a folder it has just made, and then it stays.
            catch (Refusal)
            {
                unsure = false;
                throw;
            }
            unsure = false;
            folder = first;
            SafeFileHandle going;
            int status = ask.Open(out going, delegate(out SafeFileHandle o) { return NtFile.Open(end.Handle, Name, Native.DELETE | Native.FILE_READ_DATA | Native.FILE_READ_ATTRIBUTES, NtFile.FILE_OPEN, NtFile.FILE_DIRECTORY_FILE | DeleteOnClose | Options, Native.SHARE_ALL, null, out o); }, NtFile.STATUS_SHARING_VIOLATION);
            if (status >= 0)
            {
                folder = going;
                ask.Close(first);
                return;
            }
            DiskProblem refusal = ask.Refused(status);
            if (refusal.Lost) throw refusal;
            if (refusal.Error != DiskProblem.AccessDenied) return;
            // „There is none” would come from the memory of Windows, so what did not go counts as left (Dispose).
            unsure = ask.Open(delegate { return NtFile.Delete(first); }) < 0;
            throw No(NoRight);
        }

        /// <summary>
        /// A right of its own for files: what is made to go by itself does, and the second name of the file could not be removed.
        /// </summary>
        void Removable(string file)
        {
            SafeFileHandle h = null;
            int status = ask.Open(out h, delegate(out SafeFileHandle o) { return NtFile.Open(folder, file, Native.DELETE | Native.FILE_READ_ATTRIBUTES, NtFile.FILE_OPEN, NtFile.FILE_NON_DIRECTORY_FILE | Options, Native.SHARE_ALL, null, out o); }, NtFile.STATUS_SHARING_VIOLATION);
            if (h != null) ask.Close(h);
            if (status >= 0) return;
            DiskProblem p = ask.Refused(status);
            if (p.Lost) throw p;
            if (p.Error == DiskProblem.AccessDenied) throw No(NoRight);
        }

        void Make()
        {
            Sweep();
            Begin();
            Number = ask.Ask(delegate { return FileApi.Facts(folder, false); }).Reference;
            bool steady = Renames();
            using (Held file = new Held(ask, First(folder, Item, Work | FileApi.FILE_READ_EA | FileApi.FILE_WRITE_EA, NtFile.FILE_NON_DIRECTORY_FILE | DeleteOnClose)))
            using (Held inner = new Held(ask, First(folder, Inner, Work, NtFile.FILE_DIRECTORY_FILE | DeleteOnClose)))
            {
                Removable(Item);
                ItemFacts first = ask.Ask(delegate { return FileApi.Facts(file, false); }), other = ask.Ask(delegate { return FileApi.Facts(inner, false); });
                ask.Do(delegate { FileApi.SetEnd(file, 1); });
                Limits.Streams = Can("strumienie", delegate
                {
                    using (Held s = Need(file, ":rs:$DATA", Native.FILE_READ_DATA | Native.FILE_WRITE_DATA, NtFile.FILE_CREATE, 0)) FileApi.SetEnd(s, 3);
                    return FileApi.Streams(file, end.Cluster, true).Exists(delegate(DataFacts d) { return d.Name == "rs" && d.Size == 3; });
                });
                Limits.Sparse = Can("puste miejsca", delegate
                {
                    FileApi.SetSparse(file);
                    uint tag;
                    return (FileApi.Attributes(file, out tag) & ItemFacts.Sparse) != 0;
                });
                Limits.Extra = Can("atrybuty rozszerzone", delegate
                {
                    byte[] sample = Sample();
                    FileApi.SetExtra(file, sample);
                    byte[] back = FileApi.Extra(file, MoveAsk.MostExtra);
                    return back != null && back.Length >= sample.Length && Encoding.ASCII.GetString(back, 8, 6) == "RS.TRY";
                });
                Limits.Attributes = Attributes(Item, file, false);
                Limits.OfFolders = Attributes(Inner, inner, true);
                Dates(Item, file);
                Limits.HidesDots = Can("nazwa z kropką", delegate
                {
                    FolderPlace place;
                    // From the list of the folder: to who has just made the file a new Samba says what it was asked for, and Windows
                    // gives every other opening of it the same answer.
                    using (Need(folder, Dot, Work, NtFile.FILE_CREATE, NtFile.FILE_NON_DIRECTORY_FILE | DeleteOnClose))
                        return FileApi.Entries(folder, false, out place).Exists(delegate(FolderEntry e) { return e.Name == Dot && (e.Attributes & ItemFacts.Hidden) != 0; });
                });
                Limits.Links = Can("druga nazwa", delegate
                {
                    FileApi.Link(file, folder, Second);
                    using (Held second = Need(folder, Second, Native.FILE_READ_ATTRIBUTES | Native.DELETE, NtFile.FILE_OPEN, Options))
                    {
                        ItemFacts f = FileApi.Facts(second, false);
                        int status = NtFile.Delete(second);
                        if (status < 0) throw NtFile.Error(status, "druga nazwa");
                        return f.Links == 2 && f.Reference == first.Reference;
                    }
                });
                Numbers = first.Reference != 0 && first.Reference != other.Reference && Number != 0 && steady && MoveNet.Lasting(Limits.Written);
                Limits.Links &= Numbers;
            }
            Tell();
        }

        /// <summary>
        /// Gives a file another name; true = it kept its number. In a folder of its own, which is not open to be removed: Samba gives
        /// nothing a new name in one that the same computer has open so, and the folder of the trial has to be, or it would stay
        /// when this program ends suddenly.
        /// </summary>
        bool Renames()
        {
            bool steady;
            SafeFileHandle inner = First(folder, Renaming, Work & ~Native.DELETE, NtFile.FILE_DIRECTORY_FILE);
            try
            {
                using (Held file = new Held(ask, First(inner, Item, Work, NtFile.FILE_NON_DIRECTORY_FILE | DeleteOnClose)))
                {
                    long number = ask.Ask(delegate { return FileApi.Facts(file, false); }).Reference;
                    // The first byte: on FAT the number of a file comes from the place of its data.
                    ask.Do(delegate { FileApi.SetEnd(file, 1); });
                    Rename(file, Second);
                    steady = Back(Renaming + "\\" + Second).Reference == number;
                }
            }
            finally { ask.Close(inner); }
            // What does not go now goes with the folder of the trial (Dispose).
            Removed(end, Name + "\\" + Renaming, Renaming, Native.SHARE_ALL);
            return steady;
        }

        /// <summary>Without this nothing can be moved there.</summary>
        void Rename(SafeFileHandle file, string name)
        {
            // An antivirus or an index on the server looks at every new file for a moment.
            int status = ask.Open(delegate { return NtFile.Rename(file, name); }, NtFile.STATUS_SHARING_VIOLATION, NtFile.STATUS_ACCESS_DENIED);
            if (status >= 0) return;
            DiskProblem p = ask.Refused(status);
            if (p.Lost || p.Full) throw p;
            refusals.Add("zmiana nazwy " + p.Error.ToString(CultureInfo.InvariantCulture));
            Tell();
            throw No(MoveNet.RenameReason(p.Error, p.Message));
        }

        /// <summary>A server that „cannot” do something may have had another reason, and the window shows only what follows from it.</summary>
        void Tell()
        {
            if (refusals.Count > 0) Log("info", "serwer odmówił przy próbie (numer błędu Windowsa): " + string.Join(", ", refusals.ToArray()));
        }

        /// <summary>
        /// A trial whose server went off leaves its folder, and so does one that was ended just when it tried another name. Only one
        /// nobody has open goes: another computer may be trying the same server just now.
        /// </summary>
        void Sweep()
        {
            string[] old = ask.Ask(delegate
            {
                try { return Directory.GetDirectories(NetPlace.Exactly(end.Place.Path), Start + "*" + End); }
                // What cannot be listed is not looked for.
                catch (IOException) { return new string[0]; }
                catch (UnauthorizedAccessException) { return new string[0]; }
            });
            foreach (string path in old)
            {
                Guid ours;
                string name = path.Substring(path.LastIndexOf('\\') + 1);
                if (name.Length != Start.Length + 32 + End.Length || !Guid.TryParseExact(name.Substring(Start.Length, name.Length - Start.Length - End.Length), "N", out ours)) continue;
                Removed(end, name, "", 0);
            }
        }

        /// <summary>The trial makes things of these names and kinds alone, and a longer file is somebody's. `within`: as in Cleared.</summary>
        static bool Ours(FolderEntry e, string within)
        {
            if ((e.Attributes & ItemFacts.Reparse) != 0) return false;
            if ((e.Attributes & ItemFacts.Directory) != 0) return within.Length == 0 && (e.Name == Inner || e.Name == Renaming);
            string[] files = within.Length == 0 ? new[] { Item, Second, Dot, Dated } : within == Renaming ? new[] { Item, Second } : new string[0];
            return e.Size <= 1 && Array.IndexOf(files, e.Name) >= 0;
        }

        /// <summary>
        /// Takes away what a trial has made in this folder; false = something of somebody else is there. `look`: takes nothing, only
        /// says that. `within`: the name of the folder inside that of the trial, "" = that one itself. `own` = of this trial, so what
        /// does not let itself be opened is on its way out. To be asked inside Ask.Ask.
        /// </summary>
        static bool Cleared(MoveAsk ask, SafeFileHandle h, string within, bool look, bool own)
        {
            uint tag;
            FolderPlace place;
            if ((FileApi.Attributes(h, out tag) & ItemFacts.Reparse) != 0) return false;
            foreach (FolderEntry e in FileApi.Entries(h, false, out place))
            {
                bool isFolder = (e.Attributes & ItemFacts.Directory) != 0;
                if (!Ours(e, within))
                {
                    if (!own) return false;
                    continue;
                }
                if (look && !isFolder) continue;
                try
                {
                    using (Held one = new Held(ask, Opened(h, e.Name, Native.DELETE | Native.FILE_READ_ATTRIBUTES | Native.FILE_WRITE_ATTRIBUTES | (isFolder ? Native.FILE_READ_DATA : 0), NtFile.FILE_OPEN, (isFolder ? NtFile.FILE_DIRECTORY_FILE : NtFile.FILE_NON_DIRECTORY_FILE) | Options)))
                    {
                        if (isFolder && !Cleared(ask, one, e.Name, look, own)) return false;
                        if (look) continue;
                        // Stopped while it tried that one.
                        if ((e.Attributes & ItemFacts.ReadOnly) != 0) FileApi.SetBasic(one, 0, 0, 0, Normal);
                        int status = NtFile.Delete(one);
                        if (status < 0) throw NtFile.Error(status, "próba");
                    }
                }
                catch (Win32Exception x) { if (!own || ask.Problem(x.NativeErrorCode).Lost) throw; }
            }
            return true;
        }

        /// <summary>
        /// Takes the folder of a trial away with what the trial has made in it (Cleared), and only when nothing else is there.
        /// `share` 0 = only one that nobody has open. null = there is none, false = it stays.
        /// </summary>
        static bool? Removed(NetEnd end, string name, string within, uint share)
        {
            MoveAsk ask = end.Ask;
            bool own = share != 0;
            // An antivirus or an index on the server may be looking at it.
            int[] passing = own ? new[] { NtFile.STATUS_SHARING_VIOLATION, NtFile.STATUS_DIRECTORY_NOT_EMPTY } : new int[0];
            SafeFileHandle h = null;
            int status = ask.Open(out h, delegate(out SafeFileHandle o) { return NtFile.Open(end.Handle, name, Native.DELETE | Native.FILE_READ_DATA | Native.FILE_READ_ATTRIBUTES, NtFile.FILE_OPEN, NtFile.FILE_DIRECTORY_FILE | Options, share, null, out o); }, passing);
            if (status == NtFile.STATUS_OBJECT_NAME_NOT_FOUND) return null;
            if (status < 0)
            {
                DiskProblem p = ask.Refused(status);
                if (p.Lost) throw p;
                return false;
            }
            try
            {
                // All of it is looked at before anything of it goes.
                bool empty = (own || ask.Ask(delegate { return Cleared(ask, h, within, true, false); })) && ask.Ask(delegate { return Cleared(ask, h, within, false, own); });
                // Windows and Samba refuse this for a folder with anything in it, so also for what came a moment later.
                return empty && ask.Open(delegate { return NtFile.Delete(h); }, passing) >= 0;
            }
            catch (DiskProblem p)
            {
                if (p.Lost) throw;
                return false;
            }
            finally { ask.Close(h); }
        }

        /// <summary>One extended attribute: next, flags, length of the name, length of the value, name, 0, value.</summary>
        static byte[] Sample()
        {
            byte[] b = new byte[16];
            b[5] = 6;
            b[6] = 1;
            Encoding.ASCII.GetBytes("RS.TRY").CopyTo(b, 8);
            b[15] = 1;
            return b;
        }

        /// <summary>As a new opening sees it: the one that made the change may be told what it wants to hear.</summary>
        ItemFacts Back(string name)
        {
            return ask.Ask(delegate { using (Held h = Need(folder, name, Native.FILE_READ_ATTRIBUTES, NtFile.FILE_OPEN, Options)) return FileApi.Facts(h, false); });
        }

        /// <summary>FILE_ATTRIBUTE_NORMAL: none of the others.</summary>
        const uint Normal = 0x80;

        /// <summary>Those that can be both set and taken away.</summary>
        uint Attributes(string name, SafeFileHandle h, bool isFolder)
        {
            uint kept = isFolder ? ItemFacts.Directory : 0;
            foreach (uint a in new[] { ItemFacts.ReadOnly, ItemFacts.Hidden, ItemFacts.SystemFile, ItemFacts.Archive, ItemFacts.Temporary, ItemFacts.NotIndexed })
            {
                // Windows knows no temporary folders.
                if (isFolder && a == ItemFacts.Temporary) continue;
                uint one = a;
                if (Can("atrybut " + one.ToString("x", CultureInfo.InvariantCulture), delegate { FileApi.SetBasic(h, 0, 0, 0, one); return true; }) && (Back(name).Attributes & a) != 0) kept |= a;
            }
            ask.Do(delegate { FileApi.SetBasic(h, 0, 0, 0, Normal); });
            return kept & ~(Back(name).Attributes & ~(ItemFacts.Directory | ItemFacts.Sparse));
        }

        void Dates(string name, SafeFileHandle h)
        {
            // Far apart, so that a server that makes one of them out of another is found out.
            const long year = 315360000000000, created = MoveNet.TrialDate, written = created - 3 * year, accessed = created + 2 * year;
            if (!Can("daty", delegate { FileApi.SetBasic(h, created, accessed, written, 0); return true; }))
            {
                Limits.Created = Limits.Written = Limits.Accessed = MoveLimits.Own;
                return;
            }
            ItemFacts f = Back(name);
            Limits.Created = MoveNet.StepOf(created, f.Created);
            Limits.Written = MoveNet.StepOf(written, f.Written);
            Limits.Accessed = MoveNet.StepOf(accessed, f.Accessed);
        }

        /// <summary>
        /// Mover.Itself: this folder of the original is the one the copy goes to. Its list may come from the memory of Windows;
        /// a name that nobody has asked for yet does not.
        /// </summary>
        public bool In(IMoveItem item, ItemFacts facts, List<Listed> inside)
        {
            if (inside.Exists(delegate(Listed l) { return l.Name == Name; })) return true;
            NetItem there = item as NetItem;
            return there != null && MoveNet.MayBeOne(facts, end.Thing) && there.End.Exists(there.Handle, Name);
        }

        /// <summary>
        /// IMoveTarget.Holds. The server of a small network disk often says „NTFS” of a FAT32 below, so a long file is tried: only
        /// its length is set, on a file that goes at once.
        /// </summary>
        public bool Holds(long size)
        {
            if (size > Limits.Largest) return false;
            if (size <= held) return true;
            bool can = true, late = folder == null;
            try
            {
                // A file that has grown while it was copied: the folder of the trial went before the copying began.
                if (late) Begin();
                ask.Slowly(delegate
                {
                    using (Held h = Need(folder, "f", Work, NtFile.FILE_CREATE, NtFile.FILE_NON_DIRECTORY_FILE | DeleteOnClose))
                        try { FileApi.SetEnd(h, size); }
                        catch (Win32Exception e)
                        {
                            // Too long, not enough room, or a refusal in no particular words; a server that has gone is another matter.
                            if (ask.Problem(e.NativeErrorCode).Lost) throw;
                            can = false;
                        }
                });
            }
            finally { if (late) Dispose(); }
            if (can) held = size;
            else if (Free() > size) Limits.Largest = LongestOfFat;
            else return true;
            return can;
        }

        long Free()
        {
            long free = 0;
            int cluster;
            return ask.Ask(delegate { return FileApi.Space(end.Handle, out free, out cluster); }) ? free : 0;
        }

        /// <summary>IMoveTarget.Reason: each character and length is tried once, on a file that goes at once.</summary>
        public string Reason(string name, ItemFacts facts)
        {
            int bytes = Encoding.UTF8.GetByteCount(name);
            bool doubt = bytes > length || name[name.Length - 1] == '.' || name[name.Length - 1] == ' ' || MoveRules.NameReason(name) != null;
            foreach (char c in name) doubt |= !taken.Contains(c);
            if (doubt)
            {
                SafeFileHandle h = null;
                int status = ask.Open(out h, delegate(out SafeFileHandle o) { return NtFile.Open(folder, name, Work, NtFile.FILE_CREATE, NtFile.FILE_NON_DIRECTORY_FILE | DeleteOnClose, Native.SHARE_ALL, null, out o); });
                if (h != null) ask.Close(h);
                if (status < 0)
                {
                    DiskProblem p = ask.Refused(status);
                    if (p.Lost || p.Full) throw p;
                    return MoveNet.NameReason(name, p.Error, p.Message);
                }
                foreach (char c in name) taken.Add(c);
                length = Math.Max(length, bytes);
            }
            return DateReason(facts.Created, Limits.Created, 0) ?? DateReason(facts.Written, Limits.Written, 2) ?? DateReason(facts.Accessed, Limits.Accessed, 1);
        }

        string DateReason(long date, long step, int which)
        {
            if (step == MoveLimits.Own || date <= 0 || (date > Early && date < Late)) return null;
            bool kept = Can("data", delegate
            {
                using (Held h = Need(folder, Dated, Work, NtFile.FILE_CREATE, NtFile.FILE_NON_DIRECTORY_FILE | DeleteOnClose))
                {
                    FileApi.SetBasic(h, which == 0 ? date : 0, which == 1 ? date : 0, which == 2 ? date : 0, 0);
                    ItemFacts f = Back(Dated);
                    return MoveLimits.Near(which == 0 ? f.Created : which == 1 ? f.Accessed : f.Written, date, step);
                }
            });
            if (kept) return null;
            return "Serwer nie umie zapisać daty z roku " + DateTime.FromFileTimeUtc(date).Year.ToString(CultureInfo.InvariantCulture) + "." + (refused == null || MoveAsk.Unknown(refused.Error) ? "" : MoveNet.Said(refused.Message));
        }

        /// <summary>The folder goes now, also after a trial that failed halfway. May be called again.</summary>
        public void Dispose()
        {
            if (!made) return;
            made = false;
            // That alone takes it away. A server that did not hear it, or with something still open there, is asked again.
            if (folder != null) ask.Close(folder);
            folder = null;
            bool? gone = false;
            try { gone = Removed(end, Name, "", Native.SHARE_ALL); }
            catch (DiskProblem) { }
            if (gone == true || (gone == null && !unsure)) return;
            stayed = end.Place.Path.TrimEnd('\\') + "\\" + Name;
            Log("info", "na serwerze mógł zostać folder próbny, program spróbuje go jeszcze usunąć: " + stayed);
            Later(end.Place, Name, unsure, stayed);
        }

        static void Log(string level, string message) { AgentProgram.Send(new JObj().Set("type", "log").Set("level", level).Set("message", "przenoszenie: " + message)); }

        /// <summary>
        /// The server went away or would not give the folder up. It is asked again for some minutes on new connections, and nobody
        /// waits for that; if this program ends first, the folder goes with the next trial there. `unsure` = nobody knows whether it was
        /// made: „there is none” may still change then, the order is on its way.
        /// </summary>
        static void Later(NetPlace place, string name, bool unsure, string path)
        {
            Thread t = new Thread(delegate()
            {
                bool? gone = false;
                foreach (int seconds in new[] { 0, 5, 15, 30, 60, 120, 300 })
                {
                    Thread.Sleep(seconds * 1000);
                    gone = false;
                    try
                    {
                        using (MoveAsk ask = new MoveAsk(true, delegate { return false; }))
                        using (NetEnd there = NetEnd.Open(place, ask)) gone = Removed(there, name, "", Native.SHARE_ALL);
                    }
                    // Away still, or closed to this account by now. Anything else must not end the program either: nobody else is here.
                    catch (Exception) { }
                    if (gone == true || (gone == null && !unsure)) return;
                }
                if (gone == false) Log("warn", "folder próbny został na serwerze, następna próba w tym miejscu znów spróbuje go usunąć: " + path);
            });
            t.IsBackground = true;
            t.Start();
        }
    }
}
