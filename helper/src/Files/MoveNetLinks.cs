// Links a server follows by itself (Samba does), seen from a move: what is behind one is not a part of the thing, and it would
// be copied as if it were. Walk/ServerLinks.cs tells them, the same way as for the scan and the quarantine of network disks.
// A server whose numbers cannot be trusted may have them unseen; then the window is told, and Mover sees that nobody goes
// round for ever. No call of Windows here.
using System.Collections.Generic;
using RegulatedSpace.Walk;

namespace RegulatedSpace.Files
{
    public sealed class MoveLinks
    {
        readonly IFolderReader reader;
        readonly string root;
        /// <summary>A folder of this server has said that it lies where it was found; null = nobody has asked yet.</summary>
        bool? trusted;

        /// <summary>`root` ends with a backslash.</summary>
        public MoveLinks(IFolderReader reader, string root)
        {
            this.reader = reader;
            this.root = root;
        }

        bool Trusted()
        {
            if (trusted == null)
                try { trusted = ServerLinks.Trusted(reader, root); }
                // A root this account may not list.
                catch (FolderException) { trusted = false; }
            return trusted.Value;
        }

        /// <summary>
        /// This folder is such a link. `above` = the folder it was found in; `inRoot`: that one is the root of the disk, which
        /// proves nothing (ServerLinks.Trusted).
        /// </summary>
        public bool Leads(string path, FolderPlace above, bool inRoot, FolderPlace own, List<FolderEntry> list)
        {
            bool? inside = own.In(above);
            if (inside == true && !inRoot) trusted = true;
            return inside == false && (ServerLinks.Honest(reader, path + "\\", list, own) ?? Trusted());
        }

        /// <summary>Where in this folder such a link is: "" = the folder itself, „\name” = one in it; null = none is seen.</summary>
        public string Find(string path, FolderPlace above, bool inRoot, FolderPlace own, List<FolderEntry> list)
        {
            if (Leads(path, above, inRoot, own, list)) return "";
            foreach (int i in ServerLinks.Twice(list)) return "\\" + list[i].Name;
            return null;
        }

        /// <summary>There are folders in it, and nobody can tell whether some of them are such links.</summary>
        public bool Unsure(string path, FolderPlace own, List<FolderEntry> list)
        {
            return list.Exists(ServerLinks.Plain) && ServerLinks.Honest(reader, path + "\\", list, own) != true && !Trusted();
        }
    }
}
