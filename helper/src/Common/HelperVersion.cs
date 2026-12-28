// The version of the helper that lies in Program Files, as any account can read it: from its two files.
using System;
using System.Diagnostics;
using System.IO;

namespace RegulatedSpace
{
    public static class HelperVersion
    {
        /// <summary>null = there is no such file.</summary>
        public static string Of(string file)
        {
            return File.Exists(file) ? FileVersionInfo.GetVersionInfo(file).ProductVersion : null;
        }

        /// <summary>null = there is none, or an update was cut off between the two files.</summary>
        public static string Installed()
        {
            string service = Of(Places.ServiceExe);
            return service == Of(Places.AdminExe) ? service : null;
        }

        /// <summary>Less than zero = `a` is older. Something unreadable is older than everything.</summary>
        public static int Compare(string a, string b)
        {
            Version x, y;
            if (!Version.TryParse(a, out x)) return -1;
            if (!Version.TryParse(b, out y)) return 1;
            return x.CompareTo(y);
        }
    }
}
