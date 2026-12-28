// The proof that a file in ProgramData was written by this helper: HMAC-SHA256 with a key in the registry that only Windows
// and administrators can open. The folder itself proves nothing for long: „Kontynuuj” in the Explorer gives an account full
// rights to it. For the journal of changes now, for the list of the quarantine later.
using System;
using System.Collections.Generic;
using System.Security.AccessControl;
using System.Security.Cryptography;
using System.Text;
using Microsoft.Win32;

namespace RegulatedSpace
{
    public static class Signature
    {
        /// <summary>Everybody may read this one; the key of the signatures lies in a closed one below it.</summary>
        public const string Home = "SOFTWARE\\" + Names.Folder;
        const string Closed = Home + "\\Signature", Name = "Key";
        const string Field = ",\"signature\":\"", End = "\"}";
        const int Length = 32, Written = 2 * Length;

        static byte[] Key()
        {
            string raw = RawKey.Get(RawKey.Machine, null, Closed, Name);
            int type;
            byte[] key = raw == null ? null : RawKey.Split(raw, out type);
            return key == null || key.Length != Length ? null : key;
        }

        /// <summary>false = nothing on the disk can be signed.</summary>
        public static bool Ready { get { return Key() != null; } }

        /// <summary>rs-setup: makes the key once and closes it each time.</summary>
        public static void Prepare()
        {
            RegistrySecurity rights = new RegistrySecurity();
            rights.SetSecurityDescriptorSddlForm("O:BAG:SYD:PAI(A;CI;KA;;;SY)(A;CI;KA;;;BA)");
            using (RegistryKey root = RegistryKey.OpenBaseKey(RegistryHive.LocalMachine, RegistryView.Registry64))
            {
                using (root.CreateSubKey(Home)) { }
                using (RegistryKey k = root.CreateSubKey(Closed, RegistryKeyPermissionCheck.ReadWriteSubTree, rights))
                {
                    k.SetAccessControl(rights);
                    if (Key() != null) return;
                    byte[] key = new byte[Length];
                    using (RandomNumberGenerator random = RandomNumberGenerator.Create()) random.GetBytes(key);
                    k.SetValue(Name, key, RegistryValueKind.Binary);
                }
            }
        }

        /// <summary>rs-setup, once nothing signed is left.</summary>
        public static void Forget()
        {
            using (RegistryKey root = RegistryKey.OpenBaseKey(RegistryHive.LocalMachine, RegistryView.Registry64)) root.DeleteSubKeyTree(Home, false);
        }

        static string Of(byte[] key, string what, string body)
        {
            StringBuilder sb = new StringBuilder(Written);
            using (HMACSHA256 h = new HMACSHA256(key))
                foreach (byte b in h.ComputeHash(Encoding.UTF8.GetBytes(what + "\n" + body))) sb.Append(b.ToString("x2"));
            return sb.ToString();
        }

        /// <summary>The content as JSON with its signature as the last field. `what`: so that a paper of one kind is not taken for another.</summary>
        public static string Seal(string what, JObj content)
        {
            byte[] key = Key();
            if (key == null) throw new Refusal(Codes.Failed, "Pomocnik nie ma klucza, którym podpisuje swoje zapisy, więc niczego nie zmienia. Zainstaluj pomocnika jeszcze raz.");
            string text = Json.Write(content), body = text.Substring(0, text.Length - 1);
            return body + Field + Of(key, what, body) + End;
        }

        /// <summary>The content of what Seal has written; FormatException = this helper did not write it.</summary>
        public static Dictionary<string, object> Open(string what, string text)
        {
            text = text.TrimEnd('\n');
            int at = text.Length - Field.Length - Written - End.Length;
            if (at < 0 || string.CompareOrdinal(text, at, Field, 0, Field.Length) != 0) throw new FormatException("brak podpisu");
            byte[] key = Key();
            if (key == null) throw new FormatException("brak klucza podpisu");
            string body = text.Substring(0, at);
            if (body + Field + Of(key, what, body) + End != text) throw new FormatException("obcy podpis");
            return Json.ParseObject(text);
        }
    }
}
