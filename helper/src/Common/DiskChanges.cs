// The answer of Windows with the changes from the log of a disk (FSCTL_READ_USN_JOURNAL): where the next one begins, then the records.
using System;

namespace RegulatedSpace
{
    public static class DiskChanges
    {
        /// <summary>The place from which to ask on. `touched`: the file, and the folder it lies in, both with the number of their use.</summary>
        public static long Read(byte[] answer, int length, Action<long, long> touched)
        {
            // USN_RECORD_V2: how long it is, two bytes of version, the file, its folder, …, then the name.
            const int next = 8, version = 4, file = 8, folder = 16, shortest = 60;
            if (length < next || length > answer.Length) throw new FormatException("dziennik zmian dysku: odpowiedź bez początku");
            int at = next;
            while (at < length)
            {
                int size = length - at < shortest ? 0 : BitConverter.ToInt32(answer, at);
                // One that is passed over would be a change nobody hears of.
                if (size < shortest || size % 8 != 0 || size > length - at || BitConverter.ToInt16(answer, at + version) != 2) throw new FormatException("dziennik zmian dysku: nieznany zapis");
                touched(BitConverter.ToInt64(answer, at + file), BitConverter.ToInt64(answer, at + folder));
                at += size;
            }
            return BitConverter.ToInt64(answer, 0);
        }
    }
}
