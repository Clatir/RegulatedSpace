// config.json in the data folder: the account the helper works for and, in a test build, the place of the test. Written by
// rs-setup, read by the service and rs-admin.
using System;
using System.Collections.Generic;
using System.IO;
using System.Text;

namespace RegulatedSpace
{
    public class Config
    {
        public string Owner;
        public string TestRoot;

        /// <summary>Throws when the file is missing or unreadable, or when the account in it is not one of a person.</summary>
        public static Config Load()
        {
            Dictionary<string, object> o = Json.ParseObject(File.ReadAllText(Places.Config, new UTF8Encoding(false, true)));
            Config c = new Config();
            c.Owner = Folders.PersonSid(Json.Str(o, "owner"));
            if (c.Owner == null) throw new FormatException("config.json: brak konta");
#if RS_TEST
            c.TestRoot = Json.Str(o, "testRoot");
            if (string.IsNullOrEmpty(c.TestRoot)) throw new FormatException("config.json: brak miejsca testu");
#endif
            return c;
        }

        public void Save()
        {
            JObj o = new JObj().Set("owner", Owner);
            if (TestRoot != null) o.Set("testRoot", TestRoot);
            string tmp = Places.Config + ".new";
            byte[] b = Lines.Bytes(Json.Write(o));
            using (FileStream f = new FileStream(tmp, FileMode.Create, FileAccess.Write, FileShare.None, 4096, FileOptions.WriteThrough))
            {
                f.Write(b, 0, b.Length);
                f.Flush(true);
            }
            if (!Native.MoveFileEx(tmp, Places.Config, Native.MOVEFILE_REPLACE_EXISTING | Native.MOVEFILE_WRITE_THROUGH)) throw new System.ComponentModel.Win32Exception();
        }
    }
}
