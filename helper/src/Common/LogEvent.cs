// One event of a Windows log, from the XML Windows gives it as. Pure (helper/tests/slow-cli). Whatever a program has written
// into its event is text to show, never an instruction, so its length is limited and nothing in it is followed.
using System;
using System.Collections.Generic;
using System.Globalization;
using System.IO;
using System.Text;
using System.Xml;

namespace RegulatedSpace
{
    public sealed class LogEvent
    {
        const int MaxXml = 256 * 1024, MaxText = 1024;

        public string Provider;
        public int Id, Level;
        /// <summary>ms UTC</summary>
        public long At;
        /// <summary>The values in the order of the event; an older source gives them no names (null).</summary>
        public readonly List<KeyValuePair<string, string>> Data = new List<KeyValuePair<string, string>>();

        public string Text(string name)
        {
            foreach (KeyValuePair<string, string> d in Data) if (d.Key == name) return Clean(d.Value);
            return null;
        }

        /// <summary>By name, or by place in an event whose values have no names.</summary>
        public string Text(string name, int place)
        {
            string s = Text(name);
            return s != null || place >= Data.Count || Data[place].Key != null ? s : Clean(Data[place].Value);
        }

        /// <summary>null = the event does not say, or says something that is not a number. `0x9F` and `159` are both numbers.</summary>
        public long? Number(string name, int place)
        {
            string s = Text(name, place);
            if (s == null) return null;
            long n;
            if (s.StartsWith("0x", StringComparison.OrdinalIgnoreCase))
                return long.TryParse(s.Substring(2), NumberStyles.AllowHexSpecifier, CultureInfo.InvariantCulture, out n) ? (long?)n : null;
            return long.TryParse(s, NumberStyles.AllowLeadingSign, CultureInfo.InvariantCulture, out n) ? (long?)n : null;
        }

        public long? Number(string name) { return Number(name, int.MaxValue); }

        public bool? Yes(string name)
        {
            string s = Text(name);
            return s == "true" || s == "1" ? true : s == "false" || s == "0" ? (bool?)false : null;
        }

        /// <summary>As much of a text as is shown; null = there is nothing in it.</summary>
        public static string Clean(string s)
        {
            s = s == null ? "" : s.Trim();
            if (s.Length > MaxText) s = s.Substring(0, MaxText);
            return s.Length == 0 ? null : s;
        }

        static long? Ms(string time)
        {
            DateTime t;
            return time != null && DateTime.TryParse(time, CultureInfo.InvariantCulture, DateTimeStyles.RoundtripKind, out t) ? (long?)((t.ToUniversalTime().Ticks - 621355968000000000L) / 10000) : null;
        }

        /// <summary>A time written into the event itself; null = not there or not a time.</summary>
        public long? Time(string name) { return Ms(Text(name)); }

        /// <summary>Throws FormatException for what is not an event.</summary>
        public static LogEvent Read(string xml)
        {
            if (xml.Length > MaxXml) throw new FormatException("za długie zdarzenie");
            XmlReaderSettings s = new XmlReaderSettings();
            s.DtdProcessing = DtdProcessing.Prohibit;
            s.XmlResolver = null;
            // A program may have put into its event a character that XML does not know.
            s.CheckCharacters = false;
            LogEvent e = new LogEvent();
            try
            {
                using (XmlReader r = XmlReader.Create(new StringReader(xml), s))
                {
                    string part = null, name = null;
                    StringBuilder text = null;
                    while (r.Read())
                    {
                        if (r.NodeType == XmlNodeType.Element)
                        {
                            if (r.Depth == 1) part = r.LocalName;
                            // Only what has no elements of its own is a value; the start of an inner one begins again.
                            text = null;
                            if (part == "System") Header(e, r, ref name, ref text);
                            else if (r.Depth >= 2 && (part == "EventData" || part == "UserData"))
                            {
                                name = r.LocalName == "Data" ? r.GetAttribute("Name") : r.LocalName;
                                if (r.IsEmptyElement) Add(e, name, "");
                                else text = new StringBuilder();
                            }
                        }
                        else if ((r.NodeType == XmlNodeType.Text || r.NodeType == XmlNodeType.CDATA || r.NodeType == XmlNodeType.SignificantWhitespace) && text != null) text.Append(r.Value);
                        else if (r.NodeType == XmlNodeType.EndElement && text != null)
                        {
                            if (part == "System") Value(e, name, text.ToString());
                            else Add(e, name, text.ToString());
                            text = null;
                        }
                    }
                }
            }
            catch (XmlException x) { throw new FormatException("nieczytelne zdarzenie: " + x.Message); }
            if (e.Provider == null || e.Id == 0 || e.At == 0) throw new FormatException("zdarzenie bez nagłówka");
            return e;
        }

        static void Add(LogEvent e, string name, string value) { e.Data.Add(new KeyValuePair<string, string>(name, value)); }

        static void Header(LogEvent e, XmlReader r, ref string name, ref StringBuilder text)
        {
            if (r.LocalName == "Provider") e.Provider = r.GetAttribute("Name");
            else if (r.LocalName == "TimeCreated") e.At = Ms(r.GetAttribute("SystemTime")) ?? 0;
            else if ((r.LocalName == "EventID" || r.LocalName == "Level") && !r.IsEmptyElement)
            {
                name = r.LocalName;
                text = new StringBuilder();
            }
        }

        static void Value(LogEvent e, string name, string value)
        {
            int n;
            if (!int.TryParse(value, NumberStyles.None, CultureInfo.InvariantCulture, out n)) return;
            if (name == "EventID") e.Id = n;
            else e.Level = n;
        }
    }
}
