// The owner and rights of folders, compared as Windows keeps them.
using System;
using System.Security.AccessControl;

namespace RegulatedSpace
{
    public static class QuarantineRights
    {
        const ControlFlags Kept = ControlFlags.DiscretionaryAclPresent | ControlFlags.DiscretionaryAclProtected;

        public static bool Same(RawSecurityDescriptor a, RawSecurityDescriptor b)
        {
            if (a.Owner == null || b.Owner == null || a.Owner != b.Owner || (a.ControlFlags & Kept) != (b.ControlFlags & Kept)) return false;
            if (a.DiscretionaryAcl == null || b.DiscretionaryAcl == null) return a.DiscretionaryAcl == b.DiscretionaryAcl;
            byte[] x = new byte[a.DiscretionaryAcl.BinaryLength], y = new byte[b.DiscretionaryAcl.BinaryLength];
            a.DiscretionaryAcl.GetBinaryForm(x, 0);
            b.DiscretionaryAcl.GetBinaryForm(y, 0);
            if (x.Length != y.Length) return false;
            for (int i = 0; i < x.Length; i++) if (x[i] != y[i]) return false;
            return true;
        }

        /// <summary>
        /// The account itself may put a file here, without the consent of Windows: so nothing is gained by asking this program
        /// to do it. Groups it may or may not be in count as no.
        /// </summary>
        public static bool Writable(RawSecurityDescriptor sd, string account)
        {
            const int addFile = 2, addFolder = 4, genericWrite = 0x40000000, genericAll = 0x10000000;
            if (sd.DiscretionaryAcl == null) return false;
            bool allowed = false;
            foreach (GenericAce ace in sd.DiscretionaryAcl)
            {
                CommonAce a = ace as CommonAce;
                if (a == null) return false;
                if ((a.AceFlags & AceFlags.InheritOnly) != 0) continue;
                string sid = a.SecurityIdentifier.Value;
                // Everyone, those who signed in, those at the computer, the group of users.
                bool ours = sid == account || sid == "S-1-1-0" || sid == "S-1-5-11" || sid == "S-1-5-4" || sid == "S-1-5-32-545";
                if (!ours) continue;
                bool write = (a.AccessMask & (genericWrite | genericAll)) != 0 || (a.AccessMask & (addFile | addFolder)) == (addFile | addFolder);
                if (a.AceQualifier == AceQualifier.AccessDenied && (a.AccessMask & (addFile | addFolder | genericWrite | genericAll)) != 0) return false;
                allowed |= a.AceQualifier == AceQualifier.AccessAllowed && write;
            }
            return allowed;
        }

        /// <summary>The descriptor so marked that Windows keeps „these rights are inherited” when it is set.</summary>
        public static byte[] Whole(byte[] descriptor)
        {
            const int inherited = 0x0400, inheritRequest = 0x0100, controlAt = 2;
            byte[] b = (byte[])descriptor.Clone();
            int control = BitConverter.ToUInt16(b, controlAt);
            if ((control & inherited) != 0) BitConverter.GetBytes((ushort)(control | inheritRequest)).CopyTo(b, controlAt);
            return b;
        }
    }
}
