// Folders and small files named by texts of other programs. The account can write such a text, so nothing it names is opened
// with a link on the way, on another disk than an internal one, or for longer than a moment.
using System;
using System.Collections.Generic;
using System.ComponentModel;
using System.IO;
using System.Text;
using Microsoft.Win32.SafeHandles;

namespace RegulatedSpace
{
    public sealed class QuarantineNames
    {
        const uint Options = NtFile.FILE_OPEN_FOR_BACKUP_INTENT | NtFile.FILE_COMPLETE_IF_OPLOCKED | NtFile.FILE_OPEN_NO_RECALL;

        readonly QuarantineFacts facts;
        readonly RealPlace places = new RealPlace();

        public QuarantineNames(QuarantineFacts facts) { this.facts = facts; }

        /// <summary>The full path as the disk itself writes it; null = the text is no path of a folder.</summary>
        public string Place(string raw)
        {
            string p = QuarantineTexts.Place(raw, facts);
            return p == null || p.IndexOf('~') < 0 ? p : Long(p);
        }

        /// <summary>Adds the place, and the one it really is when a link leads there: a thing is only ever moved under its real name.</summary>
        public void Note(List<string> into, string place)
        {
            if (place == null) return;
            into.Add(place);
            string real = places.Of(place);
            if (real != null && !string.Equals(real, place, StringComparison.OrdinalIgnoreCase)) into.Add(real);
        }

        public void Note(List<QuarantinePlace> into, string place, string name)
        {
            List<string> both = new List<string>();
            Note(both, place);
            foreach (string p in both) into.Add(new QuarantinePlace(p, name));
        }

        /// <summary>null = it is not there, or there is a link on the way.</summary>
        SafeFileHandle Open(string path, uint access, uint kind)
        {
            // From another disk nothing goes to the quarantine anyway.
            VolumeFacts v = places.VolumeOf(path);
            if (v == null || path.Length <= 3) return null;
            using (SafeFileHandle root = PathGuard.OpenRoot(v))
            {
                SafeFileHandle h;
                int status = NtFile.Open(root, path.Substring(3), access, NtFile.FILE_OPEN, Options | kind, Native.SHARE_ALL, null, out h);
                if (status < 0) return null;
                if (status != NtFile.STATUS_OPLOCK_BREAK_IN_PROGRESS) return h;
                h.Dispose();
                return null;
            }
        }

        /// <summary>Short names (PROGRA~1) written out, as far down as the folders are there.</summary>
        string Long(string path)
        {
            string end = "";
            for (string p = path; p.Length > 3; )
            {
                try
                {
                    using (SafeFileHandle h = Open(p, Native.FILE_READ_ATTRIBUTES, 0))
                        if (h != null) return p.Substring(0, 2) + PathGuard.PathOnVolume(h, places.VolumeOf(p)).TrimEnd('\\') + end;
                }
                catch (Refusal) { return path; }
                int cut = p.LastIndexOf('\\');
                end = p.Substring(cut) + end;
                p = p.Substring(0, cut);
            }
            return path;
        }

        /// <summary>The names in a folder with this beginning and this end.</summary>
        public List<string> Files(string folder, string start, string end)
        {
            const int most = 5000;
            List<string> all = new List<string>();
            try
            {
                using (SafeFileHandle h = Open(folder, QuarantineContent.FolderAccess, 0))
                    if (h != null)
                        foreach (FolderItem i in QuarantineContent.List(h))
                            if (all.Count < most && i.Name.StartsWith(start, StringComparison.OrdinalIgnoreCase) && i.Name.EndsWith(end, StringComparison.OrdinalIgnoreCase)) all.Add(i.Name);
            }
            catch (Win32Exception e) { Log.Warn("lista gier: " + e.Message); }
            catch (Refusal e) { Log.Warn("lista gier: " + e.Message); }
            return all;
        }

        /// <summary>null = there is no such file, or it is too big for what it should be.</summary>
        public string Read(string file)
        {
            const int most = 1024 * 1024;
            try
            {
                using (SafeFileHandle h = Open(file, Native.FILE_READ_DATA | Native.FILE_READ_ATTRIBUTES, NtFile.FILE_NON_DIRECTORY_FILE))
                {
                    if (h == null) return null;
                    using (FileStream f = new FileStream(h, FileAccess.Read, 4096, false))
                    {
                        if (f.Length > most) return null;
                        byte[] b = new byte[f.Length];
                        int at = 0;
                        for (int n; at < b.Length && (n = f.Read(b, at, b.Length - at)) > 0; ) at += n;
                        return new UTF8Encoding(false).GetString(b, 0, at).TrimStart('\ufeff');
                    }
                }
            }
            catch (IOException e) { Log.Warn("lista gier: " + e.Message); }
            catch (UnauthorizedAccessException e) { Log.Warn("lista gier: " + e.Message); }
            catch (Refusal e) { Log.Warn("lista gier: " + e.Message); }
            return null;
        }
    }
}
