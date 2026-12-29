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

        /// <summary>
        /// What rs-setup may not be older than. After an update cut off between the two files that is the older of them: either
        /// version may finish, but none from before both. null = one of the files is missing.
        /// </summary>
        public static string Lowest()
        {
            string service = Of(Places.ServiceExe), admin = Of(Places.AdminExe);
            return Compare(service, admin) < 0 ? service : admin;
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
