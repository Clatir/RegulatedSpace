// Windows can work on a copy of a network disk it keeps on this computer („pliki trybu offline”). Then it answers every
// question and takes every change without a word from the server, and carries the changes over later, on its own. Nothing may
// be moved or removed on such an answer.
using System;
using Microsoft.Win32.SafeHandles;

namespace RegulatedSpace
{
    public static class OfflineFiles
    {
        public const string Why = "Windows pracuje teraz na kopii tego dysku sieciowego zapisanej na tym komputerze (pliki trybu offline) i nie rozmawia z serwerem, więc nie wiadomo, co naprawdę tam leży. Nic nie zostało zmienione. Spróbuj jeszcze raz, gdy dysk będzie znowu połączony.";
        /// <summary>FILE_REMOTE_PROTOCOL_INFO: how long it is, and where the protocol and the flags are.</summary>
        const int RemoteProtocolInfo = 13, Length = 116, ProtocolAt = 4, FlagsAt = 16;
        public const uint Loopback = 1, Offline = 2;
        /// <summary>WNNC_NET_SMB: Windows itself talks with the server. Another program that shows a folder as a network disk has a number of its own or none.</summary>
        public const uint Smb = 0x00020000;

        /// <summary>What Windows says of the way to the server. False = nothing, as for a disk of this computer.</summary>
        public static bool Way(SafeFileHandle h, out uint protocol, out uint flags)
        {
            byte[] info = new byte[Length];
            bool told = Native.GetFileInformationByHandleEx(h, RemoteProtocolInfo, info, Length);
            protocol = BitConverter.ToUInt32(info, ProtocolAt);
            flags = BitConverter.ToUInt32(info, FlagsAt);
            return told;
        }

        /// <summary>null = Windows says nothing of the way to a server.</summary>
        public static uint? Flags(SafeFileHandle h)
        {
            uint protocol, flags;
            return Way(h, out protocol, out flags) ? flags : (uint?)null;
        }

        /// <summary>True = the answers about this open file or folder come from the copy. Asks this computer only, so it never waits.</summary>
        public static bool Used(SafeFileHandle h)
        {
            uint? flags = Flags(h);
            return flags != null && (flags.Value & Offline) != 0;
        }

        /// <summary>Before anything is changed by this handle.</summary>
        public static void Refuse(SafeFileHandle h)
        {
            if (Used(h)) throw new Refusal(Codes.Refused, Why);
        }
    }
}
