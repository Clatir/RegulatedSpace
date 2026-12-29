// PresentMon (GameTechDev, MIT), which measures the frames of games (D55): where it lies and whether it is still the file
// this helper was built with. Its name and sum come from helper/presentmon.json (scripts/build-helper.mjs).
using System;
using System.ComponentModel;
using System.IO;
using System.Runtime.InteropServices;
using System.Security.Cryptography;
using System.Text;
using Microsoft.Win32.SafeHandles;

namespace RegulatedSpace
{
    public static class PresentMonFile
    {
        const uint SHARE_READ = 1, OPEN_REPARSE_POINT = 0x00200000;

        public static string Sum(Stream file)
        {
            using (SHA256 sha = SHA256.Create())
            {
                StringBuilder sb = new StringBuilder(64);
                foreach (byte b in sha.ComputeHash(file)) sb.Append(b.ToString("x2", System.Globalization.CultureInfo.InvariantCulture));
                return sb.ToString();
            }
        }

        /// <summary>
        /// The checked file, held open so that until the end of `using` nobody can write over it, rename it or remove it: what was
        /// read here is what Windows starts. Throws an IOException that says what is wrong.
        /// </summary>
        public static FileStream Hold(string path)
        {
            SafeFileHandle h = Native.CreateFile(path, Native.GENERIC_READ, SHARE_READ, IntPtr.Zero, Native.OPEN_EXISTING, OPEN_REPARSE_POINT, IntPtr.Zero);
            if (h.IsInvalid)
            {
                int e = Marshal.GetLastWin32Error();
                h.Dispose();
                throw new IOException(path + ": " + new Win32Exception(e).Message);
            }
            FileStream file = new FileStream(h, FileAccess.Read);
            try
            {
                uint tag;
                if ((Folders.Attributes(h, out tag) & Native.ATTR_REPARSE) != 0) throw new IOException(path + ": dowiązanie");
                string sum = Sum(file);
                if (sum != Build.PresentMonSum) throw new IOException(path + ": suma " + sum + " zamiast " + Build.PresentMonSum);
                return file;
            }
            catch
            {
                file.Dispose();
                throw;
            }
        }
    }
}
