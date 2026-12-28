// What a thing of an administrator was like when it came to the quarantine: the mark of its description and of the thing
// itself, one small file each in ProgramData, where no account may write. The entry beside the thing proves nothing: the
// Explorer lets an account into it with one click, and a consent of Windows shows where a thing goes, not what it is now.
using System;
using System.Collections.Generic;
using System.IO;
using System.Text;

namespace RegulatedSpace
{
    public static class QuarantineSeal
    {
        const string End = " więc program nie wstawi jej w miejsce administratora. Możesz ją skopiować jako administrator.";

        static string FileOf(string id) { return Places.Seals + "\\" + id + ".json"; }

        /// <summary>`meta` = QuarantineMeta.HashOf its description, `stamp` = that of the thing under its new name (QuarantineContent).</summary>
        public static void Write(string id, string meta, string stamp)
        {
            byte[] b = Lines.Bytes(Json.Write(new JObj().Set("meta", meta).Set("stamp", stamp)));
            try
            {
                using (FileStream f = new FileStream(FileOf(id), FileMode.Create, FileAccess.Write, FileShare.None))
                {
                    f.Write(b, 0, b.Length);
                    f.Flush(true);
                }
            }
            // It lies in the quarantine all the same, and without the seal it only never goes back by itself.
            catch (IOException e) { Log.Error("pieczęć " + id + ": " + e.Message); }
            catch (UnauthorizedAccessException e) { Log.Error("pieczęć " + id + ": " + e.Message); }
        }

        /// <summary>null = nobody has touched the thing or its description since; otherwise why it does not go back. `stamp` = as it is now.</summary>
        public static string Broken(QuarantineEntry e, string stamp)
        {
            string meta = null, then = null;
            try
            {
                Dictionary<string, object> o = Json.ParseObject(File.ReadAllText(FileOf(e.Id), new UTF8Encoding(false)).TrimEnd('\n'));
                meta = Json.Str(o, "meta");
                then = Json.Str(o, "stamp");
            }
            catch (FileNotFoundException) { }
            catch (DirectoryNotFoundException) { }
            catch (FormatException x) { Log.Warn("pieczęć " + e.Id + ": " + x.Message); }
            if (meta == null || then == null) return "Nie ma zapisu, jaka ta rzecz trafiła do kwarantanny," + End;
            if (meta == e.MetaHash && then == stamp) return null;
            return (e.State == QuarantineState.PartlyPurged ? "Część tej rzeczy jest już trwale usunięta," : "Ktoś miał dostęp do tej rzeczy w kwarantannie,") + End;
        }

        /// <summary>With its entry.</summary>
        public static void Remove(string id)
        {
            try { File.Delete(FileOf(id)); }
            catch (DirectoryNotFoundException) { }
            catch (IOException e) { Log.Warn("pieczęć " + id + ": " + e.Message); }
            catch (UnauthorizedAccessException e) { Log.Warn("pieczęć " + id + ": " + e.Message); }
        }
    }
}
