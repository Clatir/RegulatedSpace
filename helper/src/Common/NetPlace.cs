// A path on a network disk, taken apart: which shared folder it is in, where that folder begins and what is left of the path.
// Only the text and the answer about the letter (NetLetters) decide, the server is never asked: tests/unit/net-place.test.ts.
using System;

namespace RegulatedSpace
{
    public sealed class NetPlace
    {
        /// <summary>`\\server\folder` as it was written; "" = Windows calls the letter a network disk and does not say of what.</summary>
        public readonly string Share;
        /// <summary>What the root stands for: the share, or a folder in it when the letter was connected to one. "" as above.</summary>
        public readonly string Address;
        /// <summary>`N:\` or `\\server\folder\`.</summary>
        public readonly string Root;
        /// <summary>Below the root, without a backslash at either end; "" = the root itself.</summary>
        public readonly string Rest;

        NetPlace(string address, string root, string rest)
        {
            Address = address;
            Share = address.Length == 0 ? "" : ShareOf(address);
            Root = root;
            Rest = rest;
        }

        /// <summary>As it was given: with the letter when it had one.</summary>
        public string Path { get { return Root + Rest; } }

        /// <summary>The same place without the letter; the path with the letter when the address is not known.</summary>
        public string Unc { get { return Address.Length == 0 ? Path : Rest.Length == 0 ? Address : Address + "\\" + Rest; } }

        /// <summary>For the calls of Windows: no limit of length, no rewriting of names that end with a dot or a space.</summary>
        public string Exact { get { return Exactly(Path); } }

        public static string Exactly(string path)
        {
            return Unc_(path) ? "\\\\?\\UNC\\" + path.Substring(2) : "\\\\?\\" + path;
        }

        /// <summary>`\\server…` and not `\\?\…` or `\\.\…`, which are names of devices.</summary>
        static bool Unc_(string path)
        {
            return path.Length > 2 && path[0] == '\\' && path[1] == '\\' && path[2] != '\\' && !(path.Length > 3 && (path[2] == '?' || path[2] == '.') && path[3] == '\\');
        }

        /// <summary>The first two names of `\\server\folder\below`; null = not that many.</summary>
        static string ShareOf(string unc)
        {
            int server = unc.IndexOf('\\', 2);
            if (server < 0 || server + 1 >= unc.Length || unc[server + 1] == '\\') return null;
            int end = unc.IndexOf('\\', server + 1);
            return end < 0 ? unc : unc.Substring(0, end);
        }

        /// <summary>
        /// null = not on a network disk, or not a full path. `address` says what a letter („N”) is connected to: null = a disk of
        /// this computer or none, "" = a network disk whose address nobody knows.
        /// </summary>
        public static NetPlace Of(string path, Func<string, string> address)
        {
            if (string.IsNullOrEmpty(path)) return null;
            if (Unc_(path))
            {
                string share = ShareOf(path);
                return share == null ? null : new NetPlace(share, share + "\\", path.Substring(share.Length).Trim('\\'));
            }
            char c = path[0];
            if (path.Length < 2 || path[1] != ':' || (path.Length > 2 && path[2] != '\\') || !((c >= 'A' && c <= 'Z') || (c >= 'a' && c <= 'z'))) return null;
            string letter = char.ToUpperInvariant(c).ToString();
            string to = address(letter);
            if (to == null) return null;
            to = to.TrimEnd('\\');
            if (!Unc_(to) || ShareOf(to) == null) to = "";
            return new NetPlace(to, letter + ":\\", path.Substring(2).Trim('\\'));
        }

        /// <summary>
        /// A path of this computer as its own share shows it; `folder` = what is shared. The share itself when all of it lies in
        /// that place, null = it is not there.
        /// </summary>
        public static string ThroughShare(string path, string share, string folder)
        {
            path = path.TrimEnd('\\');
            folder = folder.TrimEnd('\\');
            if (QuarantineRules.Within(path, folder)) return share + path.Substring(folder.Length);
            return QuarantineRules.Within(folder, path) ? share : null;
        }

        /// <summary>Two roots of one place: `N:` and `\\server\folder`, or two letters. By the text, so another name of the server is another place.</summary>
        public bool SameRoot(NetPlace other)
        {
            return string.Equals(Address.Length == 0 ? Root : Address, other.Address.Length == 0 ? other.Root : other.Address, StringComparison.OrdinalIgnoreCase);
        }
    }
}
