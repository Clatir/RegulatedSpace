// cloud.free: „only in the cloud” for files a cloud keeps in step (docs/kontrakty.md 9). This program only asks: whether and
// when the space comes back is up to the program of the cloud, and Windows gives the content back when somebody opens the
// file. Nothing here reads the content, so nothing is downloaded.
//
// learn.microsoft.com/windows/win32/api/cfapi: nf-cfapi-cfsetpinstate (any program may call it, not only that of the cloud),
// ne-cfapi-cf_pin_state (UNPINNED: the cloud is told to free the space, in its own time), ne-cfapi-cf_placeholder_state.
using System;
using System.Collections.Generic;
using System.ComponentModel;
using System.Runtime.InteropServices;
using Microsoft.Win32.SafeHandles;

namespace RegulatedSpace.Files
{
    public static class CloudFiles
    {
        const uint PLACEHOLDER = 1, IN_SYNC = 8, PARTIAL = 0x10, INVALID = 0xFFFFFFFF;
        const int CF_PIN_STATE_UNPINNED = 2;

        [DllImport("cldapi.dll")]
        static extern int CfSetPinState(SafeFileHandle file, int state, int flags, IntPtr overlapped);
        [DllImport("cldapi.dll")]
        static extern uint CfGetPlaceholderStateFromAttributeTag(uint attributes, uint tag);
        [DllImport("cldapi.dll")]
        static extern int CfGetSyncRootInfoByHandle(SafeFileHandle file, int infoClass, byte[] info, int size, out int returned);
        [DllImport("ntdll.dll")]
        static extern sbyte RtlSetThreadPlaceholderCompatibilityMode(sbyte mode);

        /// <summary>
        /// Windows shows programs outside of its own folder a cloud file as an ordinary one. This thread sees what it is; to be
        /// called first in every thread that looks.
        /// </summary>
        public static void Expose()
        {
            const sbyte exposePlaceholders = 2;
            RtlSetThreadPlaceholderCompatibilityMode(exposePlaceholders);
        }

        /// <summary>The file or folder lies in a folder that some cloud told Windows about.</summary>
        public static bool InSyncRoot(SafeFileHandle h)
        {
            byte[] info = new byte[8];
            int got;
            return CfGetSyncRootInfoByHandle(h, 0, info, info.Length, out got) >= 0;
        }

        sealed class Count
        {
            public long Freed, Skipped, Already, Bytes;
            /// <summary>Files and folders that were to be kept on this device always, and are not any more.</summary>
            public long Unpinned;
            /// <summary>Something of a cloud was there.</summary>
            public bool Any;
            readonly Dictionary<string, long> reasons = new Dictionary<string, long>();
            readonly Dictionary<string, string> examples = new Dictionary<string, string>();

            public void Skip(string why, string path)
            {
                Skipped++;
                long n;
                if (!reasons.TryGetValue(why, out n)) examples[why] = path;
                reasons[why] = n + 1;
            }

            public void Fill(JObj r)
            {
                List<object> list = new List<object>();
                foreach (KeyValuePair<string, long> w in reasons) list.Add(new JObj().Set("reason", w.Key).Set("count", w.Value).Set("example", examples[w.Key]));
                r.Set("freed", Freed).Set("skipped", Skipped).Set("already", Already).Set("unpinned", Unpinned).Set("bytes", Bytes).Set("reasons", list);
            }
        }

        public static void Free(JObj r, PathGuard guard, string path)
        {
            Expose();
            using (GuardedPath g = guard.Open(path, Native.FILE_WRITE_ATTRIBUTES))
            {
                Count c = new Count();
                // Programs that build and compare code read all of it, and D37 keeps the hands off it.
                string mark = HomePlaces.MarkAbove(g.Path, MoveRules.CodeMarks);
                if (mark == null && HomePlaces.InBareRepository(g.Path)) mark = QuarantineRules.Repository[0];
                if (mark != null) throw new Refusal(Codes.Refused, MoveRules.AboveReason(mark));
                if (!g.Directory)
                {
                    string why = One(g.Handle, g.Handle, c);
                    if (why != null) throw new Refusal(Codes.Refused, why);
                }
                else
                {
                    Folder(g, c);
                    if (!c.Any && !InSyncRoot(g.Handle)) throw new Refusal(Codes.Refused, "W tym folderze nie ma plików z chmury.");
                }
                c.Fill(r);
            }
        }

        sealed class Level
        {
            public SafeFileHandle Handle;
            public string Path;
            public Queue<Listed> Names;
        }

        static void Folder(GuardedPath top, Count c)
        {
            const uint options = NtFile.FILE_OPEN_REPARSE_POINT | NtFile.FILE_OPEN_FOR_BACKUP_INTENT | NtFile.FILE_OPEN_NO_RECALL;
            Stack<Level> way = new Stack<Level>();
            try
            {
                Enter(way, top.Handle, top.Path, c);
                while (way.Count > 0)
                {
                    Level up = way.Peek();
                    if (up.Names.Count == 0)
                    {
                        way.Pop().Handle.Dispose();
                        continue;
                    }
                    Listed n = up.Names.Dequeue();
                    string path = up.Path + "\\" + n.Name;
                    SafeFileHandle h;
                    int status = NtFile.Open(up.Handle, n.Name, Native.FILE_READ_ATTRIBUTES | Native.FILE_WRITE_ATTRIBUTES, NtFile.FILE_OPEN, options, Native.SHARE_ALL, null, out h);
                    if (status < 0)
                    {
                        c.Skip("Windows nie pozwolił otworzyć pliku.", path);
                        continue;
                    }
                    using (h)
                    {
                        if (n.Folder) Enter(way, h, path, c);
                        else
                        {
                            string why = One(h, top.Handle, c);
                            if (why != null) c.Skip(why, path);
                        }
                    }
                }
            }
            finally { while (way.Count > 0) way.Pop().Handle.Dispose(); }
        }

        static void Enter(Stack<Level> way, SafeFileHandle folder, string path, Count c)
        {
            uint tag;
            uint attributes = Folders.Attributes(folder, out tag), state = CfGetPlaceholderStateFromAttributeTag(attributes, tag);
            if ((attributes & ItemFacts.Reparse) != 0 && (tag & 0x20000000) != 0)
            {
                c.Skip("To dowiązanie do innego miejsca.", path);
                return;
            }
            bool cloud = state != INVALID && (state & PLACEHOLDER) != 0;
            if (cloud) c.Any = true;
            // The names in it are not on this disk yet, and asking for them would fetch them.
            if (cloud && (attributes & ItemFacts.RecallOnOpen) != 0) return;
            SafeFileHandle list;
            int status = NtFile.Open(folder, "", Native.FILE_READ_DATA | Native.FILE_READ_ATTRIBUTES | Native.FILE_WRITE_ATTRIBUTES, NtFile.FILE_OPEN,
                NtFile.FILE_OPEN_REPARSE_POINT | NtFile.FILE_OPEN_FOR_BACKUP_INTENT | NtFile.FILE_OPEN_NO_RECALL, Native.SHARE_ALL, null, out list);
            if (status < 0)
            {
                c.Skip("Windows nie pozwolił odczytać listy plików w folderze.", path);
                return;
            }
            bool top = way.Count == 0;
            Level l = new Level();
            l.Handle = list;
            l.Path = path;
            way.Push(l);
            l.Names = new Queue<Listed>();
            try { l.Names = new Queue<Listed>(FileApi.List(list)); }
            catch (Win32Exception)
            {
                c.Skip("Windows nie pozwolił odczytać listy plików w folderze.", path);
                return;
            }
            string code = MoveRules.CodeReason(l.Names);
            if (code != null)
            {
                if (top) throw new Refusal(Codes.Refused, code);
                l.Names.Clear();
                c.Skip(code, path);
                return;
            }
            // „Always keep on this device” of a folder is taken over by every new file in it.
            if (!cloud || (attributes & ItemFacts.Pinned) == 0) return;
            if (Unpin(folder, attributes)) c.Unpinned++;
            else c.Skip("Windows nie zdjął z folderu oznaczenia „Zawsze zachowuj na tym urządzeniu”. Nowe pliki w nim będą dalej pobierane.", path);
        }

        /// <summary>null = the cloud was asked, or there is nothing to free; otherwise why not.</summary>
        static string One(SafeFileHandle h, SafeFileHandle top, Count c)
        {
            uint tag;
            uint attributes = Folders.Attributes(h, out tag), state = CfGetPlaceholderStateFromAttributeTag(attributes, tag);
            if (state == INVALID || (state & PLACEHOLDER) == 0)
                return InSyncRoot(top) ? "Chmura nie ma jeszcze tego pliku. Poczekaj, aż się zsynchronizuje." : "To nie jest plik z chmury. Windows nie wie nic o jego kopii w chmurze.";
            c.Any = true;
            if ((state & IN_SYNC) == 0) return "Chmura nie ma jeszcze ostatnich zmian tego pliku. Poczekaj, aż się zsynchronizuje.";
            byte[] standard = new byte[24];
            if (!Native.GetFileInformationByHandleEx(h, 1, standard, standard.Length)) throw new Win32Exception(Marshal.GetLastWin32Error());
            long here = BitConverter.ToInt64(standard, 0);
            if ((state & PARTIAL) != 0 && here == 0 && (attributes & ItemFacts.Pinned) == 0)
            {
                c.Already++;
                return null;
            }
            if (!Unpin(h, attributes)) return "Windows nie przyjął zmiany na „tylko w chmurze”.";
            if ((attributes & ItemFacts.Pinned) != 0) c.Unpinned++;
            c.Freed++;
            c.Bytes += here;
            return null;
        }

        static bool Unpin(SafeFileHandle h, uint attributes)
        {
            uint tag;
            if (CfSetPinState(h, CF_PIN_STATE_UNPINNED, 0, IntPtr.Zero) < 0)
            {
                // The same thing said by attributes, as `attrib +U -P` does.
                const uint kept = ItemFacts.ReadOnly | ItemFacts.Hidden | ItemFacts.SystemFile | ItemFacts.Archive | ItemFacts.NotIndexed;
                try { FileApi.SetBasic(h, 0, 0, 0, (attributes & kept) | ItemFacts.Unpinned); }
                catch (Win32Exception) { return false; }
            }
            uint now = Folders.Attributes(h, out tag);
            return (now & ItemFacts.Unpinned) != 0 && (now & ItemFacts.Pinned) == 0;
        }
    }
}
