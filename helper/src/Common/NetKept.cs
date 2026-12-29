// The quarantine of a share that is a whole disk of this computer, looked at from this side: when the helper goes, nobody can
// give these things back any more. Things of other accounts and computers lie there too, and those have programs of their own.
using System;
using System.Collections.Generic;
using System.ComponentModel;
using System.IO;
using System.Text;
using Microsoft.Win32.SafeHandles;

namespace RegulatedSpace
{
    public static class NetKept
    {
        public const string FolderName = QuarantineRules.NetFolderName + (Names.Test ? " Test" : "");
        const uint Look = Native.FILE_READ_DATA | Native.FILE_TRAVERSE | Native.FILE_READ_ATTRIBUTES;

        /// <summary>
        /// For rs-setup: null = nothing of the account this helper serves, otherwise where something lies. What cannot be read is
        /// only logged: anybody may make a folder of this name, and that must not keep the helper here for ever.
        /// </summary>
        public static string Of(string testRoot)
        {
            string owner = null;
            try { owner = Config.Load().Owner; }
            catch (Exception e) { Log.Warn("konto pomocnika nieznane: " + e.Message); }
            uint letters = Native.GetLogicalDrives();
            for (int i = 0; i < 26; i++)
            {
                string letter = ((char)('A' + i)).ToString();
                if ((letters & (1u << i)) == 0 || (testRoot != null && !testRoot.StartsWith(letter, StringComparison.OrdinalIgnoreCase))) continue;
                try
                {
                    string id = On(Volumes.NeedInternalNtfs(letter), testRoot, owner);
                    if (id != null) return "na dysku " + letter + ": w folderze " + FolderName + " leży " + id;
                }
                // Not a disk of this computer that has a file system with a quarantine.
                catch (Refusal) { }
                catch (Win32Exception e) { Log.Warn(FolderName + " na " + letter + ": " + e.Message); }
            }
            return null;
        }

        static string On(VolumeFacts v, string testRoot, string owner)
        {
            using (SafeFileHandle top = QuarantineStore.Top(v, testRoot))
            {
                SafeFileHandle folder;
                int status = NtFile.Open(top, FolderName, Look, NtFile.FILE_OPEN, QuarantineContent.OpenOptions, Native.SHARE_ALL, null, out folder);
                if (status == NtFile.STATUS_OBJECT_NAME_NOT_FOUND) return null;
                if (status < 0) throw NtFile.Error(status, FolderName);
                using (folder)
                {
                    uint tag, attributes = Folders.Attributes(folder, out tag);
                    if ((attributes & (Native.ATTR_REPARSE | Native.ATTR_DIRECTORY)) != Native.ATTR_DIRECTORY) return null;
                    foreach (string id in QuarantineStore.Entries(QuarantineContent.List(folder)))
                    {
                        string whose = OwnerOf(folder, id);
                        if (whose != null && whose == owner) return id;
                        if (whose != "") Log.Warn(FolderName + " na " + v.Letter + ": " + id + (whose == null ? " nie daje się odczytać" : " należy do innego konta"));
                    }
                }
            }
            return null;
        }

        /// <summary>The account in the description of a thing; "" = only a description lies there, null = nobody knows.</summary>
        static string OwnerOf(SafeFileHandle folder, string id)
        {
            SafeFileHandle entry;
            if (NtFile.OpenExact(folder, id, Look, NtFile.FILE_OPEN, QuarantineContent.FolderOptions, Native.SHARE_ALL, out entry) < 0) return null;
            using (entry)
            {
                SafeFileHandle item;
                int status = NtFile.OpenExact(entry, NetMeta.Item, Native.FILE_READ_ATTRIBUTES, NtFile.FILE_OPEN, QuarantineContent.OpenOptions, Native.SHARE_ALL, out item);
                if (status == NtFile.STATUS_OBJECT_NAME_NOT_FOUND) return "";
                if (status >= 0) item.Dispose();
                try
                {
                    byte[] text = QuarantineFile.ReadAny(entry, NetMeta.File, NetMeta.MostText);
                    return text == null ? null : NetMeta.Parse(new UTF8Encoding(false, true).GetString(text)).Owner;
                }
                catch (FormatException) { return null; }
                catch (DecoderFallbackException) { return null; }
                catch (IOException) { return null; }
                catch (Win32Exception) { return null; }
            }
        }
    }
}
