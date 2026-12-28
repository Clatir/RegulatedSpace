// Whether the client itself could take a thing away or put one there. The service can do both everywhere: somebody who gets a
// folder of an administrator moved could put his own under its name, and somebody who gets a file put into Program Files
// would have it run by a program with every right.
using System;
using System.Collections.Generic;
using Microsoft.Win32.SafeHandles;

namespace RegulatedSpace
{
    public static class QuarantineAccess
    {
        const uint AddFile = 2, AddFolder = 4, DeleteChild = 0x40, FullControl = 0x1F01FF;
        const string Administrators = "O:BAG:BAD:(A;;FA;;;BA)";
        /// <summary>Owner, group, rights and the level of integrity: all that Windows itself decides from.</summary>
        const uint Everything = 1 | 2 | 4 | 0x10;

        /// <summary>
        /// Asked about the open handles, so about the very thing that is moved next. As in Windows, either the right to delete the
        /// thing or the right to delete what lies in its folder is enough.
        /// </summary>
        public static bool MayTake(Client client, SafeFileHandle thing, SafeFileHandle folder)
        {
            byte[] one = Binary(thing), above = Binary(folder);
            return Asked(client, delegate(ClientAccount who) { return May(who, one, Native.DELETE) || May(who, above, DeleteChild); });
        }

        /// <summary>
        /// Whether the client could make a file, or a folder, in this one. `gone` = the folders below it that have to be made again:
        /// with somebody else as the owner only an administrator could do that.
        /// </summary>
        public static bool MayPut(Client client, SafeFileHandle folder, bool directory, IList<QuarantineParent> gone)
        {
            byte[] there = Binary(folder), administrators = Folders.Descriptor(Administrators);
            return Asked(client, delegate(ClientAccount who)
            {
                if (!May(who, there, directory || gone.Count > 0 ? AddFolder : AddFile)) return false;
                foreach (QuarantineParent p in gone) if (OwnerOf(p.Security) != who.Sid) return May(who, administrators, FullControl);
                return true;
            });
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

        static bool Asked(Client client, Func<ClientAccount, bool> question)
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

        static byte[] Binary(SafeFileHandle h)
        {
            System.Security.AccessControl.RawSecurityDescriptor sd = Folders.SecurityOf(h, Everything);
            byte[] b = new byte[sd.BinaryLength];
            sd.GetBinaryForm(b, 0);
            return b;
        }
    }
}
