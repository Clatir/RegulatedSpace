// What a thing was like when it came to the quarantine: the mark of its description, the mark of the thing itself and the log
// of the disk both can be checked by. One small signed file each in ProgramData. The entry beside the thing proves nothing: the
// Explorer lets an account into it with one click, and a consent of Windows shows where a thing goes, not what it is now. The
// folder of the seals alone does not prove it either, hence the signature.
using System;
using System.Collections.Generic;
using System.IO;
using System.Text;
using Microsoft.Win32.SafeHandles;

namespace RegulatedSpace
{
    public static class QuarantineSeal
    {
        const string Kind = "pieczęć", End = " więc program nie wstawi jej w miejsce administratora. Możesz ją skopiować jako administrator.";
        public const string Touched = "Ktoś miał dostęp do tej rzeczy w kwarantannie," + End;

        static string FileOf(string id) { return Places.Seals + "\\" + id + ".json"; }

        /// <summary>
        /// Before the thing comes, so that a seal that cannot be written stops it while it is still in its place. Should the
        /// program end before `Write`, this one says that nobody has looked at the thing since.
        /// </summary>
        public static void Begin(string id, string meta)
        {
            QuarantinePoints.At("seal.begin");
            Save(new JObj().Set("id", id).Set("meta", meta), id, false);
        }

        /// <summary>`meta` = QuarantineMeta.HashOf its description, `stamp` = that of the thing as it lies there (QuarantineContent), `log` = DiskLog.Of its disk.</summary>
        public static void Write(string id, string meta, string stamp, string log)
        {
            QuarantinePoints.At("seal.write");
            Save(new JObj().Set("id", id).Set("meta", meta).Set("log", log).Set("stamp", stamp), id, true);
        }

        static void Save(JObj content, string id, bool lasting)
        {
            byte[] b = Lines.Bytes(Signature.Seal(Kind, content));
            const uint overwriteIf = 5;
            using (SafeFileHandle folder = Folders.Look(Places.Seals))
            {
                SafeFileHandle h;
                // Not by its path: a link somebody has put there under this name is refused.
                int status = NtFile.OpenApart(folder, id + ".json", Native.FILE_WRITE_DATA | Native.FILE_READ_ATTRIBUTES, overwriteIf, NtFile.FILE_NON_DIRECTORY_FILE, 0, null, b.Length, out h);
                if (status < 0) throw new IOException(NtFile.Error(status, "pieczęć").Message);
                using (FileStream f = new FileStream(h, FileAccess.Write, 4096, false))
                {
                    f.Write(b, 0, b.Length);
                    f.Flush();
                    if (lasting) DiskFlush.Lasting(h);
                }
            }
        }

        /// <summary>null = there is none; FormatException = nobody knows who wrote it.</summary>
        static Dictionary<string, object> Read(string id)
        {
            try
            {
                Dictionary<string, object> o = Signature.Open(Kind, File.ReadAllText(FileOf(id), new UTF8Encoding(false)));
                if (Json.Str(o, "id") != id) throw new FormatException("numer innej rzeczy");
                return o;
            }
            catch (FileNotFoundException) { return null; }
            catch (DirectoryNotFoundException) { return null; }
        }

        /// <summary>
        /// The same thing after a change of this program, `stamp` = as it is now. All else is as the seal that `Broken` found whole
        /// says: whatever were read from the entry again could be somebody else's by now.
        /// </summary>
        public static void Renew(QuarantineEntry e, string stamp)
        {
            QuarantinePoints.At("seal.write");
            Save(Checked(e).Set("stamp", stamp), e.Id, true);
        }

        /// <summary>It was on its way back and could not be looked at there, so nobody will ever know. Again only from the seal that was whole.</summary>
        public static void Doubt(QuarantineEntry e)
        {
            Save(Checked(e).Set("stamp", Json.Str(e.Seal, "stamp")).Set("doubt", true), e.Id, true);
        }

        static JObj Checked(QuarantineEntry e)
        {
            return new JObj().Set("id", e.Id).Set("meta", Json.Str(e.Seal, "meta")).Set("log", Json.Str(e.Seal, "log"));
        }

        /// <summary>
        /// null = nobody has touched the thing or its description since, and `e.Seal` says so; otherwise why it does not go back.
        /// `now` = as it is, `log` = that of its disk now.
        /// </summary>
        public static string Broken(QuarantineEntry e, QuarantineContent now, string log)
        {
            Dictionary<string, object> o;
            try { o = Read(e.Id); }
            catch (FormatException x)
            {
                Log.Warn("pieczęć " + e.Id + ": " + x.Message);
                return "Zapis o tym, jaka ta rzecz trafiła do kwarantanny, jest uszkodzony albo nie zrobił go ten program," + End;
            }
            if (o == null) return (e.Meta.NoLog ? "Gdy ta rzecz trafiła do kwarantanny, Windows nie zapisywał zmian w plikach na tym dysku," : "Nie ma zapisu, jaka ta rzecz trafiła do kwarantanny,") + End;
            string stamp = Json.Str(o, "stamp");
            if (stamp == null) return "Przy przenoszeniu tej rzeczy program nie zdążył potwierdzić, że nikt jej nie ruszył," + End;
            if (o.ContainsKey("doubt")) return "Przy poprzednim przywracaniu nie udało się sprawdzić, czy to nadal ta sama rzecz," + End;
            if (log == null || log != Json.Str(o, "log")) return "Windows na jakiś czas przestał zapisywać zmiany w plikach na tym dysku i nie wiadomo, czy ktoś nie ruszył tej rzeczy," + End;
            bool described = Json.Str(o, "meta") == e.MetaHash;
            if (described && stamp == now.Seal)
            {
                e.Seal = o;
                return null;
            }
            if (e.State == QuarantineState.PartlyPurged) return "Część tej rzeczy jest już trwale usunięta," + End;
            return described && (e.Meta.Shared || now.Shared) ? "Pliki tej rzeczy mają albo miały też inne nazwy. Od przeniesienia coś się zmieniło i nie wiadomo, czy tutaj, czy pod tamtą nazwą," + End : Touched;
        }

        /// <summary>The program ended between the coming of the thing and its seal.</summary>
        public static bool Unfinished(string id)
        {
            try
            {
                Dictionary<string, object> o = Read(id);
                return o != null && Json.Str(o, "stamp") == null;
            }
            catch (FormatException) { return true; }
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
