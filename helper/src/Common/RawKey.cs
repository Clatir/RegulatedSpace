// Values of the registry as they are: the type and the bytes, so that „Cofnij” puts back exactly what was there. A key is
// opened step by step, and a link on the way is refused: in the user's part of the registry any of their programs can make
// one that leads elsewhere.
using System;
using System.ComponentModel;
using System.Globalization;
using System.Runtime.InteropServices;
using System.Text;
using Microsoft.Win32.SafeHandles;

namespace RegulatedSpace
{
    public static class RawKey
    {
        public const string Machine = "machine", User = "user", Classes = "classes";
        public const uint Read = 1, Write = 2;
        public const int Text = 1, ExpandText = 2, Binary = 3, Number = 4;

        const uint OPEN_LINK = 8, KEY_WOW64_64KEY = 0x100, KEY_ENUMERATE = 8;
        const int REG_LINK = 6;
        const int NotFound = 2, PathNotFound = 3, AccessDenied = 5, MoreData = 234, Unloaded = 1009;
        const int OPENED = 2;
        const int MaxBytes = 256 * 1024;

        [DllImport("advapi32.dll", CharSet = CharSet.Unicode)]
        static extern int RegOpenKeyEx(SafeRegistryHandle key, string name, uint options, uint access, out SafeRegistryHandle opened);
        [DllImport("advapi32.dll", CharSet = CharSet.Unicode)]
        static extern int RegCreateKeyEx(SafeRegistryHandle key, string name, uint reserved, string type, uint options, uint access, IntPtr security, out SafeRegistryHandle opened, out int disposition);
        [DllImport("advapi32.dll", CharSet = CharSet.Unicode)]
        static extern int RegQueryValueEx(SafeRegistryHandle key, string name, IntPtr reserved, out int type, byte[] data, ref int size);
        [DllImport("advapi32.dll", CharSet = CharSet.Unicode)]
        static extern int RegSetValueEx(SafeRegistryHandle key, string name, uint reserved, int type, byte[] data, int size);
        [DllImport("advapi32.dll", CharSet = CharSet.Unicode)]
        static extern int RegDeleteValue(SafeRegistryHandle key, string name);

        static Exception Error(int code, string path)
        {
            if (code == AccessDenied) return new Refusal(Codes.Refused, "Windows nie pozwala otworzyć klucza rejestru „" + path + "”.");
            return new Win32Exception(code, "Rejestr, „" + path + "”: " + new Win32Exception(code).Message);
        }

        /// <summary>
        /// The key of this place: `machine` = HKEY_LOCAL_MACHINE, `user` and `classes` = the two registries of the account.
        /// null = there is none (with `make` the missing keys are created).
        /// </summary>
        public static SafeRegistryHandle Open(string place, string account, string path, uint access, bool make)
        {
            bool machine = place == Machine;
            if (!machine && (Folders.PersonSid(account) != account || (place != User && place != Classes))) throw new Refusal(Codes.Refused, "Nieznane konto w rejestrze.");
            string full = machine ? path : account + (place == Classes ? "_Classes\\" : "\\") + path;
            string[] steps = full.Split('\\');
            SafeRegistryHandle at = new SafeRegistryHandle(new IntPtr(unchecked((int)(machine ? 0x80000002 : 0x80000003))), false);
            for (int i = 0; i < steps.Length; i++)
            {
                SafeRegistryHandle above = at;
                // The first step is the account's whole registry: it is there, or the account is not signed in.
                try { at = Step(above, steps[i], KEY_WOW64_64KEY | (i == steps.Length - 1 ? access | Read | KEY_ENUMERATE : Read), make && i > 0, path); }
                finally { above.Dispose(); }
                if (at == null) return null;
            }
            return at;
        }

        static SafeRegistryHandle Step(SafeRegistryHandle above, string name, uint access, bool make, string path)
        {
            while (true)
            {
                SafeRegistryHandle key;
                int e = RegOpenKeyEx(above, name, OPEN_LINK, access, out key);
                bool none = e == NotFound || e == PathNotFound || e == Unloaded;
                if (none && make)
                {
                    int how;
                    key.Dispose();
                    e = RegCreateKeyEx(above, name, 0, null, 0, access, IntPtr.Zero, out key, out how);
                    // Somebody was faster, and what they made may be a link this call has followed: looked at again.
                    if (e == 0 && how == OPENED) { key.Dispose(); continue; }
                    none = false;
                }
                if (e != 0)
                {
                    key.Dispose();
                    if (none) return null;
                    throw Error(e, path);
                }
                if (!IsLink(key)) return key;
                key.Dispose();
                throw new Refusal(Codes.Refused, "Klucz rejestru „" + path + "” jest dowiązaniem do innego miejsca, więc program go nie rusza.");
            }
        }

        static bool IsLink(SafeRegistryHandle key)
        {
            int type, size = 0;
            int e = RegQueryValueEx(key, "SymbolicLinkValue", IntPtr.Zero, out type, null, ref size);
            return (e == 0 || e == MoreData) && type == REG_LINK;
        }

        /// <summary>The value as „type:bytes” (`3:0200…`); null = there is no such value.</summary>
        public static string Get(SafeRegistryHandle key, string name)
        {
            int type, size = 256;
            while (true)
            {
                byte[] b = new byte[size];
                int e = RegQueryValueEx(key, name, IntPtr.Zero, out type, b, ref size);
                if (e == NotFound) return null;
                if (e == MoreData && size <= MaxBytes) continue;
                if (e == MoreData) throw new Refusal(Codes.Refused, "Wartość rejestru „" + name + "” jest za duża.");
                if (e != 0) throw Error(e, name);
                Array.Resize(ref b, size);
                return Join(type, b);
            }
        }

        /// <summary>null removes the value.</summary>
        public static void Set(SafeRegistryHandle key, string name, string value)
        {
            int e;
            if (value == null)
            {
                e = RegDeleteValue(key, name);
                if (e == NotFound) return;
            }
            else
            {
                int type;
                byte[] b = Split(value, out type);
                e = RegSetValueEx(key, name, 0, type, b, b.Length);
            }
            if (e != 0) throw Error(e, name);
        }

        public static string Get(string place, string account, string path, string name)
        {
            using (SafeRegistryHandle k = Open(place, account, path, Read, false)) return k == null ? null : Get(k, name);
        }

        public static string Join(int type, byte[] data)
        {
            StringBuilder sb = new StringBuilder(data.Length * 2 + 4);
            sb.Append(type.ToString(CultureInfo.InvariantCulture)).Append(':');
            foreach (byte x in data) sb.Append(x.ToString("x2", CultureInfo.InvariantCulture));
            return sb.ToString();
        }

        public static byte[] Split(string value, out int type)
        {
            int cut = value.IndexOf(':');
            if (cut < 1 || (value.Length - cut - 1) % 2 != 0) throw new FormatException("wartość rejestru");
            type = int.Parse(value.Substring(0, cut), NumberStyles.None, CultureInfo.InvariantCulture);
            byte[] b = new byte[(value.Length - cut - 1) / 2];
            for (int i = 0; i < b.Length; i++) b[i] = byte.Parse(value.Substring(cut + 1 + 2 * i, 2), NumberStyles.AllowHexSpecifier, CultureInfo.InvariantCulture);
            return b;
        }

        /// <summary>The text of a value; null = none, or of another type.</summary>
        public static string AsText(string value, out bool expand)
        {
            expand = false;
            if (value == null) return null;
            int type;
            byte[] b = Split(value, out type);
            if (type != Text && type != ExpandText) return null;
            expand = type == ExpandText;
            string s = Encoding.Unicode.GetString(b, 0, b.Length & ~1);
            int end = s.IndexOf('\0');
            return end < 0 ? s : s.Substring(0, end);
        }

        /// <summary>The number of a value; null = none, or of another type.</summary>
        public static int? AsNumber(string value)
        {
            if (value == null) return null;
            int type;
            byte[] b = Split(value, out type);
            return type == Number && b.Length == 4 ? (int?)BitConverter.ToInt32(b, 0) : null;
        }

        public static string OfText(string value) { return Join(Text, Encoding.Unicode.GetBytes(value + "\0")); }

        public static string OfNumber(int value) { return Join(Number, BitConverter.GetBytes(value)); }
    }
}
