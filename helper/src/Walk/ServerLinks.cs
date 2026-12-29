// Links a server follows by itself (Samba does): the folder they lead to is listed like any other, with no mark of a link.
// Entered, it would be counted twice, and removing „what is in it” would remove the files of another place. What tells it is
// the number of the folder it lies in (FolderPlace). Some servers make these numbers up, so a number that does not agree
// means a link only where the same server is seen to tell the truth. No call of Windows: tests/ntfs/walk.test.ts.
using System;
using System.Collections.Generic;

namespace RegulatedSpace.Walk
{
    public static class ServerLinks
    {
        /// <summary>So many folders are asked before nobody knows.</summary>
        const int Few = 4, Many = 24;

        /// <summary>One that the server itself does not call a link. A marked one is told by its tag, and one of DFS leads to another server openly.</summary>
        public static bool Plain(FolderEntry e) { return (e.Attributes & 0x410) == 0x10; }

        /// <summary>
        /// Whether what lies in this folder says that it lies there: true = yes, so the server's numbers are to be trusted here;
        /// false = it says something else, so they are made up; null = there is nobody to ask. `path` ends with a backslash.
        /// </summary>
        public static bool? Honest(IFolderReader reader, string path, List<FolderEntry> list, FolderPlace place)
        {
            bool? said = null;
            int asked = 0;
            foreach (FolderEntry e in list)
            {
                if (!Plain(e)) continue;
                if (asked++ == Few) break;
                FolderPlace below;
                try { below = reader.Read(path + e.Name + "\\", new List<FolderEntry>()); }
                catch (FolderException) { continue; }
                bool? inside = below.In(place);
                if (inside == true) return true;
                if (inside == false) said = false;
            }
            return said;
        }

        /// <summary>
        /// Whether a folder is a link the server follows. `path` ends with a backslash, `list` and `place` are what it says itself,
        /// `from` is the folder it was found in, and `trusted` tells of the whole disk where the folder has nobody to ask.
        /// </summary>
        public static bool Leads(IFolderReader reader, FolderEntry e, string path, List<FolderEntry> list, FolderPlace place, FolderPlace from, Func<bool> trusted)
        {
            return Plain(e) && place.In(from) == false && (Honest(reader, path, list, place) ?? trusted());
        }

        /// <summary>
        /// The same for a whole disk: somewhere below its root a folder says that it lies in the one it was found in. The root
        /// itself proves nothing, because a server may say „in the root” of every folder.
        /// </summary>
        public static bool Trusted(IFolderReader reader, string root)
        {
            List<FolderEntry> list = new List<FolderEntry>();
            reader.Read(root, list);
            int asked = 0;
            foreach (FolderEntry e in list)
            {
                if (!Plain(e)) continue;
                if (asked++ == Many) break;
                string path = root + e.Name + "\\";
                List<FolderEntry> below = new List<FolderEntry>();
                FolderPlace place;
                try { place = reader.Read(path, below); }
                catch (FolderException) { continue; }
                if (Honest(reader, path, below, place) == true) return true;
            }
            return false;
        }

        /// <summary>
        /// The places in a list of folders that are there under another name too: a folder has one number and one place, so all but
        /// one of these names are links. Which of them is the folder itself nobody says; the first by its letters is taken for it.
        /// </summary>
        public static HashSet<int> Twice(IList<FolderEntry> list)
        {
            HashSet<int> links = new HashSet<int>();
            Dictionary<ulong, int> first = new Dictionary<ulong, int>();
            for (int i = 0; i < list.Count; i++)
            {
                FolderEntry e = list[i];
                int other;
                if (!Plain(e) || e.FileId == 0 || e.FileId == ulong.MaxValue) continue;
                if (!first.TryGetValue(e.FileId, out other)) { first[e.FileId] = i; continue; }
                FolderEntry o = list[other];
                // Numbers made up by a server may repeat, and then the dates differ.
                if (e.FileIdHigh != o.FileIdHigh || e.Created != o.Created || e.Modified != o.Modified) continue;
                bool before = string.CompareOrdinal(e.Name, o.Name) < 0;
                links.Add(before ? other : i);
                if (before) first[e.FileId] = i;
            }
            return links;
        }
    }
}
