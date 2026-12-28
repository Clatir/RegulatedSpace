// move.check, move.start, move.cancel and move.left (docs/kontrakty.md 9): one thing at a time, on the rights of the user.
// The original stays where it is; the window then asks the service to take it into the quarantine.
using System;
using System.Collections.Generic;
using System.ComponentModel;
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
#if RS_TEST
            Go.Set();
#endif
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

            public static Limits Of(Dictionary<string, object> m)
            {
                Limits l = new Limits();
#if RS_TEST
                Dictionary<string, object> t = Json.Obj(m, "test");
                if (t == null) throw new Refusal(Codes.RefusedTest, "Wersja testowa działa tylko w miejscu testu.");
                string account = Account();
                l.From = PathGuard.ValidTestRoot(Json.Str(t, "from"), account);
                l.To = Json.Str(t, "to") == null ? null : PathGuard.ValidTestRoot(Json.Str(t, "to"), account);
                l.Pause = Json.Str(t, "pause");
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
            public VolumeFacts Volume;
            public string Path, Serial;

            public void Dispose() { if (Handle != null) Handle.Dispose(); }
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

            public void Dispose()
            {
                if (Journal != null) Journal.Dispose();
                if (Memory != null) Memory.Dispose();
                if (Folder != null) Folder.Dispose();
                if (From != null) From.Dispose();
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

        /// <summary>move.check: the same refusals as move.start, and what to know before it starts. Nothing is written.</summary>
        public static void Check(JObj r, Dictionary<string, object> m)
        {
            CloudFiles.Expose();
            string account = Account();
            using (Move v = Allowed(account, Json.Str(m, "path"), Json.Str(m, "to"), Limits.Of(m)))
            {
                // A file keeps rights that are only its own; the others come from the new folder.
                bool own = FileApi.OnlyOwnRights(v.From.Handle);
                List<object> notes = new List<object>();
                foreach (string note in new[]
                {
                    MoveRules.CloudNote(v.From.Path, false, false),
                    MoveRules.CloudNote(v.To, HomePlaces.MarkAbove(v.To, MoveRules.HintMarks) != null, true),
                    own ? null : MoveRules.ReadersNote(FileApi.Readers(v.From.Handle, false), FileApi.Readers(v.Folder.Handle, true), account)
                }) if (note != null) notes.Add(note);
                r.Set("notes", notes);
            }
        }

        /// <summary>Both sides open and every rule passed that does not need to look inside.</summary>
        static Move Allowed(string account, string path, string to, Limits limits)
        {
            if (string.IsNullOrEmpty(path) || string.IsNullOrEmpty(to)) throw new Refusal(Codes.Argument, "Brak ścieżki.");
            int cut = to.LastIndexOf('\\');
            if (cut < 2 || to[1] != ':') throw new Refusal(Codes.Argument, "Miejsce docelowe musi być pełną ścieżką z nazwą, na przykład D:\\Folder\\plik.txt.");
            string name = to.Substring(cut + 1), folder = cut == 2 ? to.Substring(0, 3) : to.Substring(0, cut);
            string why = MoveRules.NameReason(name);
            if (why != null) throw No(why);
            Move v = new Move();
            bool ready = false;
            try
            {
                v.Name = name;
                v.From = Guard(account, limits.From).Open(path, Native.READ_CONTROL);
                MovePlaces places = HomePlaces.Read(account);
                why = MoveRules.SourceReason(v.From.Path, places);
                if (why != null) throw No(why);
                uint tag;
                uint attributes = Folders.Attributes(v.From.Handle, out tag);
                why = MoveRules.KindReason(attributes, tag);
                if (why != null) throw No(why);
                if (CloudFiles.InSyncRoot(v.From.Handle)) throw No(MoveRules.AboveReason(""));
                // The quarantine will not take the original from there; better to hear it now than after an hour of copying.
                string mark = HomePlaces.MarkAbove(v.From.Path, MoveRules.MarksAbove) ?? HomePlaces.MarkAbove(v.From.Path + "\\", MoveRules.HintMarks);
                if (mark == null && HomePlaces.InBareRepository(v.From.Path)) mark = QuarantineRules.Repository[0];
                if (mark != null) throw No(MoveRules.AboveReason(mark));
                v.Top.Name = v.From.Path.Substring(v.From.Path.LastIndexOf('\\') + 1);
                v.Top.Folder = v.From.Directory;
                v.Top.Attributes = attributes;
                v.Top.Tag = tag;
                why = MoveRules.InsideReason(v.Top.Name) ?? (v.Top.Folder ? null : MoveRules.FileReason(v.Top.Name));
                if (why != null) throw No(why);

                v.Folder = OpenFolder(folder, account, limits.To);
                v.To = v.Folder.Path.TrimEnd('\\') + "\\" + name;
                // Two letters of one disk (`subst`) do not pass the guard; two partitions of one drive are two disks here, as in Explorer.
                if (v.Folder.Volume.Device == v.From.Volume.Device || v.Folder.Serial == SerialOf(v.From.Handle)) throw No("To ten sam dysk. Przeniesienie nie zwolniłoby na nim miejsca.");
                why = MoveRules.TargetReason(v.Folder.Path, places);
                if (why != null) throw No(why);
                uint folderAttributes = Folders.Attributes(v.Folder.Handle, out tag);
                if (ItemFacts.Cloud(folderAttributes, tag) || CloudFiles.InSyncRoot(v.Folder.Handle)) throw No("To miejsce synchronizuje się z chmurą, więc plik zostałby tam wysłany. Wybierz inne miejsce docelowe.");
                if ((folderAttributes & ItemFacts.Encrypted) != 0) throw No("Folder docelowy szyfruje swoje pliki (EFS), więc kopia nie byłaby taka sama. Wybierz inne miejsce docelowe.");
                mark = HomePlaces.MarkAbove(v.To, MoveRules.MarksAbove);
                if (mark != null) throw No(MoveRules.AboveReason(mark) + " Wybierz inne miejsce docelowe.");
                SafeFileHandle there;
                int status = NtFile.Open(v.Folder.Handle, name, Native.FILE_READ_ATTRIBUTES, NtFile.FILE_OPEN, NtFile.FILE_OPEN_REPARSE_POINT | NtFile.FILE_OPEN_FOR_BACKUP_INTENT | NtFile.FILE_OPEN_NO_RECALL, Native.SHARE_ALL, null, out there);
                if (there != null) there.Dispose();
                if (status != NtFile.STATUS_OBJECT_NAME_NOT_FOUND) throw No("W folderze docelowym jest już coś o nazwie „" + name + "”. Program niczego nie nadpisuje.");
                ready = true;
                return v;
            }
            finally { if (!ready) v.Dispose(); }
        }

        static Move Prepare(string moveId, string path, string to, Limits limits)
        {
            string account = Account();
            Move v = Allowed(account, path, to, limits);
            bool ready = false;
            try
            {
                v.Id = moveId;
                v.Journal = OpenJournal(account);
                if (v.Journal == null) throw new Refusal(Codes.Busy, "Inne okno programu właśnie coś przenosi.");
                v.Left = new Leftover();
                v.Left.Move = moveId;
                v.Left.Folder = v.Folder.Path;
                v.Left.Volume = v.Folder.Serial;
                v.Left.From = v.From.Path;
                v.Memory = new DiskMemory();
                v.Mover = new Mover(new DiskSource(v.From), new DiskTarget(v.Folder.Handle, v.Folder.Volume, account), v.Memory, v.Top, v.Left.Name, v.Name);
                v.Mover.Cancelled = delegate { return cancelled; };
                v.Mover.Created = delegate(long reference) { v.Journal.Created(v.Left, reference); };
                v.Mover.Report = Reporter(moveId);
#if RS_TEST
                v.Mover.At = delegate(string point) { if (point == limits.Pause) Wait(moveId, point); };
#endif
                ready = true;
                return v;
            }
            finally { if (!ready) v.Dispose(); }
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
                // Written before the copy exists: a copy nobody knows about would stay forever.
                v.Journal.Begin(v.Left);
                begun = true;
                MoveResult r = v.Mover.Run();
                end.Set("type", "move.done").Set("moveId", v.Id).Set("path", v.From.Path).Set("to", v.To)
                    .Set("record", r.Reference & 0xFFFFFFFFFFFF).Set("seq", (r.Reference >> 48) & 0xFFFF).Set("bytes", r.Bytes).Set("files", r.Files).Set("shared", r.Shared);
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
            string path = "„" + v.Folder.Path.TrimEnd('\\') + "\\" + m.Left + "”.";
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
            Take("left");
            try
            {
                using (MoveJournal journal = OpenJournal(account))
                {
                    if (journal == null) throw new Refusal(Codes.Busy, "Inne okno programu właśnie coś przenosi.");
                    foreach (Leftover l in journal.Left.ToArray())
                    {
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
