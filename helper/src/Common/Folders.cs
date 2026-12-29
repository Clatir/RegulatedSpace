// The folders of the helper and what makes one trustworthy: owned by Windows or administrators, no inherited rights, and
// nobody else may write. Anyone can create a folder in ProgramData, so one that is only there proves nothing.
using System;
using System.Collections.Generic;
using System.ComponentModel;
using System.IO;
using System.Runtime.InteropServices;
using System.Security.AccessControl;
using System.Security.Principal;
using Microsoft.Win32.SafeHandles;

namespace RegulatedSpace
{
    public static class Folders
    {
        public const uint OwnerAndDacl = 1 | 4;
        const uint ProtectedDacl = 0x80000000;
        /// <summary>Reading and running: the only rights others may have.</summary>
        const int ReadOnly = 0x1200A9;

        const string System_ = "S-1-5-18";
        const string Administrators = "S-1-5-32-544";

        const string Base = "O:BAG:SYD:PAI(A;OICI;FA;;;SY)(A;OICI;FA;;;BA)";
        public static string DataRights { get { return Base; } }
        public static string ProgramRights { get { return Base + "(A;OICI;0x1200a9;;;BU)"; } }
        public static string ScanRights(string owner) { return Base + "(A;OICI;0x1200a9;;;" + owner + ")"; }

        /// <summary>The subfolders of the data folder with their rights.</summary>
        public static Dictionary<string, string> Subfolders(string owner)
        {
            Dictionary<string, string> d = new Dictionary<string, string>();
            d["scans"] = ScanRights(owner);
            d["tickets"] = DataRights;
            d["journal"] = DataRights;
            d["seals"] = DataRights;
            d["log"] = DataRights;
            return d;
        }

        public static byte[] Descriptor(string sddl)
        {
            RawSecurityDescriptor sd = new RawSecurityDescriptor(sddl);
            byte[] b = new byte[sd.BinaryLength];
            sd.GetBinaryForm(b, 0);
            return b;
        }

        public static RawSecurityDescriptor SecurityOf(SafeFileHandle handle, uint what)
        {
            int needed;
            Native.GetKernelObjectSecurity(handle, what, null, 0, out needed);
            if (needed <= 0) throw new Win32Exception(Marshal.GetLastWin32Error());
            byte[] b = new byte[needed];
            if (!Native.GetKernelObjectSecurity(handle, what, b, b.Length, out needed)) throw new Win32Exception(Marshal.GetLastWin32Error());
            return new RawSecurityDescriptor(b, 0);
        }

        public static void SetSecurity(SafeFileHandle handle, string sddl)
        {
            if (!Native.SetKernelObjectSecurity(handle, OwnerAndDacl | ProtectedDacl, Descriptor(sddl))) throw new Win32Exception(Marshal.GetLastWin32Error());
        }

        /// <summary>Only the rights: naming an owner, even the one it has, takes a privilege.</summary>
        public static void SetRights(SafeFileHandle handle, string sddl)
        {
            if (!Native.SetKernelObjectSecurity(handle, 4 | ProtectedDacl, Descriptor(sddl))) throw new Win32Exception(Marshal.GetLastWin32Error());
        }

        public static uint Attributes(SafeFileHandle handle, out uint tag)
        {
            FILE_ATTRIBUTE_TAG_INFO info;
            if (!Native.GetFileTag(handle, 9, out info, Marshal.SizeOf(typeof(FILE_ATTRIBUTE_TAG_INFO)))) throw new Win32Exception(Marshal.GetLastWin32Error());
            tag = info.ReparseTag;
            return info.FileAttributes;
        }

        /// <summary>null = a real folder only administrators and Windows can change; otherwise what is wrong with it.</summary>
        public static string Distrust(SafeFileHandle handle)
        {
            return Link(handle) ?? DistrustRights(handle);
        }

        static string Link(SafeFileHandle handle)
        {
            uint tag;
            uint attributes = Attributes(handle, out tag);
            if ((attributes & Native.ATTR_REPARSE) != 0) return "dowiązanie";
            return (attributes & Native.ATTR_DIRECTORY) == 0 ? "plik zamiast folderu" : null;
        }

        /// <summary>The same for the rights alone, also those of a file.</summary>
        public static string DistrustRights(SafeFileHandle handle)
        {
            RawSecurityDescriptor sd = SecurityOf(handle, OwnerAndDacl);
            if (!Trusted(sd.Owner)) return "obcy właściciel";
            if (sd.DiscretionaryAcl != null && (sd.ControlFlags & ControlFlags.DiscretionaryAclProtected) == 0) return "uprawnienia dziedziczone";
            return Writer(sd);
        }

        static bool Trusted(SecurityIdentifier owner)
        {
            return owner != null && (owner.Value == System_ || owner.Value == Administrators);
        }

        /// <summary>Who besides Windows and administrators may change it, in words; null = nobody.</summary>
        public static string Writer(RawSecurityDescriptor sd)
        {
            if (sd.DiscretionaryAcl == null) return "brak listy uprawnień";
            foreach (GenericAce ace in sd.DiscretionaryAcl)
            {
                CommonAce a = ace as CommonAce;
                if (a == null) return "nieznany wpis uprawnień";
                if (a.AceQualifier != AceQualifier.AccessAllowed) continue;
                string sid = a.SecurityIdentifier.Value;
                if (sid != System_ && sid != Administrators && (a.AccessMask & ~ReadOnly) != 0) return "prawo zapisu dla " + sid;
            }
            return null;
        }

        /// <summary>A handle of a folder on its way without following the last link; access 0 is enough to look.</summary>
        public static SafeFileHandle Look(string path)
        {
            SafeFileHandle h = Native.CreateFile(path, Native.READ_CONTROL | Native.FILE_READ_ATTRIBUTES, Native.SHARE_ALL, IntPtr.Zero, Native.OPEN_EXISTING, Native.FILE_FLAG_BACKUP_SEMANTICS | 0x200000, IntPtr.Zero);
            if (h.IsInvalid)
            {
                int e = Marshal.GetLastWin32Error();
                h.Dispose();
                if (e == 2 || e == 3) return null;
                throw new Win32Exception(e, path);
            }
            return h;
        }

        /// <summary>null = the folder at this path can be trusted.</summary>
        public static string DistrustAt(string path)
        {
            using (SafeFileHandle h = Look(path)) return h == null ? "nie istnieje" : Distrust(h);
        }

        /// <summary>The service and rs-admin use the data folder only when it and its subfolders are as rs-setup left them.</summary>
        public static string DistrustData()
        {
            foreach (string p in new[] { Places.Data, Places.Scans, Places.Tickets, Places.Journal, Places.Seals, Places.LogFolder })
            {
                string why = DistrustAt(p);
                if (why != null) return p + ": " + why;
            }
            using (SafeFileHandle journal = Look(Places.Journal))
            {
                string why = journal == null ? "nie istnieje" : DistrustChanges(journal);
                return why == null ? null : ChangeJournal.Folder + ": " + why;
            }
        }

        /// <summary>
        /// The folder of changes inside this journal; null = trusted or not there. One the service of 0.2.0 has made has the
        /// rights of the folder above.
        /// </summary>
        public static string DistrustChanges(SafeFileHandle journal)
        {
            SafeFileHandle h;
            int status = NtFile.Open(journal, ChangeJournal.Name, Native.READ_CONTROL | Native.FILE_READ_ATTRIBUTES, NtFile.FILE_OPEN, NtFile.FILE_OPEN_REPARSE_POINT | NtFile.FILE_OPEN_FOR_BACKUP_INTENT, Native.SHARE_ALL, null, out h);
            if (status == NtFile.STATUS_OBJECT_NAME_NOT_FOUND) return null;
            if (status < 0) throw NtFile.Error(status, ChangeJournal.Name);
            using (h) return Link(h) ?? Foreign(h);
        }

        /// <summary>The folder of changes, when it is not there: with an owner of its own, because without one it would be the person's who installs.</summary>
        public static void MakeChanges()
        {
            SafeFileHandle h;
            using (SafeFileHandle journal = Look(Places.Journal))
            {
                if (journal == null || Distrust(journal) != null) throw new Win32Exception(Places.Journal);
                int status = NtFile.Open(journal, ChangeJournal.Name, Native.FILE_READ_ATTRIBUTES, NtFile.FILE_CREATE, NtFile.FILE_DIRECTORY_FILE, Native.SHARE_ALL, Descriptor(DataRights), out h);
                if (status >= 0) h.Dispose();
                else if (status != NtFile.STATUS_OBJECT_NAME_COLLISION) throw Failure(status, ChangeJournal.Folder);
            }
        }

        static Exception Failure(int status, string what)
        {
            const int diskFull = 112, handleDiskFull = 39;
            Win32Exception e = NtFile.Error(status, what);
            return e.NativeErrorCode == diskFull || e.NativeErrorCode == handleDiskFull ? new Stop(ExitCode.NoSpace, e.Message) : (Exception)e;
        }

        static readonly List<SafeFileHandle> held = new List<SafeFileHandle>();

        /// <summary>
        /// DistrustData, and from then on, for as long as the program runs, folders nobody can swap: Windows neither renames nor
        /// removes a folder with a file open in it, nor turns it into a link, whatever rights somebody gets to it. So the paths
        /// that were checked stay the ones that are written to. The files go with their last handle, also after a crash.
        /// null = all is well.
        /// </summary>
        public static string Hold()
        {
            string why = DistrustData();
            if (why != null) return why;
            MakeChanges();
            using (SafeFileHandle data = Look(Places.Data))
                foreach (string p in new[] { Places.Scans, Places.Tickets, Places.Journal, ChangeJournal.Folder, Places.Seals, Places.LogFolder })
                {
                    why = Pin(data, p.Substring(Places.Data.Length + 1));
                    if (why != null) return p + ": " + why;
                }
            // Whatever was swapped between the look and the file is seen now, and can no longer change.
            return DistrustData();
        }

        /// <summary>Nothing is made in a folder before the same handle has shown whose it is, and no link is followed on the way.</summary>
        static string Pin(SafeFileHandle data, string folder)
        {
            const uint deleteOnClose = 0x1000;
            SafeFileHandle h, file;
            int status = NtFile.Open(data, folder, Native.READ_CONTROL | Native.FILE_READ_ATTRIBUTES, NtFile.FILE_OPEN, NtFile.FILE_DIRECTORY_FILE | NtFile.FILE_OPEN_FOR_BACKUP_INTENT, Native.SHARE_ALL, null, out h);
            if (status < 0) throw Failure(status, folder);
            using (h)
            {
                string why = Foreign(h);
                if (why != null) return why;
                status = NtFile.Open(h, "uzywany-" + Guid.NewGuid().ToString("N"), Native.DELETE, NtFile.FILE_CREATE, NtFile.FILE_NON_DIRECTORY_FILE | deleteOnClose, 0, null, out file);
                if (status < 0) throw Failure(status, folder);
                held.Add(file);
                return null;
            }
        }

        static string Foreign(SafeFileHandle handle)
        {
            RawSecurityDescriptor sd = SecurityOf(handle, OwnerAndDacl);
            return Trusted(sd.Owner) ? Writer(sd) : "obcy właściciel";
        }

        /// <summary>An account of a person: never a group, Everyone or a service account.</summary>
        public static string PersonSid(string text)
        {
            if (text == null) return null;
            try
            {
                SecurityIdentifier sid = new SecurityIdentifier(text);
                return sid.Value.StartsWith("S-1-5-21-", StringComparison.Ordinal) || sid.Value.StartsWith("S-1-12-1-", StringComparison.Ordinal) ? sid.Value : null;
            }
            catch (ArgumentException) { return null; }
        }
    }
}
