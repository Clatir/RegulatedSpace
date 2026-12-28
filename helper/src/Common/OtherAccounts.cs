// Whose is a path: of this account, of all of them or of another one. Pure (helper/tests/slow-cli). A log only the service
// may read knows the programs of every account, and what the others start is not this one's business.
using System;
using System.Collections.Generic;

namespace RegulatedSpace
{
    public sealed class OtherAccounts
    {
        readonly string own, profiles;
        readonly List<string> others;

        /// <summary>`own`: null = not known, then every folder of an account is another one's. `others`: folders that may lie elsewhere.</summary>
        public OtherAccounts(string own, string profiles, List<string> others)
        {
            this.own = own;
            this.profiles = profiles;
            this.others = others;
        }

        public bool Has(string path)
        {
            if (path == null) return false;
            string p = Plain(path);
            if (own != null && Within(p, own)) return false;
            if (Within(p, profiles) && !Within(p, profiles + "\\Public")) return true;
            foreach (string o in others) if (Within(p, o)) return true;
            return false;
        }

        /// <summary>A path that breaks off here may lead into the own folder.</summary>
        public bool MayBeOwn(string cut)
        {
            string rest;
            return own != null && Rest(Plain(cut), own, out rest) && WithoutDrive(own).StartsWith(rest, StringComparison.OrdinalIgnoreCase);
        }

        static string Plain(string path)
        {
            string p = path.Replace('/', '\\');
            return p.StartsWith("\\\\?\\", StringComparison.Ordinal) || p.StartsWith("\\??\\", StringComparison.Ordinal) ? p.Substring(4) : p;
        }

        static string WithoutDrive(string path) { return path.Substring(2); }

        static bool Within(string path, string folder)
        {
            string rest;
            if (!Rest(path, folder, out rest)) return false;
            string f = WithoutDrive(folder);
            return rest.StartsWith(f, StringComparison.OrdinalIgnoreCase) && (rest.Length == f.Length || rest[f.Length] == '\\');
        }

        /// <summary>The path behind its drive; false = it lies on another drive. A device does not say which letter it has.</summary>
        static bool Rest(string path, string folder, out string rest)
        {
            const string device = "\\Device\\";
            rest = null;
            if (path.StartsWith(device, StringComparison.OrdinalIgnoreCase))
            {
                int end = path.IndexOf('\\', device.Length);
                rest = end < 0 ? "" : path.Substring(end);
                return true;
            }
            if (path.Length < 2 || path[1] != ':' || char.ToUpperInvariant(path[0]) != char.ToUpperInvariant(folder[0])) return false;
            rest = path.Substring(2);
            return true;
        }
    }
}
