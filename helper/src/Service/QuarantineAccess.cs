// Whether the client itself could take a thing away or put one there. The service can do both everywhere: somebody who gets a
// folder of an administrator moved could put his own under its name, and somebody who gets a file put into Program Files
// would have it run by a program with every right.
using System;
using System.Collections.Generic;
using Microsoft.Win32.SafeHandles;

namespace RegulatedSpace
{
    public sealed class QuarantineAccess
    {
        const uint AddFile = 2, AddFolder = 4, DeleteChild = 0x40, FullControl = 0x1F01FF;
        const string Administrators = "O:BAG:BAD:(A;;FA;;;BA)";
        /// <summary>Owner, group, rights and the level of integrity: all that Windows itself decides from.</summary>
        const uint Everything = 1 | 2 | 4 | 0x10;

        readonly Client client;

        public QuarantineAccess(Client client) { this.client = client; }

        /// <summary>
        /// Asked about the open handles, so about the very thing that is moved next. As in Windows, either the right to delete the
        /// thing or the right to delete what lies in its folder is enough.
        /// </summary>
        public bool MayTake(SafeFileHandle thing, SafeFileHandle folder)
        {
            byte[] one = Binary(thing), above = Binary(folder);
            return Asked(delegate(ClientAccount who) { return May(who, one, Native.DELETE) || May(who, above, DeleteChild); });
        }

        /// <summary>
        /// The same two questions one by one, about rights that were read before: whether the client may delete a thing with these, and
        /// whatever lies in a folder with these. Nothing but the client and these bytes decides, so the answer may be remembered for a command.
        /// </summary>
        public bool MayDelete(byte[] thing) { return Asked(delegate(ClientAccount who) { return May(who, thing, Native.DELETE); }); }
        public bool MayDeleteIn(byte[] folder) { return Asked(delegate(ClientAccount who) { return May(who, folder, DeleteChild); }); }

        /// <summary>Whether the client could make a file, or a folder, in this one.</summary>
        public bool MayPut(SafeFileHandle folder, bool directory)
        {
            byte[] there = Binary(folder);
            return Asked(delegate(ClientAccount who) { return May(who, there, directory ? AddFolder : AddFile); });
        }

        /// <summary>Whether the client could give a new folder this owner and these rights: its own, or anybody's for an administrator.</summary>
        public bool MayGive(byte[] security)
        {
            byte[] administrators = Folders.Descriptor(Administrators);
            string owner = OwnerOf(security);
            return Asked(delegate(ClientAccount who) { return who.Sid == owner || May(who, administrators, FullControl); });
        }

        /// <summary>A new folder as the client makes one: its own, with what the folder above gives. Returns the status of Windows.</summary>
        public int Make(SafeFileHandle at, string name, uint access, out SafeFileHandle made)
        {
            SafeFileHandle h = null;
            int status = 0;
            client.As(delegate(ClientAccount who) { status = NtFile.Open(at, name, access, NtFile.FILE_CREATE, QuarantineContent.FolderOptions, Native.SHARE_ALL, null, out h); });
            made = h;
            return status;
        }

        /// <summary>null = the description of the thing has no rights that can be read there.</summary>
        static string OwnerOf(byte[] descriptor)
        {
            try
            {
                System.Security.Principal.SecurityIdentifier owner = new System.Security.AccessControl.RawSecurityDescriptor(descriptor, 0).Owner;
                return owner == null ? null : owner.Value;
            }
            catch (ArgumentException) { return null; }
        }

        bool Asked(Func<ClientAccount, bool> question)
        {
            bool may = false;
            client.As(delegate(ClientAccount who) { may = question(who); });
            return may;
        }

        static bool May(ClientAccount who, byte[] descriptor, uint access)
        {
            int error = 0;
            bool may = who.May(descriptor, access, ref error);
            if (error != 0) Log.Warn("kwarantanna: sprawdzenie praw klienta: błąd " + error);
            return may;
        }

        /// <summary>All that decides about the rights to what is open here. The handle needs READ_CONTROL.</summary>
        public static byte[] Binary(SafeFileHandle h)
        {
            System.Security.AccessControl.RawSecurityDescriptor sd = Folders.SecurityOf(h, Everything);
            byte[] b = new byte[sd.BinaryLength];
            sd.GetBinaryForm(b, 0);
            return b;
        }
    }
}
