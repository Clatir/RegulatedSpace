// walk.start, walk.write and walk.cancel: the scan of a disk that has no file table the service could read – a network letter of this
// account, or an internal disk that is not NTFS. It runs here, because a process with raised rights sees no network letters.
using System;
using System.IO;
using System.Threading;
using RegulatedSpace.Walk;

namespace RegulatedSpace
{
    public static class WalkCommand
    {
        /// <summary>Nearly all of the time a folder on a server takes is the way there and back; a disk of this computer answers at once.</summary>
        const int NetworkThreads = 32, DiskThreads = 4;
        const int AtOnce = 3;
        const int RetryMs = 2000;
        const long EveryMs = 200;

        static readonly object Gate = new object();
        sealed class Walk
        {
            public string Letter;
            public volatile bool Cancelled;
            /// <summary>The result goes to the disk of Windows, whose own scan may be counting its files: the window says when.</summary>
            public readonly ManualResetEvent Write = new ManualResetEvent(false);
        }
        /// <summary>By the number of the scan.</summary>
        static readonly System.Collections.Generic.Dictionary<string, Walk> Running = new System.Collections.Generic.Dictionary<string, Walk>();
        static readonly System.Collections.Generic.List<string> CalledOff = new System.Collections.Generic.List<string>();

        public static void Start(long id, string path, string output, string scanId)
        {
            if (string.IsNullOrEmpty(scanId) || scanId.Length > 64) throw new Refusal(Codes.Argument, "Brakuje numeru skanu.");
            if (path == null || path.Length != 3 || !Volumes.Letter(path.Substring(0, 1)) || path.Substring(1) != ":\\") throw new Refusal(Codes.Argument, "Dysk trzeba podać jako literę, na przykład „N:\\”.");
            if (output == null || !Path.IsPathRooted(output) || !output.EndsWith(".rss", StringComparison.OrdinalIgnoreCase)) throw new Refusal(Codes.Argument, "Brak miejsca na wynik skanu.");
            string letter = path.Substring(0, 1);
            int type = Native.GetDriveType(path);
            bool network = type == Native.DRIVE_REMOTE;
            if (!network && (type != Native.DRIVE_FIXED || Volumes.Pluggable(letter))) throw new Refusal(Codes.Refused, "Dysk " + letter + ": nie jest dyskiem sieciowym ani wewnętrznym.");
            VolumeFacts v = Volumes.Read(path);
            if (v == null) throw new Refusal(Codes.Failed, "Dysk " + letter + ": nie odpowiada.");
            WalkFacts f = new WalkFacts();
            f.Letter = letter;
            f.Path = path;
            f.Label = v.Label;
            f.Fs = v.Fs;
            f.Serial = v.Serial;
            f.Kind = network ? "network" : "internal";
            f.Marks = network && Volumes.MarksLinks(path);
            f.ClusterBytes = v.ClusterBytes;
            f.TotalBytes = v.TotalBytes;
            f.UsedBefore = v.UsedBytes;
            f.StartedAtMs = Tickets.NowMs();
            f.System = string.Equals(letter + ":", Places.SystemDrive, StringComparison.OrdinalIgnoreCase);
            // Another computer decides about its own dates.
            f.LastAccess = network ? -1 : Volumes.LastAccess();
            Walk walk = new Walk();
            lock (Gate)
            {
                if (CalledOff.Remove(scanId)) throw new Refusal(Codes.Missing, "Skan został odwołany, zanim ruszył.");
                if (Running.ContainsKey(scanId)) throw new Refusal(Codes.Argument, "Ten numer skanu jest już zajęty.");
                foreach (Walk w in Running.Values) if (w.Letter == letter) throw new Refusal(Codes.Busy, "Skan tego dysku już trwa.");
                if (Running.Count >= AtOnce) throw new Refusal(Codes.Busy, "Trwa już kilka skanów. Poczekaj, aż któryś się skończy.");
                walk.Letter = letter;
                Running[scanId] = walk;
            }
            AgentProgram.Send(Lines.Ok(id).Set("scanId", scanId));
            Thread t = new Thread(delegate() { Run(scanId, walk, f, network, output); });
            t.IsBackground = true;
            t.Start();
        }

        public static void Cancel(string scanId)
        {
            lock (Gate)
            {
                Walk walk;
                if (scanId != null && Running.TryGetValue(scanId, out walk)) walk.Cancelled = true;
                // Its disk may still be waking up.
                else if (CalledOff.Count < 1000) CalledOff.Add(scanId ?? "");
            }
        }

        public static void Write(string scanId)
        {
            Walk walk;
            lock (Gate) if (scanId == null || !Running.TryGetValue(scanId, out walk)) throw new Refusal(Codes.Missing, "Ten skan już się nie toczy.");
            walk.Write.Set();
        }

        static void Run(string scanId, Walk walk, WalkFacts f, bool network, string output)
        {
            JObj end = new JObj();
            bool done = false;
            try
            {
                long saidAt = 0;
                string said = null;
                Action<string, long, long> report = delegate(string phase, long ready, long total)
                {
                    long now = Tickets.NowMs();
                    if (phase == said && now >= saidAt && now - saidAt < EveryMs) return;
                    said = phase;
                    saidAt = now;
                    AgentProgram.Send(new JObj().Set("type", "scan.progress").Set("scanId", scanId).Set("phase", phase).Set("done", ready).Set("total", total));
                };
                Func<WalkAfter> after = delegate()
                {
                    VolumeFacts v = Volumes.Read(f.Path);
                    WalkAfter a = new WalkAfter();
                    a.FinishedAtMs = Tickets.NowMs();
                    a.UsedAfter = v == null ? f.UsedBefore : v.UsedBytes;
                    a.FreeAfter = v == null ? f.TotalBytes - f.UsedBefore : v.FreeBytes;
                    return a;
                };
                Action listed = delegate()
                {
                    report("waiting", 0, 0);
                    while (!walk.Write.WaitOne(200)) if (walk.Cancelled) throw new WalkCancelled();
                    report("write", 0, 0);
                };
                using (FileStream s = new FileStream(output, FileMode.CreateNew, FileAccess.Write, FileShare.None, 1 << 20))
                    WalkScan.Run(new FolderReader(f.Fs), f, after, s, report, delegate() { return walk.Cancelled; }, network ? NetworkThreads : DiskThreads, RetryMs, listed);
                end.Set("type", "scan.done").Set("scanId", scanId).Set("file", output);
                done = true;
            }
            catch (WalkCancelled) { end.Set("type", "scan.cancelled").Set("scanId", scanId); }
            catch (Exception e) { end.Set("type", "scan.failed").Set("scanId", scanId).Set("code", Codes.Failed).Set("error", "Skan dysku " + f.Letter + ": nie udał się: " + e.Message); }
            if (!done)
            {
                try { File.Delete(output); }
                catch (IOException) { }
                catch (UnauthorizedAccessException) { }
            }
            lock (Gate) Running.Remove(scanId);
            AgentProgram.Send(end);
        }
    }
}
