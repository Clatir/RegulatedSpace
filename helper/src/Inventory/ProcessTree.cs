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
        readonly long first;
        bool looked;

        /// <summary>`first`: the process that was opened. `started`: none of the tree is older. `foreign`: asked once about each other process.</summary>
        public ProcessTree(long first, bool firstForeign, long started, Func<long, bool> foreign)
        {
            this.first = first;
            this.started = started;
            this.foreign = foreign;
            nodes[first] = new Node { Created = Unseen, Foreign = firstForeign };
        }

        /// <summary>Takes in what has been opened since the last look.</summary>
        public void Look(Dictionary<long, ProcessState> all)
        {
            ProcessState s;
            if (!looked && all.TryGetValue(first, out s) && s.Created >= started) nodes[first].Created = s.Created;
            looked = true;
            for (bool more = true; more;)
            {
                more = false;
                foreach (ProcessState p in all.Values)
                {
                    Node own, parent;
                    if (p.Created < started || (nodes.TryGetValue(p.Pid, out own) && own.Created == p.Created) || !nodes.TryGetValue(p.Parent, out parent)) continue;
                    // The number of its parent belongs to another process by now, and that one is old enough to have opened it.
                    ProcessState now;
                    if (all.TryGetValue(p.Parent, out now) && now.Created != parent.Created && now.Created <= p.Created) continue;
                    nodes[p.Pid] = new Node { Created = p.Created, Foreign = parent.Foreign || foreign(p.Pid) };
                    more = true;
                }
            }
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
    }
}
