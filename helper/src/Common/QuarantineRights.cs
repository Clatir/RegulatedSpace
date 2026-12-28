// The owner and rights of folders, as Windows keeps them.
using System;

namespace RegulatedSpace
{
    public static class QuarantineRights
    {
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
