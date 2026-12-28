// The scans of the service: one at a time, each with a file of its own in `scans`. A result nobody asked to keep does not
// stay: it goes with scan.release, with the end of the service, or when newer ones push it out.
using System;
using System.Collections.Generic;
using System.IO;
using System.Threading;
using RegulatedSpace.Ntfs;

namespace RegulatedSpace
{
    public sealed class Scan : IScanProgress
    {
        const long EveryMs = 200;
        /// <summary>What has to stay free on the disk of Windows beside the result.</summary>
        const long SpareBytes = 16L << 20;

        public readonly string Id = Guid.NewGuid().ToString("N");
        public readonly Client Client;
        public readonly VolumeFacts Volume;
        volatile bool cancelled;
        string phase;
        long saidAt;

        public Scan(Client client, VolumeFacts volume)
        {
            Client = client;
            Volume = volume;
        }

        public string File { get { return PathOf(Id); } }
        public static string PathOf(string id) { return Places.Scans + "\\" + id + ".rss"; }
        public bool Cancelled { get { return cancelled; } }
        public void Cancel() { cancelled = true; }

        /// <summary>The disk that is being cleaned up is often the one with no room for the result: said before writing, in a sentence.</summary>
        public void Writing(long bytes)
        {
            ulong available, total, free;
            if (!Native.GetDiskFreeSpaceEx(Places.Scans, out available, out total, out free)) return;
            if (available >= (ulong)(bytes + SpareBytes)) return;
            throw new NtfsException("Na dysku " + Places.Scans.Substring(0, 2) + " brakuje miejsca na wynik skanu: potrzeba " + Megabytes(bytes + SpareBytes + (1 << 20) - 1) + ", a wolne jest " + Megabytes((long)available) + ". Zwolnij trochę miejsca, na przykład opróżnij Kosz, i skanuj jeszcze raz.");
        }

        static string Megabytes(long bytes) { return (bytes >> 20).ToString(System.Globalization.CultureInfo.InvariantCulture) + " MB"; }

        public void Report(string phase, long done, long total)
        {
            long now = Tickets.NowMs();
            if (phase == this.phase && now >= saidAt && now - saidAt < EveryMs) return;
            this.phase = phase;
            saidAt = now;
            Client.Send(new JObj().Set("type", "scan.progress").Set("scanId", Id).Set("phase", phase).Set("done", done).Set("total", total));
        }
    }

    public sealed class Scans
    {
        const int KeptResults = 4;

        readonly object gate = new object();
        readonly List<string> results = new List<string>();
        Scan running;
        Thread thread;

        public bool Busy { get { lock (gate) return running != null; } }
        public bool BusyFor(Client c) { lock (gate) return running != null && running.Client == c; }

        /// <summary>The files of a previous run of the service: their readers are gone.</summary>
        public static void Clean()
        {
            foreach (string f in Directory.GetFiles(Places.Scans, "*.rss"))
            {
                if (Tickets.ValidId(Path.GetFileNameWithoutExtension(f))) Drop(f);
            }
        }

        static bool Drop(string file)
        {
            try { File.Delete(file); return true; }
            catch (IOException e) { Log.Warn("wynik skanu zostaje: " + e.Message); }
            catch (UnauthorizedAccessException e) { Log.Warn("wynik skanu zostaje: " + e.Message); }
            return false;
        }

        /// <summary>Takes the one place for a scan; the scan itself begins with Begin, after the client has its answer.</summary>
        public Scan Reserve(Client client, VolumeFacts volume)
        {
            lock (gate)
            {
                if (running != null) throw new Refusal(Codes.Busy, "Skan już trwa.");
                while (results.Count >= KeptResults)
                {
                    // Still being read: the result stays on the list, so that there are never more of them than the list says.
                    if (!Drop(Scan.PathOf(results[0]))) throw new Refusal(Codes.Busy, "Poprzedni wynik skanu jest jeszcze czytany.");
                    results.RemoveAt(0);
                }
                running = new Scan(client, volume);
                return running;
            }
        }

        public void Begin(Scan scan)
        {
            // The client may have gone between the reservation and now; its ClientGone was then too early.
            if (scan.Client.Closed) scan.Cancel();
            Thread t = new Thread(delegate() { Run(scan); }, 16 * 1024 * 1024);
            t.IsBackground = true;
            lock (gate) thread = t;
            t.Start();
        }

        void Run(Scan scan)
        {
            JObj end;
            bool keep = false;
            try
            {
                ScanFacts facts = new ScanFacts();
                facts.Letter = scan.Volume.Letter;
                facts.Path = scan.Volume.Root;
                facts.Label = scan.Volume.Label;
                facts.Serial = scan.Volume.Serial;
                facts.Kind = "internal";
                facts.System = scan.Volume.System;
                facts.LastAccess = Volumes.LastAccess();
                facts.StartedAtMs = Tickets.NowMs();
                facts.UsedBefore = scan.Volume.UsedBytes;
                using (VolumeSource source = new VolumeSource(scan.Volume))
                using (FileStream output = new FileStream(scan.File, FileMode.CreateNew, FileAccess.ReadWrite, FileShare.None, 1024 * 1024))
                    NtfsScan.Run(source, facts, delegate() { return After(scan.Volume); }, output, scan);
                keep = !scan.Cancelled;
                end = keep ? new JObj().Set("type", "scan.done").Set("scanId", scan.Id).Set("file", scan.File) : Cancelled(scan);
            }
            catch (Exception e)
            {
                keep = false;
                if (scan.Cancelled) end = Cancelled(scan);
                else
                {
                    Log.Error("skan " + scan.Volume.Letter + ": " + e);
                    end = new JObj().Set("type", "scan.failed").Set("scanId", scan.Id).Set("code", Codes.Failed).Set("error", "Skan dysku " + scan.Volume.Letter + ": nie udał się. " + e.Message);
                }
            }
            if (!keep && File.Exists(scan.File)) Drop(scan.File);
            lock (gate)
            {
                running = null;
                if (keep) results.Add(scan.Id);
            }
            scan.Client.Send(end);
        }

        static JObj Cancelled(Scan scan) { return new JObj().Set("type", "scan.cancelled").Set("scanId", scan.Id); }

        static WindowsAfter After(VolumeFacts volume)
        {
            ulong available, total, free;
            if (!Native.GetDiskFreeSpaceEx(volume.Root, out available, out total, out free)) throw new System.ComponentModel.Win32Exception();
            WindowsAfter a = new WindowsAfter();
            a.FreeAfter = (long)free;
            a.UsedAfter = (long)(total - free);
            a.Reserved = Volumes.Reserved(volume.Letter);
            return a;
        }

        public void Cancel(string id)
        {
            lock (gate)
            {
                if (running == null || running.Id != id) throw new Refusal(Codes.Missing, "Ten skan już się nie toczy.");
                running.Cancel();
            }
        }

        /// <summary>Only a result this service has made; the name of the file is never taken from the command.</summary>
        public void Release(string id)
        {
            lock (gate)
            {
                int at = results.IndexOf(id);
                if (at < 0) throw new Refusal(Codes.Missing, "Nie ma takiego wyniku skanu.");
                if (!Drop(Scan.PathOf(results[at]))) throw new Refusal(Codes.Busy, "Wynik skanu jest jeszcze czytany.");
                results.RemoveAt(at);
            }
        }

        /// <summary>Nobody waits for the scan of a client that is gone.</summary>
        public void ClientGone(Client c)
        {
            lock (gate) if (running != null && running.Client == c) running.Cancel();
        }

        public void Dispose()
        {
            Thread t;
            lock (gate)
            {
                if (running != null) running.Cancel();
                t = thread;
            }
            if (t != null) t.Join(10000);
        }
    }
}
