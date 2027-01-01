// A shared folder of another computer as one of the two disks behind Mover.cs. Three things are different from DiskTree.cs:
// a question may go unanswered, so each has its time; what the server keeps of a file is known only from trying
// (MoveNetPlace.cs); and rights stay with the server.
//
// What the reading back proves: the data go to the server with a request to put them on its disk (SMB2 FLUSH), and are read
// through a handle opened anew past the memory of this computer (FILE_NO_INTERMEDIATE_BUFFERING), so what is compared has
// come back over the network. From SMB 3.0.2 on that also asks the server to read past its own memory, as Windows does; an
// older server may answer from its memory, and nobody can tell from here.
//
// Tried on a real Windows: after a break in the connection every open file is dead for good (59), also once the server is
// back. While the server is silent nothing can be called off for about a minute, an opening and a new name included; after
// that data end by themselves (59 or 121) and the others wait on until they are called off. So another thread asks, and it
// is left behind when its time is up.
using System;
using System.Collections.Generic;
using System.ComponentModel;
using System.Diagnostics;
using System.Runtime.InteropServices;
using System.Threading;
using Microsoft.Win32.SafeHandles;
using RegulatedSpace.Walk;

namespace RegulatedSpace.Files
{
    /// <summary>
    /// Asks a server. After its first silence nothing more is asked: every open file of that connection is dead anyway, and
    /// each next question would wait as long again.
    /// </summary>
    sealed class MoveAsk : DiskAsk, IDisposable
    {
        const int TickMs = 500, AfterStopMs = 3000, GraceMs = 2000;
        /// <summary>A disk that has to wake up may take long, and one with much to write longer. Quick: while the window waits.</summary>
        public const int Patient = 120000, Flushing = 600000, Quick = 10000;

        /// <summary>Extended attributes in one question.</summary>
        public const int MostExtra = 64 * 1024;

        [DllImport("kernel32.dll", SetLastError = true)]
        static extern bool CancelSynchronousIo(IntPtr thread);
        [DllImport("kernel32.dll", SetLastError = true)]
        static extern IntPtr OpenThread(uint access, bool inherit, uint id);
        [DllImport("kernel32.dll")]
        static extern uint GetCurrentThreadId();

        /// <summary>One call on its way, with the thread that waits for it.</summary>
        sealed class Question
        {
            const uint threadTerminate = 1;
            readonly IntPtr thread = OpenThread(threadTerminate, false, GetCurrentThreadId());
            readonly Stopwatch since = Stopwatch.StartNew();
            readonly int patience;
            bool over;

            public Question(int patience) { this.patience = patience; }

            /// <summary>Called again and again until the call comes back: it may have several steps.</summary>
            public bool CallOff(bool stop)
            {
                lock (since) return !over && since.ElapsedMilliseconds > (stop ? Math.Min(patience, AfterStopMs) : patience) && CancelSynchronousIo(thread);
            }

            public void End()
            {
                lock (since)
                {
                    over = true;
                    if (thread != IntPtr.Zero) Native.CloseHandle(thread);
                }
            }
        }

        readonly Func<bool> stop;
        readonly Stopwatch since = Stopwatch.StartNew();
        /// <summary>For every question together, in milliseconds from the start; 0 = no such end.</summary>
        volatile int all;
        readonly List<Question> asked = new List<Question>();
        readonly Timer timer;
        volatile bool calledOff;
        volatile int dead;
        public volatile int Patience = Quick;

        /// <summary>`cancelled`: the user has called the whole move off, so nobody waits for long any more.</summary>
        public MoveAsk(bool copy, Func<bool> cancelled) : base(copy)
        {
            // Nor for the answers to the other questions, once one of them has been given up.
            stop = delegate { return dead != 0 || cancelled(); };
            timer = new Timer(delegate
            {
                Question[] now;
                lock (asked) now = asked.ToArray();
                foreach (Question q in now) if (q.CallOff(stop())) calledOff = true;
#if RS_TEST
                waits.Tell();
#endif
            }, null, TickMs, TickMs);
        }

        /// <summary>A server may answer each question in time and still take longer for all of them than the window waits.</summary>
        public void Within(int ms) { all = ms; }

        protected override T Call<T>(Func<T> what) { return Call(what, Patience); }

        T Call<T>(Func<T> what, int patience)
        {
            const int timedOut = 1460;
            if (dead != 0) throw Problem(dead);
            if (all != 0)
            {
                patience = (int)Math.Min(patience, all - since.ElapsedMilliseconds);
                if (patience <= 0) throw Problem(timedOut);
            }
            T answer = default(T);
            Exception failed = null;
            Asker by = Free();
            bool came = by.Do(delegate
            {
                Question q = new Question(patience);
#if RS_TEST
                object wait = waits.Begin(what.Method.Name, what.Target, patience);
#endif
                lock (asked) asked.Add(q);
                try { answer = what(); }
                catch (Exception e) { failed = e; }
                finally
                {
                    lock (asked) asked.Remove(q);
                    q.End();
#if RS_TEST
                    waits.End(wait);
#endif
                }
            }, delegate(long waited) { return waited > (stop() ? Math.Min(patience, AfterStopMs) : patience) + GraceMs; }, delegate
            {
                IDisposable late = answer as IDisposable;
                if (late != null) late.Dispose();
            });
            if (!came)
            {
                Abandoned = true;
                dead = timedOut;
                throw Problem(timedOut);
            }
            lock (free) free.Push(by);
            if (failed != null) System.Runtime.ExceptionServices.ExceptionDispatchInfo.Capture(failed).Throw();
            return answer;
        }

        /// <summary>A call was left to itself: it may still use the memory it was given.</summary>
        public volatile bool Abandoned;

        readonly Stack<Asker> free = new Stack<Asker>();

        Asker Free()
        {
            lock (free) if (free.Count > 0) return free.Pop();
            return new Asker();
        }

        /// <summary>
        /// A thread that asks for another one. Some calls to a silent server cannot be called off, an opening among them; then
        /// the user gets the answer and this thread waits on alone, for as long as Windows keeps it.
        /// </summary>
        sealed class Asker
        {
            readonly object gate = new object();
            Action job, late;
            bool started, over;

            /// <summary>False = `enough` had enough of waiting. `after` is then done here, once the call has come back.</summary>
            public bool Do(Action what, Func<long, bool> enough, Action after)
            {
                Stopwatch since = Stopwatch.StartNew();
                lock (gate)
                {
                    job = what;
                    if (!started)
                    {
                        started = true;
                        Thread t = new Thread(Work);
                        t.IsBackground = true;
                        t.Start();
                    }
                    else Monitor.PulseAll(gate);
                    while (job != null)
                    {
                        // It may have come back between the end of the wait and the moment the gate was free again.
                        if (Monitor.Wait(gate, TickMs) || job == null || !enough(since.ElapsedMilliseconds)) continue;
                        late = after;
                        over = true;
                        return false;
                    }
                }
                return true;
            }

            public void End()
            {
                lock (gate)
                {
                    over = true;
                    Monitor.PulseAll(gate);
                }
            }

            void Work()
            {
                CloudFiles.Expose();
                for (; ; )
                {
                    Action now;
                    lock (gate)
                    {
                        while (job == null && !over) Monitor.Wait(gate);
                        if (job == null) return;
                        now = job;
                    }
                    now();
                    lock (gate)
                    {
                        job = null;
                        Monitor.PulseAll(gate);
                        if (late == null) continue;
                    }
                    late();
                    return;
                }
            }
        }

        // ------------------------------------------------------------ closing

        /// <summary>
        /// Nothing can call off a closing that waits for a silent server, so whoever waits for it waits only as long as for any
        /// other question. Once the server is known to be silent nobody waits at all, and one thread closes what is left.
        /// </summary>
        public override void Close(SafeFileHandle h)
        {
            if (h.IsClosed) return;
            if (dead == 0)
            {
                const int timedOut = 1460;
                int patience = Patience;
                Asker by = Free();
#if RS_TEST
                object wait = waits.Begin("zamykanie", h, patience);
#endif
                bool came = by.Do(h.Dispose, delegate(long waited) { return waited > (stop() ? Math.Min(patience, AfterStopMs) : patience); }, delegate { });
#if RS_TEST
                waits.End(wait);
#endif
                if (came) lock (free) free.Push(by);
                else dead = timedOut;
                return;
            }
            lock (closings)
            {
                closings.Enqueue(h);
                if (closings.Count == 1 && !closing)
                {
                    closing = true;
                    Thread t = new Thread(CloseAll);
                    t.IsBackground = true;
                    t.Start();
                }
                else Monitor.Pulse(closings);
            }
        }

        readonly Queue<SafeFileHandle> closings = new Queue<SafeFileHandle>();
        bool closing, over;

        void CloseAll()
        {
            for (; ; )
            {
                SafeFileHandle one;
                lock (closings)
                {
                    while (closings.Count == 0 && !over) Monitor.Wait(closings);
                    if (closings.Count == 0)
                    {
                        closing = false;
                        return;
                    }
                    one = closings.Dequeue();
                }
#if RS_TEST
                object wait = waits.Begin("zamykanie obok", one, 0);
#endif
                one.Dispose();
#if RS_TEST
                waits.End(wait);
#endif
            }
        }

#if RS_TEST
        readonly NetWaits waits = new NetWaits();
#endif

        /// <summary>For a call after which the server has much to do.</summary>
        public void Slowly(Action what)
        {
            try
            {
                Call(delegate
                {
                    what();
                    return 0;
                }, Flushing);
            }
            catch (Win32Exception e) { throw Failed(e.NativeErrorCode); }
        }

        /// <summary>For the one question that still matters after a silence, on a new connection.</summary>
        public void Again()
        {
            dead = 0;
            calledOff = false;
            Patience = Quick;
        }

        public override DiskProblem Failed(int error)
        {
            const int endOfFile = 38, aborted = 995, timedOut = 1460;
            // What reads past the end of a file has seen to it already; here it is a file the server has closed by itself.
            if (error == endOfFile) error = DiskProblem.NetNameDeleted;
            if (error == aborted && calledOff) error = timedOut;
            DiskProblem p = Problem(error);
            if (p.Lost) dead = error;
            return p;
        }

        public override void KeepAccessed(SafeFileHandle h)
        {
            try { Do(delegate { FileApi.SetBasic(h, 0, -1, 0, 0); }); }
            catch (DiskProblem p) { if (p.Lost) throw; }
        }

        /// <summary>The server does not know such a question.</summary>
        public static bool Unknown(int error) { return error == 1 || error == 50 || error == 87 || error == 120 || error == 124; }

        public void Dispose()
        {
            timer.Dispose();
            lock (free) while (free.Count > 0) free.Pop().End();
            lock (closings)
            {
                over = true;
                Monitor.PulseAll(closings);
            }
        }
    }

    class NetItem : DiskItem
    {
        public readonly NetEnd End;
        protected readonly MoveAsk ask;

        public NetItem(SafeFileHandle handle, NetEnd end, bool dated, uint main) : base(handle, end.Ask, dated, end.Cluster, null, main)
        {
            End = end;
            ask = end.Ask;
        }

        /// <summary>How long its extended attributes are, when Facts have said it; −1 = not yet.</summary>
        int extra = -1;

        public override ItemFacts Facts() { return ask.Ask(delegate { return FileApi.Facts(Handle, End.Journal, out extra); }); }

        /// <summary>After List: what the folder says of the place it lies in, and all that its list said, until somebody has looked at it.</summary>
        public FolderPlace Place;
        public List<FolderEntry> Entries;

        public override List<Listed> List()
        {
            Entries = ask.Ask(delegate { return FileApi.Entries(Handle, false, out Place); });
            return Entries.ConvertAll<Listed>(delegate(FolderEntry e)
            {
                Listed l = new Listed();
                l.Name = e.Name;
                l.Attributes = e.Attributes;
                l.Folder = (e.Attributes & Native.ATTR_DIRECTORY) != 0;
                if ((e.Attributes & Native.ATTR_REPARSE) != 0) l.Tag = e.ReparseTag;
                // All ones: the number did not fit.
                if (e.FileId != ulong.MaxValue) l.Reference = (long)e.FileId;
                return l;
            });
        }

        /// <summary>Servers do not tell; what lies in the folder shows it, and Mover looks at that.</summary>
        public override bool LetterCase() { return false; }

        /// <summary>The accounts in the rights of a server are its own; here they would be numbers nobody knows.</summary>
        public override byte[] Rights() { return null; }

        public override byte[] Extra()
        {
            return ask.Ask(delegate { return (extra >= 0 ? extra : FileApi.ExtraBytes(Handle)) == 0 ? null : FileApi.Extra(Handle, MoveAsk.MostExtra); });
        }

        public override List<DataFacts> Data()
        {
            return ask.Ask(delegate
            {
                uint tag;
                uint attributes = FileApi.Attributes(Handle, out tag);
                bool folder = (attributes & Native.ATTR_DIRECTORY) != 0;
                List<DataFacts> all;
                try { all = FileApi.Streams(Handle, cluster, true); }
                catch (Win32Exception e)
                {
                    // A disk that has streams must say which; one that has none does not know the question.
                    if (!MoveAsk.Unknown(e.NativeErrorCode) || End.HasStreams) throw;
                    all = new List<DataFacts>();
                    if (!folder) all.Add(FileApi.MainData(Handle));
                }
                // „No streams” is also what a file says that the server has closed.
                if (!folder && !all.Exists(delegate(DataFacts d) { return d.Name.Length == 0; })) throw new Win32Exception(DiskProblem.NetNameDeleted);
                // Of a file with one stream its own attributes tell; a server does not say there what the others are like.
                if (all.Count > 1 || (attributes & (ItemFacts.Sparse | ItemFacts.Compressed)) != 0) foreach (DataFacts d in all) Kind(d);
                return all;
            });
        }

        protected override IMoveData DataOf(SafeFileHandle h, bool own, bool direct) { return new NetData(h, ask, null, own); }

        protected override bool Direct(bool large) { return false; }
    }

    /// <summary>A copy on a server.</summary>
    sealed class NetCopy : NetItem
    {
        readonly MoveLimits limits;
        /// <summary>Told the date of creation the server gives it from now on.</summary>
        readonly Action<long> born;

        public NetCopy(SafeFileHandle handle, NetEnd end, MoveLimits limits, Action<long> born, uint main) : base(handle, end, false, main)
        {
            this.limits = limits;
            this.born = born;
        }

        public override ItemFacts Facts() { return ask.Ask(delegate { return FileApi.Facts(Handle, false); }); }

        public override byte[] Extra() { return limits.Extra ? base.Extra() : null; }

        protected override IMoveData DataOf(SafeFileHandle h, bool own, bool direct) { return new NetData(h, ask, limits, own); }

        public override void Finish(ItemFacts like)
        {
            ask.Do(delegate
            {
                uint attributes = like.Attributes & Settable & (like.Folder ? limits.OfFolders : limits.Attributes);
                FileApi.SetBasic(Handle, like.Created, like.Accessed, like.Written, attributes != 0 ? attributes : Normal);
                born(FileApi.Facts(Handle, false).Created);
            });
        }
    }

    /// <summary>The data of a file on a server; `limits` only of a copy.</summary>
    sealed class NetData : DiskData
    {
        readonly MoveAsk ask;
        readonly MoveLimits limits;

        public NetData(SafeFileHandle h, MoveAsk ask, MoveLimits limits, bool own) : base(h, ask, own, false)
        {
            this.ask = ask;
            this.limits = limits;
        }

        public override List<Span> Parts()
        {
            return ask.Ask(delegate
            {
                try { return FileApi.Parts(h); }
                catch (Win32Exception e)
                {
                    if (!MoveAsk.Unknown(e.NativeErrorCode)) throw;
                    // It has holes and does not say where: then all of it is read.
                    List<Span> all = new List<Span>();
                    all.Add(new Span(0, FileApi.MainData(h).Size));
                    return all;
                }
            });
        }

        public override int Read(long at, Block into, int count)
        {
            return ask.Ask(delegate
            {
                int got = FileApi.Read(h, at, into, count);
                // The end of the file, or a file the server has closed: only the first one still answers.
                if (got < count) FileApi.MainData(h);
                return got;
            });
        }

        public override void Shape(DataFacts like)
        {
            ask.Slowly(delegate
            {
                if (like.Sparse && limits.Sparse) FileApi.SetSparse(h);
                FileApi.SetEnd(h, like.Size);
            });
        }

        /// <summary>What still waits in the memory of this computer goes now: a full disk has to be told while it matters.</summary>
        public override void End(long size) { ask.Slowly(delegate { FileApi.Flush(h); }); }
    }

    sealed class NetSource : DiskSource
    {
        readonly NetEnd end;

        public NetSource(NetEnd end) : base(end.Ask, end.Handle, end.Cluster, end.OpenRoot, end.Place.Rest) { this.end = end; }

        public override bool Sure { get { return false; } }

        public override string Doubt(IMoveItem item) { return end.Doubt(item == null ? end.Handle : ((DiskItem)item).Handle); }

        public override string Link(IMoveItem folder, IMoveItem item, string below)
        {
            // What it has learned of the server with one folder it knows for the next one.
            lock (links) return LinkIn(folder, item, below);
        }

        readonly object links = new object();

        string LinkIn(IMoveItem folder, IMoveItem item, string below)
        {
            NetItem i = (NetItem)item;
            List<FolderEntry> list = i.Entries;
            i.Entries = null;
            return end.Links.Find(end.Place.Path + below, folder == null ? end.Above : ((NetItem)folder).Place, folder == null && end.InRoot, i.Place, list);
        }

        /// <summary>Only Windows on the server knows who has it open.</summary>
        protected override string UsedBy(SafeFileHandle root, string text, uint options) { return ""; }

        protected override DiskItem Item(SafeFileHandle h, bool dated, uint main) { return new NetItem(h, end, dated, main); }

        /// <summary>Not its rights, which mean nothing here.</summary>
        protected override uint Reading { get { return Native.FILE_READ_DATA | FileApi.FILE_READ_EA | Native.FILE_READ_ATTRIBUTES; } }
    }

    sealed class NetTarget : IMoveTarget
    {
        const uint Options = NtFile.FILE_OPEN_REPARSE_POINT | NtFile.FILE_OPEN_FOR_BACKUP_INTENT | NtFile.FILE_OPEN_NO_RECALL;

        readonly NetEnd end;
        readonly MoveAsk ask;
        readonly NetTry tried;
        readonly MoveLimits limits;
        /// <summary>
        /// The dates of creation each thing made here has had, by the number the mover knows it by. A number a server gives may
        /// be used again for another file at once, and some give none: then the mover gets one from here.
        /// </summary>
        readonly Dictionary<long, List<long>> made = new Dictionary<long, List<long>>();
        long own, top;

        public NetTarget(NetEnd end, NetTry tried)
        {
            this.end = end;
            this.tried = tried;
            ask = end.Ask;
            limits = tried.Limits;
        }

        public MoveLimits Limits { get { return limits; } }
        public int ClusterBytes { get { return end.Cluster; } }
        /// <summary>What Windows keeps compressed goes there whole: servers that compress do it by themselves.</summary>
        public bool CanCompress { get { return false; } }
        public string Disk { get { return end.Disk; } }
        public bool SystemDisk { get { return end.Windows; } }
        /// <summary>One at a time: what is tried has one name there.</summary>
        public string Reason(string name, ItemFacts facts) { lock (tried) return tried.Reason(name, facts); }
        public bool Holds(long size) { lock (tried) return tried.Holds(size); }
        public string Doubt(IMoveItem item) { return end.Doubt(item == null ? end.Handle : ((DiskItem)item).Handle); }

        /// <summary>A server that does not say has room as far as anybody knows: move.check has told it.</summary>
        public long Free()
        {
            long free = 0;
            int cluster;
            return ask.Ask(delegate { return FileApi.Space(end.Handle, out free, out cluster); }) ? free : long.MaxValue;
        }

        SafeFileHandle Of(IMoveItem folder) { return folder == null ? end.Handle : ((DiskItem)folder).Handle; }

        DiskItem Item(SafeFileHandle h, long number, uint main) { return new NetCopy(h, end, limits, delegate(long created) { lock (made) if (!made[number].Contains(created)) made[number].Add(created); }, main); }

        public IMoveItem Open(IMoveItem folder, Listed name, Use use, long reference)
        {
            SafeFileHandle h = null;
            uint access = Native.FILE_READ_DATA | Native.FILE_READ_ATTRIBUTES | Native.FILE_WRITE_ATTRIBUTES | (use == Use.Remove ? Native.DELETE : limits.Extra ? FileApi.FILE_READ_EA : 0);
            uint main = use == Use.Copy && !name.Folder ? Native.FILE_READ_DATA : 0, options = Options | (main != 0 ? FileApi.FILE_NO_INTERMEDIATE_BUFFERING : 0);
            int status = ask.Open(out h, delegate(out SafeFileHandle o) { return NtFile.Open(Of(folder), name.Name, access, NtFile.FILE_OPEN, options, Native.SHARE_ALL, null, out o); }, NtFile.STATUS_SHARING_VIOLATION);
            if (status < 0) throw ask.Refused(status);
            bool same = false;
            try
            {
                same = Same(h, reference);
                if (!same) throw ask.Problem(DiskProblem.FileNotFound);
                return Item(h, reference, main);
            }
            finally { if (!same) ask.Close(h); }
        }

        bool Same(SafeFileHandle h, long number)
        {
            ItemFacts f = ask.Ask(delegate { return FileApi.Facts(h, false); });
            List<long> dates;
            lock (made) return made.TryGetValue(number, out dates) && (!tried.Numbers || f.Reference == number) && (limits.Created == MoveLimits.Own || dates.Contains(f.Created));
        }

        public IMoveItem Create(IMoveItem folder, string name, bool isFolder, byte[] rights, out long reference)
        {
            reference = 0;
            SafeFileHandle h = null;
            uint access = Native.FILE_READ_DATA | Native.FILE_WRITE_DATA | FileApi.FILE_APPEND_DATA | Native.FILE_READ_ATTRIBUTES | Native.FILE_WRITE_ATTRIBUTES | Native.DELETE | (limits.Extra ? FileApi.FILE_READ_EA | FileApi.FILE_WRITE_EA : 0);
            int status = ask.Open(out h, delegate(out SafeFileHandle o) { return NtFile.Open(Of(folder), name, access, NtFile.FILE_CREATE, isFolder ? NtFile.FILE_DIRECTORY_FILE : NtFile.FILE_NON_DIRECTORY_FILE | FileApi.FILE_SEQUENTIAL_ONLY, Native.SHARE_ALL, null, out o); });
            if (status < 0) throw ask.Refused(status);
            bool ready = false;
            try
            {
                ItemFacts f = ask.Ask(delegate { return FileApi.Facts(h, false); });
                lock (made)
                {
                    reference = tried.Numbers ? f.Reference : ++own;
                    made[reference] = new List<long>();
                    made[reference].Add(f.Created);
                }
                if (folder == null) top = reference;
                ready = true;
                return Item(h, reference, isFolder ? 0 : Native.FILE_WRITE_DATA);
            }
            finally
            {
                if (!ready)
                {
                    // Nobody else knows of it yet. A server that has gone keeps it, and the journal of moves its name.
                    try { ask.Open(delegate { return NtFile.Delete(h); }); }
                    catch (DiskProblem) { }
                    ask.Close(h);
                }
            }
        }

        public void Link(IMoveItem file, IMoveItem folder, string name) { ask.Do(delegate { FileApi.Link(((DiskItem)file).Handle, Of(folder), name); }); }

        public void Rename(IMoveItem item, string name)
        {
            int status = ask.Open(delegate { return NtFile.Rename(((DiskItem)item).Handle, name); });
            if (status < 0) throw ask.Refused(status);
        }

        public string Which(string before, string after)
        {
            // A connection that broke comes back with the next question; a server that is silent is not waited for.
            const int times = 3, pause = 1000;
            // A new name that was left on its way may still come: until it is there, nobody can tell.
            string[] names = ask.Abandoned ? new[] { after } : new[] { after, before };
            for (int i = 0; i < times; i++)
            {
                if (i > 0) Thread.Sleep(pause);
                ask.Again();
                try
                {
                    SafeFileHandle root = ask.Ask<SafeFileHandle>(end.OpenRoot);
                    try
                    {
                        foreach (string name in names)
                        {
                            SafeFileHandle h = null;
                            string path = end.Place.Rest.Length == 0 ? name : end.Place.Rest + "\\" + name;
                            int status = ask.Open(out h, delegate(out SafeFileHandle o) { return NtFile.Open(root, path, Native.FILE_READ_ATTRIBUTES, NtFile.FILE_OPEN, Options, Native.SHARE_ALL, null, out o); });
                            if (status == NtFile.STATUS_OBJECT_NAME_NOT_FOUND) continue;
                            if (status < 0) throw ask.Refused(status);
                            try { if (Same(h, top)) return name; }
                            finally { ask.Close(h); }
                        }
                    }
                    finally { ask.Close(root); }
                }
                catch (DiskProblem) { }
            }
            return null;
        }

        public void Flush(IMoveItem item)
        {
            // A folder cannot be put on the disk this way over a network; every file in it has been already.
            try { ask.Slowly(delegate { FileApi.Flush(((DiskItem)item).Handle); }); }
            catch (DiskProblem p) { if (p.Lost || p.Full) throw; }
        }

        /// <summary>The older way of removing, the only one that goes over a network: the name goes when the file is closed.</summary>
        public void Remove(IMoveItem item)
        {
            SafeFileHandle h = ((DiskItem)item).Handle;
            uint tag;
            // Such a server refuses to remove a read-only file.
            ask.Do(delegate { if ((FileApi.Attributes(h, out tag) & ItemFacts.ReadOnly) != 0) FileApi.SetBasic(h, 0, 0, 0, ItemFacts.Archive); });
            // What was in the folder goes a moment later when something on the server still reads it.
            int status = ask.Open(delegate { return NtFile.Delete(h); }, NtFile.STATUS_DIRECTORY_NOT_EMPTY);
            if (status < 0) throw ask.Refused(status);
        }
    }
}
