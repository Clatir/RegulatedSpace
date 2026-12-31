// How far a removal for good has come, and the wish of the person to end it: three small files beside the ticket
// (docs/kontrakty.md 6). rs-admin has no other way to talk: it is started by Windows, with other rights than the window.
using System;
using System.Collections.Generic;
using System.IO;
using System.Text;
using System.Threading;

namespace RegulatedSpace
{
    /// <summary>The side of rs-admin.</summary>
    public sealed class PurgeSteps : IDisposable
    {
        /// <summary>The endings: how far it is (there as long as rs-admin works), the wish to end, and how it ended.</summary>
        public const string Going = ".progress", Ending = ".stop", Ended = ".result";
        /// <summary>Why something is still there after the person has ended the removal.</summary>
        public const string StoppedWhy = "usuwanie zostało przerwane";
        public const string Waits = "kolejka", Counts = "sprawdzanie", Removes = "usuwanie";
        const int EveryMs = 300;
        /// <summary>Every state is written over the last one, so each has the same length.</summary>
        public const int Room = 512;

        readonly string place, client;
        readonly FileStream file;
        readonly Thread thread;
        readonly ManualResetEvent end = new ManualResetEvent(false);
        volatile string what = Waits;
        int things, ofThings;
        long files, ofFiles;
        volatile bool stopped;

        public PurgeSteps(Ticket t)
        {
            place = Places.Tickets + "\\" + t.Id;
            client = Json.Str(t.Body, QuarantineConsent.Client);
            ofFiles = Json.Long(t.Body, "files", 0);
            // Without it the removal goes on, and nobody sees how far it is.
            try { file = new FileStream(place + Going, FileMode.Create, FileAccess.Write, FileShare.Read, 1, FileOptions.DeleteOnClose); }
            catch (IOException e) { Log.Warn("postęp usuwania: " + e.Message); }
            catch (UnauthorizedAccessException e) { Log.Warn("postęp usuwania: " + e.Message); }
            Write();
            thread = new Thread(Tell);
            thread.IsBackground = true;
            thread.Start();
        }

        /// <summary>The person has asked to end it: what has not gone yet stays.</summary>
        public bool Stopped { get { return stopped; } }

        public void Phase(string now, int count)
        {
            Interlocked.Exchange(ref things, 0);
            Interlocked.Exchange(ref ofThings, count);
            what = now;
        }

        public void Thing() { Interlocked.Increment(ref things); }
        public void File_() { Interlocked.Increment(ref files); }

        void Tell()
        {
            while (!end.WaitOne(EveryMs))
            {
                if (!stopped && File.Exists(place + Ending)) stopped = true;
                Write();
            }
        }

        void Write()
        {
            if (file == null) return;
            string text = Json.Write(new JObj().Set(QuarantineConsent.Client, client).Set("what", what).Set("things", (long)things).Set("ofThings", (long)ofThings)
                .Set("files", Interlocked.Read(ref files)).Set("ofFiles", ofFiles));
            byte[] b = new UTF8Encoding(false).GetBytes(text.PadRight(Room));
            try
            {
                file.Position = 0;
                file.Write(b, 0, b.Length);
                file.Flush();
            }
            catch (IOException e) { Log.Warn("postęp usuwania: " + e.Message); }
        }

        public void Dispose()
        {
            end.Set();
            thread.Join();
            if (file != null)
                try { file.Dispose(); }
                catch (IOException) { }
            try { File.Delete(place + Ending); }
            catch (IOException) { }
            catch (UnauthorizedAccessException) { }
            end.Dispose();
        }

        // ------------------------------------------------------------ the side of the service

        /// <summary>null = there is no such file, or it is being written this very moment.</summary>
        static Dictionary<string, object> Read(string path, int most)
        {
            try
            {
                using (FileStream f = new FileStream(path, FileMode.Open, FileAccess.Read, FileShare.ReadWrite | FileShare.Delete))
                {
                    if (f.Length > most) return null;
                    byte[] b = new byte[(int)f.Length];
                    int got = 0;
                    for (int n; got < b.Length && (n = f.Read(b, got, b.Length - got)) > 0; ) got += n;
                    return Json.ParseObject(new UTF8Encoding(false, true).GetString(b, 0, got).Trim());
                }
            }
            catch (FormatException) { return null; }
            catch (DecoderFallbackException) { return null; }
            catch (IOException) { return null; }
            catch (UnauthorizedAccessException) { return null; }
        }

        /// <summary>How far it is; null = it does not work now, or not for this account.</summary>
        public static Dictionary<string, object> Now(string ticket, string client) { return Mine(Read(Places.Tickets + "\\" + ticket + Going, Room), client); }

        /// <summary>How it ended; null = it has not, or not for this account.</summary>
        public static Dictionary<string, object> Result(string ticket, string client)
        {
            const int most = 256 * 1024 * 1024;
            return Mine(Read(Places.Tickets + "\\" + ticket + Ended, most), client);
        }

        static Dictionary<string, object> Mine(Dictionary<string, object> o, string client)
        {
            return o != null && client != null && Json.Str(o, QuarantineConsent.Client) == client ? o : null;
        }

        /// <summary>false = nothing works on this ticket for this account.</summary>
        public static bool Stop(string ticket, string client)
        {
            const int attempts = 5, waitMs = 20;
            // Its first moment, or the middle of a write: once more, or the wish would be lost.
            for (int i = 1; Now(ticket, client) == null; i++)
            {
                if (i == attempts) return false;
                Thread.Sleep(waitMs);
            }
            using (new FileStream(Places.Tickets + "\\" + ticket + Ending, FileMode.OpenOrCreate, FileAccess.Write, FileShare.ReadWrite | FileShare.Delete)) { }
            return true;
        }
    }
}
