// The processes an uninstaller has opened (Uninstaller.cs), told apart from those that got one of their numbers afterwards.
using System;
using System.Collections.Generic;

namespace RegulatedSpace
{
    public sealed class ProcessTree
    {
        sealed class Node
        {
            /// <summary>Together with the number the name of one process; `Unseen` = it had ended before anybody looked.</summary>
            public long Created;
            /// <summary>Surely somebody else's program.</summary>
            public bool Foreign;
        }

        const long Unseen = -1;
        readonly Dictionary<long, Node> nodes = new Dictionary<long, Node>();
        readonly long started;
        readonly Func<long, bool> foreign;
        readonly Func<ProcessState, bool> ours;
        readonly long first;
        /// <summary>What ran at the last look.</summary>
        Dictionary<long, ProcessState> last;
        bool looked;

        /// <summary>
        /// `first`: the process that was opened. `started`: none of the tree is older. `before`: what ran just before it was opened.
        /// `foreign`: asked once about each other process. `ours`: asked once about one that nobody saw being opened.
        /// </summary>
        public ProcessTree(long first, bool firstForeign, long started, Dictionary<long, ProcessState> before, Func<long, bool> foreign, Func<ProcessState, bool> ours)
        {
            this.first = first;
            this.started = started;
            this.foreign = foreign;
            this.ours = ours;
            last = before;
            nodes[first] = new Node { Created = Unseen, Foreign = firstForeign };
        }

        /// <summary>Takes in what has been opened since the last look.</summary>
        public void Look(Dictionary<long, ProcessState> all)
        {
            ProcessState s;
            if (!looked && all.TryGetValue(first, out s) && s.Created >= started) nodes[first].Created = s.Created;
            // When all had ended by the last look, nothing was left to open another one.
            bool open = !looked || Alive(last, false);
            looked = true;
            Children(all);
            if (open && Orphans(all)) Children(all);
            last = all;
        }

        void Children(Dictionary<long, ProcessState> all)
        {
            for (bool more = true; more;)
            {
                more = false;
                foreach (ProcessState p in all.Values)
                {
                    Node parent;
                    if (p.Created < started || Has(p) || Seen(p) || !nodes.TryGetValue(p.Parent, out parent)) continue;
                    // The number of its parent belongs to another process by now, and that one is old enough to have opened it.
                    ProcessState now;
                    if (all.TryGetValue(p.Parent, out now) && now.Created != parent.Created && now.Created <= p.Created) continue;
                    nodes[p.Pid] = new Node { Created = p.Created, Foreign = parent.Foreign || foreign(p.Pid) };
                    more = true;
                }
            }
        }

        /// <summary>
        /// A process that came and went between two looks leaves one whose parent nobody knows: the uninstaller of Firefox lives 160 ms
        /// between its first process and its copy in the temporary folder. A parent that was seen is somebody else's, or it would be in the tree.
        /// </summary>
        bool Orphans(Dictionary<long, ProcessState> all)
        {
            bool any = false;
            foreach (ProcessState p in all.Values)
            {
                if (p.Created < started || Has(p) || Seen(p)) continue;
                if (Opened(p, all) || Opened(p, last) || !ours(p)) continue;
                nodes[p.Pid] = new Node { Created = p.Created };
                any = true;
            }
            return any;
        }

        /// <summary>It was there at the last look and was not taken in: the one that opened it was known then, or may have ended since.</summary>
        bool Seen(ProcessState p)
        {
            ProcessState then;
            return last.TryGetValue(p.Pid, out then) && then.Created == p.Created;
        }

        static bool Opened(ProcessState p, Dictionary<long, ProcessState> there)
        {
            ProcessState parent;
            return there.TryGetValue(p.Parent, out parent) && parent.Created <= p.Created;
        }

        bool Has(ProcessState p)
        {
            Node own;
            return nodes.TryGetValue(p.Pid, out own) && own.Created == p.Created;
        }

        /// <summary>Whether any of them still works; `ownOnly`: those of somebody else are waited for no longer.</summary>
        public bool Alive(Dictionary<long, ProcessState> all, bool ownOnly)
        {
            foreach (KeyValuePair<long, Node> n in nodes)
            {
                ProcessState s;
                if (all.TryGetValue(n.Key, out s) && s.Created == n.Value.Created && !(ownOnly && n.Value.Foreign)) return true;
            }
            return false;
        }

        /// <summary>
        /// Whether a command line names this folder or something in it. A copy in the temporary folder is told by it where it came from
        /// (`_?=C:\X`, `/SECONDPHASE="C:\X\unins000.exe"`). `C:\X 2` and `C:\X2` are other folders.
        /// </summary>
        public static bool Names(string command, string folder)
        {
            for (int at = command.IndexOf(folder, StringComparison.OrdinalIgnoreCase); at >= 0; at = command.IndexOf(folder, at + 1, StringComparison.OrdinalIgnoreCase))
            {
                int end = at + folder.Length;
                if (end == command.Length || command[end] == '\\' || command[end] == '"') return true;
            }
            return false;
        }
    }
}
