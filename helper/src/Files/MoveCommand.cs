// move.check, move.start, move.cancel and move.left (docs/kontrakty.md 9): one thing at a time, on the rights of the user.
// The original stays where it is; the window then asks the service to take it into the quarantine.
using System;
using System.Collections.Generic;
using System.ComponentModel;
using System.Diagnostics;
using System.IO;
using System.Runtime.InteropServices;
using System.Security.Principal;
using System.Threading;
using Microsoft.Win32.SafeHandles;

namespace RegulatedSpace.Files
{
    public static class MoveCommand
    {
        const long EveryMs = 200;
        const string Untouched = " Oryginał leży tam, gdzie leżał.";

        static readonly object Gate = new object();
        /// <summary>The number of the move, or „left” while the journal is read.</summary>
        static string running;
        static volatile bool cancelled;
        /// <summary>The number under which the service is counting the original now.</summary>
        static volatile string counting;

        static void Take(string what)
        {
            const int patience = 20000;
            lock (Gate)
            {
                // Reading the journal is short: the first move of a day waits for it instead of failing.
                if (running == "left") Monitor.Wait(Gate, patience);
                if (running != null) throw new Refusal(Codes.Busy, running == "left" ? "Program sprawdza, co zostało po przerwanym przenoszeniu. Spróbuj za chwilę." : "Inne przenoszenie jeszcze trwa.");
                running = what;
                cancelled = false;
            }
        }

        static void Leave()
        {
            lock (Gate)
            {
                running = null;
                Monitor.PulseAll(Gate);
            }
        }

        public static void Cancel(string moveId)
        {
            lock (Gate)
            {
                if (moveId == null || running != moveId) throw new Refusal(Codes.Missing, "To przenoszenie już się nie toczy.");
                cancelled = true;
            }
            string id = counting;
            if (id != null) ThreadPool.QueueUserWorkItem(delegate { StopCounting(id); });
#if RS_TEST
            Go.Set();
#endif
        }

        static void StopCounting(string id)
        {
            try { NetService.Ask(new JObj().Set("cmd", "files.measureStop").Set("measureId", id)); }
            catch (Exception e) { AgentProgram.Send(new JObj().Set("type", "log").Set("level", "warn").Set("message", "przenoszenie: nie udało się przerwać liczenia: " + e.GetType().Name)); }
        }

        static string Account()
        {
            using (WindowsIdentity me = WindowsIdentity.GetCurrent()) return me.User.Value;
        }

        // ------------------------------------------------------------ the place of a test

        /// <summary>Where a test build may read and write; an ordinary one has only the general rules.</summary>
        sealed class Limits
        {
            public string From = null, To = null, Pause = null;
            public int Patience = MoveAsk.Patient;

#if RS_TEST
            /// <summary>Whether the disk of the copy has an arm, whatever Windows says; null = as it says.</summary>
            public bool? Arm;

            /// <summary>A shared folder of this very computer, made by the test.</summary>
            static string Root(string path, string account)
            {
                NetPlace n = NetLetters.PlaceOf(path);
                if (n == null) return PathGuard.ValidTestRoot(path, account);
                if (!n.Unc.StartsWith("\\\\localhost\\rs-", StringComparison.OrdinalIgnoreCase) && !n.Unc.StartsWith("\\\\127.0.0.1\\rs-", StringComparison.OrdinalIgnoreCase)) throw new Refusal(Codes.RefusedTest, "Wersja testowa działa tylko na udziale testu.");
                return n.Unc;
            }
#endif

            public static Limits Of(Dictionary<string, object> m)
            {
                Limits l = new Limits();
#if RS_TEST
                Dictionary<string, object> t = Json.Obj(m, "test");
                if (t == null) throw new Refusal(Codes.RefusedTest, "Wersja testowa działa tylko w miejscu testu.");
                string account = Account();
                l.From = Root(Json.Str(t, "from"), account);
                l.To = Json.Str(t, "to") == null ? null : Root(Json.Str(t, "to"), account);
                l.Pause = Json.Str(t, "pause");
                l.Patience = (int)Json.Long(t, "patience", MoveAsk.Patient);
                if (Json.Has(t, "arm")) l.Arm = Json.Bool(t, "arm", false);
#endif
                return l;
            }
        }

        static PathGuard Guard(string account, string testRoot)
        {
#if RS_TEST
            return new PathGuard(account, testRoot);
#else
            return new PathGuard(account);
#endif
        }

        // ------------------------------------------------------------ the folder of the copy

        sealed class Chosen : IDisposable
        {
            public SafeFileHandle Handle;
            /// <summary>null = it is on a network disk, and then so is Serial.</summary>
            public VolumeFacts Volume;
            public string Path, Serial;

            public void Dispose() { if (Handle != null) Handle.Dispose(); }
        }

        /// <summary>One end on a network disk, open; the caller closes what it asks with.</summary>
        static NetEnd OpenNet(NetPlace place, MoveAsk ask, string testRoot, bool root)
        {
            if (place.Rest.Length == 0 && !root) throw No("To cały dysk sieciowy. Wybierz coś w środku.");
#if RS_TEST
            if (testRoot == null || !Protected.Within(place.Unc, testRoot)) throw new Refusal(Codes.RefusedTest, "Wersja testowa działa tylko w miejscu testu.");
#endif
            return NetEnd.Open(place, ask);
        }

        static string SerialOf(SafeFileHandle h)
        {
            byte[] id = new byte[24];
            if (!Native.GetFileInformationByHandleEx(h, 18, id, id.Length)) throw new Win32Exception(Marshal.GetLastWin32Error());
            return BitConverter.ToUInt64(id, 0).ToString("x16", System.Globalization.CultureInfo.InvariantCulture);
        }

        /// <summary>The guard refuses the root of a disk, because nothing may be done to it; a file may still be put there.</summary>
        static Chosen OpenFolder(string path, string account, string testRoot)
        {
            Chosen c = new Chosen();
            if (path.Length > 3)
            {
                GuardedPath g = Guard(account, testRoot).Open(path, Native.READ_CONTROL);
                c.Handle = g.Handle;
                c.Volume = g.Volume;
                c.Path = g.Path;
                if (!g.Directory)
                {
                    c.Dispose();
                    throw new Refusal(Codes.Refused, "Miejsce docelowe nie jest folderem.");
                }
            }
            else
            {
#if RS_TEST
                if (!string.Equals(path, testRoot, StringComparison.OrdinalIgnoreCase)) throw new Refusal(Codes.RefusedTest, "Wersja testowa działa tylko w miejscu testu.");
#endif
                c.Volume = Volumes.NeedInternalNtfs(path.Substring(0, 1).ToUpperInvariant());
                c.Path = c.Volume.Root;
                int status = NtFile.Open(null, c.Volume.Device + "\\", Native.FILE_READ_ATTRIBUTES | Native.FILE_TRAVERSE | Native.READ_CONTROL, NtFile.FILE_OPEN, NtFile.FILE_DIRECTORY_FILE | NtFile.FILE_OPEN_FOR_BACKUP_INTENT, Native.SHARE_ALL, null, out c.Handle);
                if (status < 0) throw new Refusal(Codes.Failed, "Dysk " + c.Volume.Letter + ": nie dał się otworzyć (" + NtFile.Error(status, "korzeń").Message + ").");
            }
            c.Serial = SerialOf(c.Handle);
            return c;
        }

        // ------------------------------------------------------------ one move

        sealed class Move : IDisposable
        {
            public string Id, To, Name;
            public GuardedPath From;
            /// <summary>The thing as the list of its folder would give it.</summary>
            public Listed Top;
            public Chosen Folder;
            public DiskMemory Memory;
            public MoveJournal Journal;
            public Leftover Left;
            public Mover Mover;
            /// <summary>The side that is on a network disk; null = it is on a disk of this computer.</summary>
            public NetEnd NetFrom, NetTo;
            public MoveAsk AskFrom, AskTo;
            public NetTry Tried;
            /// <summary>On a server that does not tell where its folders lie: some may be links it follows by itself.</summary>
            public bool MaybeLinks;
            /// <summary>What the quarantine will compare the original with, counted after its last change; null = it did not change, or nobody could count.</summary>
            public object Fresh;
            /// <summary>Where the thing is on this computer, when a shared folder led back to it; null = on another one.</summary>
            public string Here;

            public void Dispose()
            {
                if (Journal != null) Journal.Dispose();
                if (Memory != null && ((AskTo != null && AskTo.Abandoned) || (AskFrom != null && AskFrom.Abandoned))) Memory.Leave();
                if (Memory != null) Memory.Dispose();
                if (Tried != null) Tried.Dispose();
                // Those on a network disk belong to NetTo and NetFrom.
                if (Folder != null && NetTo == null) Folder.Dispose();
                if (From != null && NetFrom == null) From.Dispose();
                if (NetTo != null) NetTo.Dispose();
                if (NetFrom != null) NetFrom.Dispose();
                if (AskTo != null) AskTo.Dispose();
                if (AskFrom != null) AskFrom.Dispose();
            }
        }

        /// <summary>
        /// The answer comes after everything that is quick to know, and for a single file after all of it. A folder is looked at
        /// after the answer: with many files that takes longer than the window waits.
        /// </summary>
        public static void Start(long id, Dictionary<string, object> m)
        {
            string moveId = Guid.NewGuid().ToString("N");
            Thread t = new Thread(delegate()
            {
                JObj end;
                try { Take(moveId); }
                catch (Refusal e)
                {
                    AgentProgram.Send(Lines.No(id, e.Code, e.Message));
                    return;
                }
                try { end = Whole(id, moveId, m); }
                // Before the last word: the window may start the next one right after it.
                finally { Leave(); }
                AgentProgram.Send(end);
            });
            t.IsBackground = true;
            t.Start();
        }

        /// <summary>The last thing to say: how the move ended, or that it did not begin.</summary>
        static JObj Whole(long id, string moveId, Dictionary<string, object> m)
        {
            Move move = null;
            try
            {
                try
                {
                    CloudFiles.Expose();
                    move = Prepare(moveId, Json.Str(m, "path"), Json.Str(m, "to"), Limits.Of(m));
                    if (!move.From.Directory) move.Mover.Look();
                }
                catch (Refusal e) { return Lines.No(id, e.Code, e.Message); }
                catch (MoveCancelled) { return Lines.No(id, Codes.Refused, "Przenoszenie zostało przerwane."); }
                catch (Exception e) { return Lines.No(id, Codes.Failed, "Przenoszenie nie zaczęło się: " + e.Message); }
                AgentProgram.Send(Lines.Ok(id).Set("moveId", moveId));
                return Run(move);
            }
            finally { if (move != null) move.Dispose(); }
        }

        static Refusal No(string why) { return new Refusal(Codes.Refused, why); }

        /// <summary>
        /// move.check: the same refusals as move.start, and what to know before it starts. What a server keeps of a file is tried
        /// there in a folder that goes when it is closed; one that went off itself may keep it for a while (NetTry.Dispose).
        /// </summary>
        public static void Check(JObj r, Dictionary<string, object> m)
        {
            CloudFiles.Expose();
            string account = Account();
            using (Move v = Allowed(account, Json.Str(m, "path"), Json.Str(m, "to"), Limits.Of(m), delegate { return false; }, CheckMs))
            {
                try { r.Set("notes", Notes(v, account)); }
                catch (DiskProblem p) { throw Silent(p, v.NetFrom == null ? null : v.NetFrom.Place, v.NetTo == null ? null : v.NetTo.Place); }
            }
        }

        /// <summary>The window lists them by the sentence itself, so none may come twice.</summary>
        static List<object> Notes(Move v, string account)
        {
            List<object> notes = new List<object>();
            foreach (string note in new[]
            {
                MoveRules.CloudNote(v.From.Path, false, false),
                MoveRules.CloudNote(v.To, (v.NetTo != null ? v.NetTo.Mark(MoveRules.HintMarks, true) : HomePlaces.MarkAbove(v.To, MoveRules.HintMarks)) != null, true),
                v.MaybeLinks ? MoveNet.MaybeLinks : null,
                v.NetFrom != null && v.Top.Folder ? MoveNet.Opened : null,
                v.NetTo != null ? null : v.NetFrom != null ? MoveNet.RightsOfFolder : OwnersNote(v, account)
            }) if (note != null) notes.Add(note);
            if (v.NetTo != null)
            {
                // Two shared folders of one server can lie on one disk of it; only the number of that disk hints at it.
                bool one = v.NetFrom != null && v.NetFrom.Serial != 0 && v.NetFrom.Serial == v.NetTo.Serial;
                foreach (string note in MoveNet.TargetNotes(v.Tried.Limits, v.Top.Attributes, new NetTarget(v.NetTo, v.Tried).Free() != long.MaxValue, one)) notes.Add(note);
            }
            return notes;
        }

        static string OwnersNote(Move v, string account)
        {
            // A file keeps rights that are only its own; the others come from the new folder.
            return FileApi.OnlyOwnRights(v.From.Handle) ? null : MoveRules.ReadersNote(FileApi.Readers(v.From.Handle, false), FileApi.Readers(v.Folder.Handle, true), account);
        }

        /// <summary>The window waits 30 seconds for move.check (request in src/main/helper/client.ts).</summary>
        const int CheckMs = 24000;

        /// <summary>
        /// Both sides open and every rule passed that does not need to look inside. `stop`: the user has called it off. `within`:
        /// how long the questions to servers may take together, in milliseconds; 0 = as long as each of them needs.
        /// </summary>
        static Move Allowed(string account, string path, string to, Limits limits, Func<bool> stop, int within)
        {
            Stopwatch since = Stopwatch.StartNew();
            if (string.IsNullOrEmpty(path) || string.IsNullOrEmpty(to)) throw new Refusal(Codes.Argument, "Brak ścieżki.");
            int cut = to.LastIndexOf('\\');
            NetPlace toNet = NetLetters.PlaceOf(to), fromNet = NetLetters.PlaceOf(path);
            if (cut < 2 || (toNet == null ? to[1] != ':' : toNet.Rest.Length == 0)) throw new Refusal(Codes.Argument, "Miejsce docelowe musi być pełną ścieżką z nazwą, na przykład D:\\Folder\\plik.txt albo \\\\serwer\\folder\\plik.txt.");
            string name = to.Substring(cut + 1), folder = cut == 2 ? to.Substring(0, 3) : to.Substring(0, cut);
            string why = MoveRules.NameReason(name);
            if (why != null) throw No(why);
            Move v = new Move();
            bool ready = false;
            try
            {
                v.Name = name;
                MovePlaces places = HomePlaces.Read(account), distant = fromNet == null && toNet == null ? null : MoveNet.OnNetwork(places, HomePlaces.KnownAnywhere(), NetLetters.PlaceOf);
                if (fromNet == null) FromHere(v, path, account, limits, places);
                else
                {
                    v.AskFrom = new MoveAsk(false, stop);
                    v.AskFrom.Within(within);
                    FromNet(v, fromNet, limits, places, distant);
                }
                why = MoveRules.InsideReason(v.Top.Name) ?? (v.Top.Folder ? null : MoveRules.FileReason(v.Top.Name));
                if (why != null) throw No(why);
                if (toNet == null) ToHere(v, folder, account, limits, places);
                else
                {
                    v.AskTo = new MoveAsk(true, stop);
                    // Both sides together: the window waits for one answer.
                    if (within != 0) v.AskTo.Within(Math.Max(1, within - (int)since.ElapsedMilliseconds));
                    ToNet(v, NetLetters.PlaceOf(folder), limits, places, distant);
                }
                ready = true;
                return v;
            }
            // A server that does not answer, while nothing is on its way yet.
            catch (DiskProblem p) { throw Silent(p, fromNet, toNet); }
            finally { if (!ready) v.Dispose(); }
        }

        static Refusal Silent(DiskProblem p, NetPlace from, NetPlace to)
        {
            return new Refusal(Codes.Failed, "Dysk " + NetEnd.DiskOf(p.Copy ? to : from) + (p.Lost ? " nie odpowiada. " : " zwrócił błąd. ") + p.Message);
        }

        static void SetTop(Move v, uint attributes, uint tag)
        {
            v.Top.Name = v.From.Path.Substring(v.From.Path.LastIndexOf('\\') + 1);
            v.Top.Folder = v.From.Directory;
            v.Top.Attributes = attributes;
            v.Top.Tag = tag;
        }

        static void Need(string why) { if (why != null) throw No(why); }

        static void FromHere(Move v, string path, string account, Limits limits, MovePlaces places)
        {
            v.From = Guard(account, limits.From).Open(path, Native.READ_CONTROL);
            Need(MoveRules.SourceReason(v.From.Path, places));
            uint tag;
            uint attributes = Folders.Attributes(v.From.Handle, out tag);
            Need(MoveRules.KindReason(attributes, tag));
            if (CloudFiles.InSyncRoot(v.From.Handle)) throw No(MoveRules.AboveReason(""));
            // The quarantine will not take the original from there; better to hear it now than after an hour of copying.
            string mark = HomePlaces.MarkAbove(v.From.Path, MoveRules.MarksAbove) ?? HomePlaces.MarkAbove(v.From.Path + "\\", MoveRules.HintMarks);
            if (mark == null && HomePlaces.InBareRepository(v.From.Path)) mark = QuarantineRules.Repository[0];
            if (mark != null) throw No(MoveRules.AboveReason(mark));
            SetTop(v, attributes, tag);
        }

        static void FromNet(Move v, NetPlace place, Limits limits, MovePlaces places, MovePlaces distant)
        {
            NetEnd e = v.NetFrom = OpenNet(place, v.AskFrom, limits.From, false);
            v.From = new GuardedPath();
            v.From.Handle = e.Handle;
            v.From.Path = place.Path;
            v.From.Directory = e.Thing.Folder;
            Need(MoveNet.SourceReason(place.Rest, e.Windows) ?? MoveRules.SourceReason(place.Unc, distant));
            // A shared folder of this computer: the rules for its own files hold on every way to them.
            string here = NetHome.PathOf(e.Thing.Reference, delegate(SafeFileHandle h, string p) { return FileApi.Facts(h, e.Journal).SameAs(e.Thing); });
            if (here != null) Need(MoveRules.SourceReason(here, places));
            Need(MoveRules.KindReason(e.Thing.Attributes, e.Thing.Tag));
            string mark = e.Mark(MoveRules.MarksAbove, false) ?? e.Mark(MoveRules.HintMarks, true);
            if (mark == null && e.InBareRepository()) mark = QuarantineRules.Repository[0];
            if (mark != null) throw No(MoveRules.AboveReason(mark));
            Need(e.LinkReason(out v.MaybeLinks));
            Need(e.Kept());
            SetTop(v, e.Thing.Attributes, e.Thing.Tag);
            v.Here = here;
        }

        static void ToHere(Move v, string folder, string account, Limits limits, MovePlaces places)
        {
            v.Folder = OpenFolder(folder, account, limits.To);
            v.To = v.Folder.Path.TrimEnd('\\') + "\\" + v.Name;
            if (v.NetFrom == null)
            {
                // Two letters of one disk (`subst`) do not pass the guard; two partitions of one drive are two disks here, as in Explorer.
                if (v.Folder.Volume.Device == v.From.Volume.Device || v.Folder.Serial == SerialOf(v.From.Handle)) throw No(MoveNet.SameDisk);
            }
            else if (v.Here != null && v.Here[0] == v.Folder.Path[0]) throw No(Protected.Within(v.Folder.Path, v.Here) ? MoveNet.Itself : MoveNet.SameDisk);
            Need(MoveRules.TargetReason(v.Folder.Path, places));
            uint tag;
            uint attributes = Folders.Attributes(v.Folder.Handle, out tag);
            Attributes(attributes, tag, CloudFiles.InSyncRoot(v.Folder.Handle));
            string mark = HomePlaces.MarkAbove(v.To, MoveRules.MarksAbove);
            if (mark != null) throw No(MoveRules.AboveReason(mark) + " Wybierz inne miejsce docelowe.");
            SafeFileHandle there;
            int status = NtFile.Open(v.Folder.Handle, v.Name, Native.FILE_READ_ATTRIBUTES, NtFile.FILE_OPEN, NtFile.FILE_OPEN_REPARSE_POINT | NtFile.FILE_OPEN_FOR_BACKUP_INTENT | NtFile.FILE_OPEN_NO_RECALL, Native.SHARE_ALL, null, out there);
            if (there != null) there.Dispose();
            if (status != NtFile.STATUS_OBJECT_NAME_NOT_FOUND) throw No(Taken(v.Name));
        }

        static string Taken(string name) { return "W folderze docelowym jest już coś o nazwie „" + name + "”. Program niczego nie nadpisuje."; }

        static void Attributes(uint attributes, uint tag, bool synced)
        {
            if (ItemFacts.Cloud(attributes, tag) || synced) throw No("To miejsce synchronizuje się z chmurą, więc plik zostałby tam wysłany. Wybierz inne miejsce docelowe.");
            if ((attributes & ItemFacts.Encrypted) != 0) throw No("Folder docelowy szyfruje swoje pliki (EFS), więc kopia nie byłaby taka sama. Wybierz inne miejsce docelowe.");
        }

        static void ToNet(Move v, NetPlace place, Limits limits, MovePlaces places, MovePlaces distant)
        {
            NetEnd e = v.NetTo = OpenNet(place, v.AskTo, limits.To, true);
            v.Folder = new Chosen();
            v.Folder.Handle = e.Handle;
            v.Folder.Path = place.Path;
            v.To = place.Path.TrimEnd('\\') + "\\" + v.Name;
            if (!e.Thing.Folder) throw No("Miejsce docelowe nie jest folderem.");
            if (v.NetFrom != null && MoveNet.OneShare(v.NetFrom.Place, place)) throw No(v.From.Directory && Protected.Within(place.Unc, v.NetFrom.Place.Unc) ? MoveNet.Itself : MoveNet.SameDisk);
            Need(MoveNet.TargetReason(place.Rest, e.Windows) ?? MoveRules.TargetReason(place.Unc, distant));
            Attributes(e.Thing.Attributes, e.Thing.Tag, false);
            string mark = e.Mark(MoveRules.MarksAbove, true);
            if (mark != null) throw No(MoveRules.AboveReason(mark) + " Wybierz inne miejsce docelowe.");
            if (e.Exists(e.Handle, v.Name)) throw No(Taken(v.Name));

            v.Tried = new NetTry(e);
            // What was just made there is seen from the other side too: only that proves one place, not the numbers of a server.
            string made = NetHome.PathOf(v.Tried.Number, delegate(SafeFileHandle h, string p) { return p.EndsWith("\\" + v.Tried.Name, StringComparison.Ordinal); });
            if (made != null)
            {
                string folder = made.Substring(0, made.LastIndexOf('\\')), from = v.NetFrom == null ? v.From.Path : v.Here;
                if (from != null && from[0] == made[0]) throw No(Protected.Within(folder, from) ? MoveNet.Itself : MoveNet.SameDisk);
                Need(MoveRules.TargetReason(folder + "\\", places));
            }
            if (v.NetFrom != null) Need(v.NetFrom.SamePlace(e, v.Tried.Name));
            Need(v.Tried.Reason(v.Name, v.NetFrom == null ? FileApi.Facts(v.From.Handle) : v.NetFrom.Thing));
            if (!v.Top.Folder && LengthOf(v) > v.Tried.Limits.Largest) throw No(MoveNet.TooLong);
        }

        /// <summary>Of a single file: a longer one than the disk can have is refused already when the window asks.</summary>
        static long LengthOf(Move v)
        {
            Func<long> length = delegate { return FileApi.MainData(v.From.Handle).Size; };
            return v.NetFrom == null ? length() : v.AskFrom.Ask(length);
        }

        /// <summary>How many files at once a move begins with, and the most it may come to (MovePace.cs).</summary>
        const int Threads = 4, ThreadsOfServer = 8, MostThreads = 16;

        /// <summary>A disk with an arm, or one Windows knows nothing of, has to show first that more at once is worth it.</summary>
        static int Beginning(Move v)
        {
            if ((v.NetFrom == null && !FileApi.Armless(v.From.Volume.Letter)) || (v.NetTo == null && !FileApi.Armless(v.Folder.Volume.Letter))) return 1;
            return v.NetFrom != null || v.NetTo != null ? ThreadsOfServer : Threads;
        }

        static Move Prepare(string moveId, string path, string to, Limits limits)
        {
            string account = Account();
            Move v = Allowed(account, path, to, limits, delegate { return cancelled; }, 0);
            bool ready = false;
            try
            {
                v.Id = moveId;
                v.Journal = OpenJournal(account);
                if (v.Journal == null) throw new Refusal(Codes.Busy, "Inne okno programu właśnie coś przenosi.");
                v.Left = new Leftover();
                v.Left.Move = moveId;
                v.Left.Folder = v.NetTo == null ? v.Folder.Path : v.NetTo.Place.Unc;
                v.Left.Volume = v.NetTo == null ? v.Folder.Serial : MoveNet.VolumeOf(v.NetTo.Place);
                v.Left.From = v.From.Path;
                v.Memory = new DiskMemory();
                IMoveSource source = v.NetFrom == null ? new DiskSource(v.From) : new NetSource(v.NetFrom);
                IMoveTarget target = v.NetTo == null ? (IMoveTarget)new DiskTarget(v.Folder.Handle, v.Folder.Volume, account) : new NetTarget(v.NetTo, v.Tried);
#if RS_TEST
                if (limits.Arm != null && target is DiskTarget) ((DiskTarget)target).Armless = !limits.Arm.Value;
#endif
                v.Mover = new Mover(source, target, v.Memory, v.Top, v.Left.Name, v.Name);
                if (v.Tried != null) v.Mover.Itself = v.Tried.In;
                foreach (MoveAsk ask in new[] { v.AskFrom, v.AskTo }) if (ask != null) ask.Patience = limits.Patience;
                v.Mover.Starting = CloudFiles.Expose;
                int beginning = Beginning(v);
                v.Mover.Pace = delegate { return new MovePace(beginning, MostThreads); };
                v.Mover.Cancelled = delegate { return cancelled; };
                v.Mover.Created = delegate(long reference) { v.Journal.Created(v.Left, reference); };
                v.Mover.Report = Reporter(moveId);
                v.Mover.Recount = delegate { v.Fresh = Counted(v.From.Path); };
#if RS_TEST
                v.Mover.At = delegate(string point) { if (point == limits.Pause) Wait(moveId, point); };
#endif
                ready = true;
                return v;
            }
            finally { if (!ready) v.Dispose(); }
        }

        /// <summary>
        /// The answer of files.measure for the original as it is now. Without one the copy is as good, only the original will not leave:
        /// the numbers the window has are older than its last change.
        /// </summary>
        static object Counted(string path)
        {
            JObj r = new JObj();
            Dictionary<string, object> asked = new Dictionary<string, object>();
            asked["paths"] = new List<object> { path };
            asked["leaving"] = true;
            // As long as the window gives the first counting: it is the same folder.
            asked["seconds"] = (long)NetCommands.MostSeconds;
            string number = Guid.NewGuid().ToString("N"), why;
            asked["measureId"] = number;
            counting = number;
            try
            {
                // „Przerwij” comes before the number is known here or after it, and then it stops the counting.
                if (cancelled) return null;
                NetCommands.Measure(r, asked);
                object one = ((List<object>)r["items"])[0];
                System.Collections.IDictionary said = one as System.Collections.IDictionary;
                if (said != null && said["stamp"] is string) return one;
                why = said == null ? "brak odpowiedzi" : said["code"] as string;
            }
            catch (Refusal e) { why = e.Code; }
            catch (Exception e) { why = e.GetType().Name; }
            finally { counting = null; }
            AgentProgram.Send(new JObj().Set("type", "log").Set("level", "warn").Set("message", "przenoszenie: oryginał zmienił się i nie dał się policzyć od nowa: " + why));
            return null;
        }

        static Action<string, long, long> Reporter(string moveId)
        {
            long saidAt = 0;
            string said = null;
            return delegate(string phase, long done, long total)
            {
                long now = Tickets.NowMs();
                if (phase == said && now >= saidAt && now - saidAt < EveryMs) return;
                said = phase;
                saidAt = now;
                AgentProgram.Send(new JObj().Set("type", "move.progress").Set("moveId", moveId).Set("phase", phase).Set("done", done).Set("total", total));
            };
        }

        static JObj Run(Move v)
        {
            JObj end = new JObj();
            bool begun = false;
            try
            {
                if (v.From.Directory) v.Mover.Look();
                v.Mover.At("looked");
                // What was tried there is known now, and the folder of the attempt would be in the way.
                if (v.Tried != null) v.Tried.Dispose();
                // Written before the copy exists: a copy nobody knows about would stay forever.
                v.Journal.Begin(v.Left);
                begun = true;
                MoveResult r = v.Mover.Run();
                end.Set("type", "move.done").Set("moveId", v.Id).Set("path", v.From.Path).Set("to", v.To)
                    .Set("record", r.Reference & 0xFFFFFFFFFFFF).Set("seq", (r.Reference >> 48) & 0xFFFF).Set("bytes", r.Bytes).Set("files", r.Files).Set("shared", r.Shared);
                if (v.Fresh != null) end.Set("fresh", v.Fresh);
            }
            catch (MoveCancelled)
            {
                end.Set("type", "move.cancelled").Set("moveId", v.Id);
                if (v.Mover.Left != null) end.Set("error", "Przerwano." + Rest(v));
            }
            catch (Refusal e) { Failed(end, v, e.Code, e.Message); }
            catch (Exception e) { Failed(end, v, Codes.Failed, "Przenoszenie nie udało się: " + e.Message); }
            try
            {
                if (begun && (v.Mover.Left == null || !v.Mover.Left.StartsWith(v.Left.Name, StringComparison.Ordinal))) v.Journal.Gone(v.Left);
            }
            // The next look at the journal finds no such copy and forgets the line.
            catch (IOException) { }
            return end;
        }

        static void Failed(JObj end, Move v, string code, string why)
        {
            if (v.Mover.Technical != null) AgentProgram.Send(new JObj().Set("type", "log").Set("level", "warn").Set("message", "przenoszenie: " + v.Mover.Technical));
            end.Set("type", "move.failed").Set("moveId", v.Id).Set("code", code).Set("error", why + Rest(v));
        }

        /// <summary>Where the original is and what stayed at the new place, for the end of the sentence.</summary>
        static string Rest(Move v)
        {
            Mover m = v.Mover;
            if (m.Left == null) return Untouched;
            string folder = v.Folder.Path.TrimEnd('\\') + "\\", path = "„" + folder + m.Left + "”.";
            if (m.Perhaps) return Untouched + " Nie wiadomo, czy na dysku docelowym powstał już początek kopii. Jeśli tak, leży tutaj: " + path;
            if (m.OrNamed != null) return Untouched + " Kopia jest cała i sprawdzona, ale nie wiadomo, czy dostała już swoją nazwę. Leży tutaj: „" + folder + m.OrNamed + "” albo tutaj: " + path;
            if (m.Missing != null) return " Oryginału „" + v.From.Path + m.Missing + "” nie ma już na swoim miejscu. Jego kopia została, bo może być jedyna: " + path;
            if (m.Unsure) return " Nie udało się sprawdzić, czy oryginał jest na swoim miejscu, więc kopia została: " + path;
            return Untouched + (m.Ready ? " Kopia leży tutaj: " + path : " Nie cała kopia dała się usunąć, została: " + path);
        }

        // ------------------------------------------------------------ after a sudden end

        static string JournalFolder(string account)
        {
            string profile = Places.Profile(account);
            if (profile == null) throw new Refusal(Codes.Failed, "Nie udało się ustalić folderu Twojego konta.");
            return profile + "\\AppData\\Local\\" + Names.Folder;
        }

        /// <summary>null = another agent has it, so another window is moving something.</summary>
        static MoveJournal OpenJournal(string account)
        {
            string folder = JournalFolder(account);
            try
            {
                Directory.CreateDirectory(folder);
                FileStream f = new FileStream(folder + "\\move.json", FileMode.OpenOrCreate, FileAccess.ReadWrite, FileShare.None);
                return new MoveJournal(f, delegate { f.Flush(true); });
            }
            catch (IOException e)
            {
                const int sharing = unchecked((int)0x80070020);
                if (e.HResult == sharing) return null;
                throw new Refusal(Codes.Failed, "Nie udało się zapisać, co jest przenoszone, więc nic nie zostało przeniesione. " + e.Message);
            }
            catch (UnauthorizedAccessException e) { throw new Refusal(Codes.Failed, "Nie udało się zapisać, co jest przenoszone, więc nic nie zostało przeniesione. " + e.Message); }
        }

        /// <summary>
        /// move.left: the copies that stayed after a sudden end or a removal that did not work, for the window. Nothing is
        /// removed here: somebody may have worked on them since, so only a click sends them away.
        /// </summary>
        public static void Unfinished(JObj r)
        {
            string account = Account();
            List<object> items = new List<object>();
            r.Set("items", items);
            if (!File.Exists(JournalFolder(account) + "\\move.json")) return;
            List<Leftover> distant = new List<Leftover>(), gone = new List<Leftover>();
            Take("left");
            try
            {
                using (MoveJournal journal = OpenJournal(account))
                {
                    if (journal == null) throw new Refusal(Codes.Busy, "Inne okno programu właśnie coś przenosi.");
                    foreach (Leftover l in journal.Left.ToArray())
                    {
                        if (l.Remote)
                        {
                            distant.Add(l);
                            continue;
                        }
                        string letter = LetterOf(l.Volume);
                        // Its disk is not here today.
                        if (letter == null) continue;
                        string path = PathOf(l, letter);
                        if (path == null) journal.Gone(l);
                        else items.Add(new JObj().Set("id", l.Move).Set("path", path).Set("from", l.From));
                    }
                }
            }
            finally { Leave(); }
            // A silent server takes its time, and a move that starts meanwhile must not wait for it.
            NetLeft net = new NetLeft();
            foreach (Leftover l in distant)
            {
                bool away;
                string path = net.PathOf(l, out away);
                if (away) gone.Add(l);
                else if (path != null) items.Add(new JObj().Set("id", l.Move).Set("path", path).Set("from", l.From));
            }
            if (gone.Count > 0) Forget(account, gone);
        }

        /// <summary>Copies that are not there any more. While something is moving the lines stay: the next look finds the same.</summary>
        static void Forget(string account, List<Leftover> gone)
        {
            lock (Gate)
            {
                if (running != null) return;
                running = "left";
            }
            try
            {
                using (MoveJournal journal = OpenJournal(account))
                {
                    if (journal == null) return;
                    foreach (Leftover l in gone)
                    {
                        Leftover same = journal.Left.Find(delegate(Leftover x) { return x.Move == l.Move; });
                        if (same != null) journal.Gone(same);
                    }
                }
            }
            finally { Leave(); }
        }

        /// <summary>
        /// Where the copy is now, also when a folder above it has another name; null = it is not there, somebody gave it a name
        /// of his own, or it lies in the quarantine or the bin.
        /// </summary>
        static string PathOf(Leftover l, string letter)
        {
            string path;
            // Ended before the number was written down.
            if (l.Reference == 0)
            {
                path = letter + l.Folder.Substring(1).TrimEnd('\\') + "\\" + l.Name;
                return File.Exists("\\\\?\\" + path) || Directory.Exists("\\\\?\\" + path) ? path : null;
            }
            VolumeFacts v = Volumes.NeedInternalNtfs(letter);
            using (SafeFileHandle root = PathGuard.OpenRoot(v))
            using (SafeFileHandle h = PathGuard.OpenById(root, l.Reference))
            {
                if (h == null) return null;
                path = PathGuard.PathOnVolume(h, v);
                return path.StartsWith("\\$", StringComparison.Ordinal) || !path.EndsWith("\\" + l.Name, StringComparison.OrdinalIgnoreCase) ? null : letter + ":" + path;
            }
        }

        /// <summary>The disk with this number, whatever its letter is today; null = it is not here.</summary>
        static string LetterOf(string serial)
        {
            uint letters = Native.GetLogicalDrives();
            for (int i = 0; i < 26; i++)
            {
                if ((letters & (1u << i)) == 0) continue;
                string letter = ((char)('A' + i)).ToString();
                try
                {
                    VolumeFacts v = Volumes.NeedInternalNtfs(letter);
                    SafeFileHandle root;
                    if (NtFile.Open(null, v.Device + "\\", Native.FILE_READ_ATTRIBUTES, NtFile.FILE_OPEN, NtFile.FILE_DIRECTORY_FILE | NtFile.FILE_OPEN_FOR_BACKUP_INTENT, Native.SHARE_ALL, null, out root) < 0) continue;
                    using (root) if (SerialOf(root) == serial) return letter;
                }
                catch (Refusal) { }
                catch (Win32Exception) { }
            }
            return null;
        }

        public static void Free(JObj r, Dictionary<string, object> m) { CloudFiles.Free(r, Guard(Account(), Limits.Of(m).From), Json.Str(m, "path")); }

#if RS_TEST
        static readonly AutoResetEvent Go = new AutoResetEvent(false);

        static void Wait(string moveId, string point)
        {
            Go.Reset();
            AgentProgram.Send(new JObj().Set("type", "move.test").Set("moveId", moveId).Set("at", point));
            Go.WaitOne();
        }

        /// <summary>move.test.go: the test did what it wanted in the pause.</summary>
        public static void Continue() { Go.Set(); }
#endif
    }
}
