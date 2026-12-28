// Whether the client itself could take a thing away. The service can move everything, and somebody who gets a folder of an
// administrator moved could put his own under its name.
using Microsoft.Win32.SafeHandles;

namespace RegulatedSpace
{
    public static class QuarantineAccess
    {
        const uint DeleteChild = 0x40;
        /// <summary>Owner, group, rights and the level of integrity: all that Windows itself decides from.</summary>
        const uint Everything = 1 | 2 | 4 | 0x10;

        /// <summary>
        /// Asked about the open handles, so about the very thing that is moved next. As in Windows, either the right to delete the
        /// thing or the right to delete what lies in its folder is enough.
        /// </summary>
        public static bool MayTake(Client client, SafeFileHandle thing, SafeFileHandle folder)
        {
            byte[] one = Binary(thing), above = Binary(folder);
            bool may = false;
            int error = 0;
            client.As(delegate(ClientAccount who) { may = who.May(one, Native.DELETE, ref error) || who.May(above, DeleteChild, ref error); });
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
