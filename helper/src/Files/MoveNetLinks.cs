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

        /// <summary>null = nobody can tell: no numbers, or one of the two folders is not to be asked again just now.</summary>
        bool? Inside(string path, FolderPlace above, FolderPlace own)
        {
            try { return ServerLinks.Inside(reader, path + "\\", own, above); }
            catch (FolderException) { return null; }
        }

        /// <summary>
        /// This folder is such a link. `above` = the folder it was found in; `inRoot`: that one is the root of the disk, which
        /// proves nothing (ServerLinks.Trusted).
        /// </summary>
        public bool Leads(string path, FolderPlace above, bool inRoot, FolderPlace own, List<FolderEntry> list)
        {
            bool? inside = Inside(path, above, own);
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

        /// <summary>Of a folder that is not known to be such a link: nobody can tell whether it is one, or whether folders in it are.</summary>
        public bool Unsure(string path, FolderPlace above, FolderPlace own, List<FolderEntry> list)
        {
            if (list.Count == 0) return false;
            if (Inside(path, above, own) != true) return true;
            return list.Exists(ServerLinks.Plain) && ServerLinks.Honest(reader, path + "\\", list, own) != true && !Trusted();
        }
    }
}
