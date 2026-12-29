// The scans of the service: a few disks at once, each with a file of its own in `scans`. A result nobody asked to keep does
// not stay: it goes with scan.release, with the end of the service, or when newer ones push it out.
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
        readonly SemaphoreSlim quiet;
        volatile bool cancelled;
        bool holds;
        string phase;
        long saidAt;

        public Scan(Client client, VolumeFacts volume, SemaphoreSlim quiet)
        {
            Client = client;
            Volume = volume;
            this.quiet = quiet;
        }

        /// <summary>
        /// The results are written to the disk of Windows, and hundreds of megabytes written while that disk is being read would
        /// be a part of it that no file explains. So its scan and the writing of the others never overlap.
        /// </summary>
        public void Quiet()
        {
            if (holds) return;
            if (!quiet.Wait(0))
            {
                Report("waiting", 0, 0);
                while (!quiet.Wait(200)) if (cancelled) throw new OperationCanceledException();
            }
            holds = true;
        }

        public void Leave()
        {
            if (holds) quiet.Release();
            holds = false;
        }

        public string File { get { return PathOf(Id); } }
        public static string PathOf(string id) { return Places.Scans + "\\" + id + ".rss"; }
        public bool Cancelled { get { return cancelled; } }
        public void Cancel() { cancelled = true; }

        /// <summary>The disk that is being cleaned up is often the one with no room for the result: said before writing, in a sentence.</summary>
        public void Writing(long bytes)
        {
            Quiet();
            ulong available, total, free;
            if (!Native.GetDiskFreeSpaceEx(Places.Scans, out available, out total, out free)) return;
            if (available >= (ulong)(bytes + SpareBytes)) return;
            throw new NtfsException("Na dysku " + Places.Scans.Substring(0, 2) + " brakuje miejsca na wynik skanu: potrzeba " + Megabytes(bytes + SpareBytes + (1 << 20) - 1) + ", a wolne jest " + Megabytes((long)available) + ". Zwolnij trochę miejsca, na przykład opróżnij Kosz, i skanuj jeszcze raz.");
        }

        static string Megabytes(long bytes) { return (bytes >> 20).ToString(System.Globalization.CultureInfo.InvariantCulture) + " MB"; }

        public void Report(string phase, long done, long total)
        {
            long now = Tickets.NowMs();
            // The end of a phase is always said: otherwise a quick one stops in the window before it is full.
            bool end = total > 0 && done >= total;
            if (!end && phase == this.phase && now >= saidAt && now - saidAt < EveryMs) return;
            this.phase = phase;
            saidAt = now;
            Client.Send(new JObj().Set("type", "scan.progress").Set("scanId", Id).Set("phase", phase).Set("done", done).Set("total", total));
        }
    }

    public sealed class Scans
    {
        /// <summary>Each holds the whole list of files of its disk in memory.</summary>
        const int AtOnce = 3;
        const int KeptResults = 4;

        readonly object gate = new object();
        readonly SemaphoreSlim quiet = new SemaphoreSlim(1, 1);
        readonly List<string> results = new List<string>();
        readonly List<Scan> running = new List<Scan>();
        readonly List<Thread> threads = new List<Thread>();

        public bool Busy { get { lock (gate) return running.Count > 0; } }
        public bool BusyFor(Client c) { lock (gate) return running.Exists(delegate(Scan s) { return s.Client == c; }); }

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

        /// <summary>Takes a place for a scan; the scan itself begins with Begin, after the client has its answer.</summary>
        public Scan Reserve(Client client, VolumeFacts volume)
        {
            lock (gate)
            {
                if (running.Exists(delegate(Scan s) { return s.Volume.Letter == volume.Letter; })) throw new Refusal(Codes.Busy, "Skan tego dysku już trwa.");
                if (running.Count >= AtOnce) throw new Refusal(Codes.Busy, "Trwają już " + AtOnce.ToString(System.Globalization.CultureInfo.InvariantCulture) + " skany.");
                // Those under way leave a result each.
                while (results.Count > 0 && results.Count + running.Count >= KeptResults)
                {
                    // Still being read: the result stays on the list, so that there are never more of them than the list says.
                    if (!Drop(Scan.PathOf(results[0]))) throw new Refusal(Codes.Busy, "Poprzedni wynik skanu jest jeszcze czytany.");
                    results.RemoveAt(0);
                }
                Scan scan = new Scan(client, volume, quiet);
                running.Add(scan);
                return scan;
            }
        }

        public void Begin(Scan scan)
        {
            // The client may have gone between the reservation and now; its ClientGone was then too early.
            if (scan.Client.Closed) scan.Cancel();
            Thread t = new Thread(delegate() { Run(scan); }, 16 * 1024 * 1024);
            t.IsBackground = true;
            lock (gate) threads.Add(t);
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
                if (scan.Volume.System) scan.Quiet();
                facts.StartedAtMs = Tickets.NowMs();
                facts.UsedBefore = Used(scan.Volume);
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
            scan.Leave();
            lock (gate)
            {
                running.Remove(scan);
                threads.Remove(Thread.CurrentThread);
                if (keep) results.Add(scan.Id);
            }
            scan.Client.Send(end);
        }

        static JObj Cancelled(Scan scan) { return new JObj().Set("type", "scan.cancelled").Set("scanId", scan.Id); }

        /// <summary>As of now: the scan may have waited for its turn since the disk was looked at.</summary>
        static long Used(VolumeFacts volume)
        {
            ulong available, total, free;
            return Native.GetDiskFreeSpaceEx(volume.Root, out available, out total, out free) ? (long)(total - free) : volume.UsedBytes;
        }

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
                Scan scan = running.Find(delegate(Scan s) { return s.Id == id; });
                if (scan == null) throw new Refusal(Codes.Missing, "Ten skan już się nie toczy.");
                scan.Cancel();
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
            lock (gate) foreach (Scan s in running) if (s.Client == c) s.Cancel();
        }

        public void Dispose()
        {
            Thread[] all;
            lock (gate)
            {
                foreach (Scan s in running) s.Cancel();
                all = threads.ToArray();
            }
            // Together no longer than one: Windows waits for the service only so long.
            DateTime end = DateTime.UtcNow.AddSeconds(10);
            foreach (Thread t in all) t.Join(Math.Max(0, (int)(end - DateTime.UtcNow).TotalMilliseconds));
        }
    }
}
