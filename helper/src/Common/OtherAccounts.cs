// Whose is a path: of this account, of all of them or of another one. Pure (helper/tests/slow-cli). A log only the service
// may read knows the programs of every account, and what the others start is not this one's business.
using System;
using System.Collections.Generic;

namespace RegulatedSpace
{
    public enum Whose
    {
        /// <summary>Of this account or of nobody in particular: it may be shown.</summary>
        Open,
        /// <summary>From the folder of another account Windows knows.</summary>
        Another,
        /// <summary>From a folder of accounts, but nobody knows whose: a short name, a path that breaks off, an account that is gone.</summary>
        Unknown
    }

    public sealed class OtherAccounts
    {
        readonly string own, profiles;
        readonly List<string> others;

        /// <summary>`own`: null = not known. `others`: the folders of the other accounts, wherever they lie.</summary>
        public OtherAccounts(string own, string profiles, List<string> others)
        {
            this.own = own;
            this.profiles = profiles;
            this.others = others;
        }

        public Whose Of(string path)
        {
            if (path == null) return Whose.Open;
            string p = path.Replace('/', '\\');
            // The folder that comes first is whose it is: a name inside it may repeat any other.
            int mine = own == null ? -1 : At(p, own);
            if (mine < 0) mine = int.MaxValue;
            foreach (string o in others)
            {
                int at = At(p, o);
                // A path that ends here may have been the beginning of another folder's name.
                if (at >= 0 && at < mine) return p.Length > at + WithoutDrive(o).Length ? Whose.Another : Whose.Unknown;
            }
            int account = At(p, profiles);
            return account >= 0 && account < mine && At(p, profiles + "\\Public") != account ? Whose.Unknown : Whose.Open;
        }

        static string WithoutDrive(string path) { return path.Substring(2); }

        /// <summary>
        /// Where in the path the folder begins (without its drive), -1 = nowhere. Only `X:\` says which drive it is and that the
        /// folder may stand nowhere but right behind it; a device, a share and the rest may have anything in front of it.
        /// </summary>
        static int At(string path, string folder)
        {
            string f = WithoutDrive(folder);
            if (path.Length > 2 && path[1] == ':' && path[2] == '\\')
                return char.ToUpperInvariant(path[0]) == char.ToUpperInvariant(folder[0]) && string.Compare(path, 2, f, 0, f.Length, StringComparison.OrdinalIgnoreCase) == 0 && Ends(path, 2 + f.Length) ? 2 : -1;
            for (int at = path.IndexOf(f, StringComparison.OrdinalIgnoreCase); at >= 0; at = path.IndexOf(f, at + 1, StringComparison.OrdinalIgnoreCase))
                if (Ends(path, at + f.Length)) return at;
            return -1;
        }

        static bool Ends(string path, int at) { return at == path.Length || at < path.Length && path[at] == '\\'; }
    }
}
