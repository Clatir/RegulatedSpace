// Whether the server of a share is this very computer: then its files are on an ordinary disk as well. Only what Windows
// already knows about itself is compared, so no question goes out to the network.
using System;
using System.Collections.Generic;
using System.Globalization;

namespace RegulatedSpace
{
    public sealed class OwnServer
    {
        const string Ip6 = ".ipv6-literal.net";

        readonly List<string> names;
        readonly string domain;
        readonly List<byte[]> addresses;

        /// <summary>`domain` "" = none; `addresses`, of 4 or 16 bytes: null = Windows did not give them.</summary>
        public OwnServer(IEnumerable<string> names, string domain, IEnumerable<byte[]> addresses)
        {
            this.names = new List<string> { "localhost", "." };
            this.domain = domain ?? "";
            foreach (string n in names)
            {
                if (string.IsNullOrEmpty(n)) continue;
                this.names.Add(n);
                if (this.domain.Length > 0 && n.IndexOf('.') < 0) this.names.Add(n + "." + this.domain);
            }
            this.addresses = addresses == null ? null : new List<byte[]>(addresses);
        }

        /// <summary>null = not known.</summary>
        public bool? Is(string share)
        {
            if (share == null || !share.StartsWith("\\\\", StringComparison.Ordinal)) return null;
            string host = share.Substring(2);
            int end = host.IndexOfAny(new[] { '\\', '@' });
            if (end >= 0) host = host.Substring(0, end);
            if (host != ".") host = host.TrimEnd('.');
            if (host.Length == 0) return null;
            foreach (string n in names) if (Same(n, host)) return true;
            // The address of a domain leads to any of its servers.
            if (domain.Length > 0 && (Same(domain, host) || domain.StartsWith(host + ".", StringComparison.OrdinalIgnoreCase))) return null;
            // „:” cannot stand in the name of a server, so Windows writes such an address in a way of its own.
            byte[] ip = Address(host.EndsWith(Ip6, StringComparison.OrdinalIgnoreCase) ? host.Substring(0, host.Length - Ip6.Length).Replace('-', ':') : host);
            if (ip == null) return false;
            if (ip.Length == 4 ? ip[0] == 127 : Alike(ip, Address("::1"))) return true;
            if (addresses == null) return null;
            foreach (byte[] a in addresses) if (Alike(a, ip)) return true;
            return false;
        }

        /// <summary>The bytes of „192.168.1.20” or „fe80::1c2d”, without the number of the network card after „%” or „s”; null = a name.</summary>
        public static byte[] Address(string text)
        {
            string[] four = text.Split('.');
            if (four.Length == 4)
            {
                byte[] b = new byte[4];
                for (int i = 0; i < 4; i++) if (!byte.TryParse(four[i], NumberStyles.None, CultureInfo.InvariantCulture, out b[i])) return null;
                return b;
            }
            int card = text.IndexOfAny(new[] { '%', 's', 'S' });
            if (card >= 0) text = text.Substring(0, card);
            if (text.IndexOf(':') < 0) return null;
            int gap = text.IndexOf("::", StringComparison.Ordinal);
            List<byte> head = Groups(gap < 0 ? text : text.Substring(0, gap)), tail = Groups(gap < 0 ? "" : text.Substring(gap + 2));
            if (head == null || tail == null || (gap < 0 ? head.Count != 16 : head.Count + tail.Count > 14)) return null;
            byte[] six = new byte[16];
            head.CopyTo(six);
            tail.CopyTo(six, 16 - tail.Count);
            return six;
        }

        static List<byte> Groups(string text)
        {
            List<byte> b = new List<byte>();
            if (text.Length == 0) return b;
            foreach (string g in text.Split(':'))
            {
                ushort n;
                if (g.Length > 4 || !ushort.TryParse(g, NumberStyles.AllowHexSpecifier, CultureInfo.InvariantCulture, out n)) return null;
                b.Add((byte)(n >> 8));
                b.Add((byte)n);
            }
            return b;
        }

        static bool Alike(byte[] a, byte[] b)
        {
            if (a.Length != b.Length) return false;
            for (int i = 0; i < a.Length; i++) if (a[i] != b[i]) return false;
            return true;
        }

        static bool Same(string a, string b) { return string.Equals(a, b, StringComparison.OrdinalIgnoreCase); }
    }
}
