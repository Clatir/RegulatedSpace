// The quarantine on a network disk (docs/kontrakty.md 10): `$RegulatedSpace.Quarantine.siec\<guid>\item` with `meta.json` beside
// it, on the share itself. A thing gets there and back by a change of its name alone, nothing is ever copied. What the
// folders hold says everything, so a cut-off at any moment is read the same way: with „item” the thing is in the quarantine,
// a description alone is a move that did not happen, or one that is over.
using System;
using System.Collections.Generic;
using System.IO;
using System.Text;
using Microsoft.Win32.SafeHandles;
using RegulatedSpace.Walk;

namespace RegulatedSpace.Files
{
    /// <summary>One entry of the quarantine: its folder, held where it is, and what lies in it.</summary>
    sealed class NetHeld : IDisposable
    {
        public readonly string Id, Folder;
        /// <summary>null = there is none, or it is not one the agent has written; then `Why` says what is wrong.</summary>
        public readonly NetMeta Meta;
        public readonly string Why;
        /// <summary>The thing is here; its removal has begun; a description this account began to write.</summary>
        public readonly bool Item, Purging, Draft;
        /// <summary>Nothing at all lies here, or nothing but the above.</summary>
        public readonly bool Empty, Plain;
        public readonly FolderEntry Thing;
        /// <summary>The same number on two disks is one folder seen twice when this is the same too, and otherwise a copy.</summary>
        public readonly string Mark;
        /// <summary>Where its folder lies.</summary>
        public readonly FolderPlace Place;
        /// <summary>It says that it lies in the quarantine, where the agent has made it: then the server's words about places are true.</summary>
        public readonly bool Proven;
        /// <summary>It is a link the server follows, so what is in it is somebody else's. Not where the numbers are made up: there every entry would seem to be one.</summary>
        public readonly bool Elsewhere;
        readonly SafeFileHandle handle;

        /// <summary>Descriptions read before, by the folder, the date and the size: a list asks for all of them again and again.</summary>
        static readonly Dictionary<string, NetMeta> Read_ = new Dictionary<string, NetMeta>();

        /// <summary>`store` = the way to the quarantine, held by the caller. `quick` = a description that looks unchanged is not read again.</summary>
        public NetHeld(NetDisk disk, NetWay store, string id, string owner, bool quick)
        {
            Id = id;
            Folder = store.Folder + "\\" + id;
            handle = NetFile.Hold(Folder, Folder);
            bool passed = false;
            try
            {
                Mark = NetFile.MarkOf(handle, Folder);
                List<FolderEntry> all = disk.List(Folder, Folder, out Place);
                bool? inside = disk.Inside(Folder, Place, store.Place);
                Proven = inside == true;
                FolderEntry plain = new FolderEntry();
                plain.Attributes = Native.ATTR_DIRECTORY;
                Elsewhere = inside == false && disk.Linked(plain, Folder, Place, store.Place);
                Empty = all.Count == 0;
                Plain = true;
                string described = null, key = null;
                foreach (FolderEntry e in all)
                    switch (e.Name)
                    {
                        case NetMeta.Item: Item = true; Thing = e; break;
                        case NetMeta.Purging: Purging = true; break;
                        case NetMeta.Marked:
                        case NetMeta.File:
                            Purging |= e.Name == NetMeta.Marked;
                            if (described == NetMeta.File) break;
                            described = e.Name;
                            key = Folder + "|" + e.Modified + "|" + e.Size + "|" + e.FileId;
                            break;
                        default:
                            if (e.Name == NetMeta.Draft(owner)) Draft = true;
                            else Plain = false;
                            break;
                    }
                if (described != null)
                {
                    lock (Read_) if (quick) Read_.TryGetValue(key, out Meta);
                    if (Meta == null) Meta = Description(Folder, described, out Why);
                    if (Meta != null) lock (Read_)
                    {
                        if (Read_.Count > 20000) Read_.Clear();
                        Read_[key] = Meta;
                    }
                }
                passed = true;
            }
            finally { if (!passed) handle.Dispose(); }
        }

        static NetMeta Description(string folder, string name, out string why)
        {
            why = null;
            try
            {
                byte[] b = NetFile.Read(folder + "\\" + name, NetMeta.MostText, folder);
                if (b != null) return NetMeta.Parse(new UTF8Encoding(false, true).GetString(b));
                why = "brak opisu";
            }
            catch (FormatException e) { why = e.Message; }
            catch (DecoderFallbackException e) { why = e.Message; }
            return null;
        }

        /// <summary>
        /// Takes away what the agent wrote here, once the thing is gone; the description last, because without it nobody knows whose
        /// the rest is. False = somebody holds it open: a move that is under way, here or on another computer.
        /// </summary>
        public bool Clear(string owner)
        {
            foreach (string name in new[] { NetMeta.Purging, NetMeta.Marked, NetMeta.File, NetMeta.Draft(owner) })
            {
                int error;
                using (SafeFileHandle h = NetFile.Try(Folder + "\\" + name, Native.DELETE | Native.FILE_READ_ATTRIBUTES | Native.FILE_WRITE_ATTRIBUTES, 0, out error))
                {
                    if (h == null && NetFile.NotThere(error)) continue;
                    if (h == null || NetFile.Exists(Folder + "\\" + NetMeta.Item) != false) return false;
                    if (NetFile.Remove(h, NetFile.Info(h, Folder).FileAttributes) != 0) return false;
                }
                QuarantinePoints.At(name == NetMeta.Purging || name == NetMeta.Marked ? "net.clear.purge" : name == NetMeta.File ? "net.clear.meta" : "net.clear.draft");
            }
            return true;
        }

        /// <summary>
        /// Writes down that from now on some of it may be missing: an empty file, or on a server that is full another name of the
        /// description. True = the latter.
        /// </summary>
        public bool Begin()
        {
            int error, other;
            // Thrown only for a test: a disk that is full to the last place cannot be had there.
            try
            {
                QuarantinePoints.At("net.purge.mark");
                error = NetFile.Touch(Folder + "\\" + NetMeta.Purging);
            }
            catch (IOException) { error = NetFile.DiskFull; }
            if (error == 0) return false;
            if (FolderReader.Gone(error)) throw NetFile.Problem(error, Folder);
            using (SafeFileHandle h = NetFile.Try(Folder + "\\" + NetMeta.File, Native.DELETE | Native.FILE_READ_ATTRIBUTES, Native.SHARE_ALL, out other))
            {
                if (h != null) other = NetFile.Rename(h, Folder + "\\" + NetMeta.Marked);
                if (h != null && other == 0) return true;
            }
            if (FolderReader.Gone(other)) throw NetFile.Problem(other, Folder);
            throw NetFile.Full(error) ? new Refusal(Codes.Failed, "Dysk sieciowy jest pełny i serwer nie pozwala nawet zaznaczyć, że usuwanie się zaczyna, więc nic nie zostało usunięte. Zwolnij na nim trochę miejsca i spróbuj jeszcze raz.") : NetFile.Problem(error, Folder);
        }

        /// <summary>Nothing of it went after all. Left behind, the mark only makes the list count the thing each time.</summary>
        public static void Unmark(string folder, bool renamed)
        {
            if (!renamed) { NetFile.RemoveFile(folder + "\\" + NetMeta.Purging); return; }
            int error;
            using (SafeFileHandle h = NetFile.Try(folder + "\\" + NetMeta.Marked, Native.DELETE | Native.FILE_READ_ATTRIBUTES, Native.SHARE_ALL, out error)) if (h != null) NetFile.Rename(h, folder + "\\" + NetMeta.File);
        }

        /// <summary>Its folder for NetRemoval, for as long as this is held.</summary>
        public INetOpen Open(NetDisk disk) { return NetFile.Held(disk, handle, Folder); }

        public void Dispose() { handle.Dispose(); }
    }

    /// <summary>A new entry with its description, ready for the thing itself.</summary>
    sealed class NetRoom : IDisposable
    {
        public readonly string Folder, Item;
        readonly string store, owner;
        readonly NetWay root;
        SafeFileHandle storeHeld, folderHeld, meta;

        public NetRoom(NetDisk disk, string id, NetMeta description)
        {
            owner = description.Owner;
            root = new NetWay(disk, "", false);
            store = root.Folder + "\\" + NetKept.FolderName;
            Folder = store + "\\" + id;
            Item = Folder + "\\" + NetMeta.Item;
            bool passed = false;
            try
            {
                if (NetFile.MakeFolder(store, store)) NetFile.Hide(store);
                QuarantinePoints.At("net.put.store");
                storeHeld = NetFile.Hold(store, store);
                // A quarantine that is elsewhere would take the thing there.
                if (disk.Inside(store, disk.PlaceOf(storeHeld, store), root.Place) == false) using (NetStore.Open(disk)) { }
                if (!NetFile.MakeFolder(Folder, Folder)) throw new Refusal(Codes.Failed, "Nie udało się założyć miejsca w kwarantannie na tym dysku.");
                QuarantinePoints.At("net.put.folder");
                folderHeld = NetFile.Hold(Folder, Folder);
                // Under the last name only when it is whole and on the disk.
                meta = NetFile.Write(Folder + "\\" + NetMeta.Draft(owner), Encoding.UTF8.GetBytes(description.ToJson()), Folder);
                QuarantinePoints.At("net.put.draft");
                int error = NetFile.Rename(meta, Folder + "\\" + NetMeta.File);
                if (error != 0) throw NetFile.Problem(error, Folder);
                QuarantinePoints.At("net.put.meta");
                passed = true;
            }
            finally { if (!passed) Undo(); }
        }

        /// <summary>The thing did not come in. What cannot be taken away now goes with the next list.</summary>
        public void Undo()
        {
            if (meta != null)
            {
                NetFile.Remove(meta, 0);
                meta.Dispose();
                meta = null;
            }
            // What was never opened as a real folder may be a link of somebody, and that is not ours to remove.
            bool ours = storeHeld != null, made = folderHeld != null;
            Close();
            if (made) NetFile.RemoveFolder(Folder);
            if (ours) NetFile.RemoveFolder(store);
        }

        void Close()
        {
            foreach (SafeFileHandle h in new[] { meta, folderHeld, storeHeld }) if (h != null) h.Dispose();
            meta = folderHeld = storeHeld = null;
            root.Dispose();
        }

        public void Dispose() { Close(); }
    }

    static class NetStore
    {
        /// <summary>A description without a thing may be a move that is under way on another computer, whose clock is a little off.</summary>
        const long LeftMs = Names.Test ? 0 : 10 * 60 * 1000;

        /// <summary>The way to the quarantine of this disk; null = there is none.</summary>
        public static NetWay Open(NetDisk disk)
        {
            try { return new NetWay(disk, NetKept.FolderName, false); }
            catch (Refusal e) { if (e.Code == Codes.Missing) return null; throw; }
        }

        public static Refusal None() { return new Refusal(Codes.Missing, "Tej rzeczy nie ma już w kwarantannie."); }

        /// <summary>The same for one of its things.</summary>
        public static NetWay Need(NetDisk disk)
        {
            NetWay store = Open(disk);
            if (store == null) throw None();
            return store;
        }

        /// <summary>A thing this account has put there, and nothing else.</summary>
        public static NetHeld Mine(NetDisk disk, NetWay store, string id, string owner)
        {
            NetHeld e;
            try { e = new NetHeld(disk, store, id, owner, false); }
            catch (Refusal x) { if (x.Code == Codes.Missing) throw None(); throw; }
            string why = !e.Item || e.Meta != null && e.Meta.Owner != owner ? "" : e.Meta == null ? "Opis tej rzeczy nie daje się odczytać (" + e.Why + "), więc nie wiadomo, czyja jest." : NetEntry.Link(e.Thing) ? "W kwarantannie na miejscu tej rzeczy leży dowiązanie do innego miejsca." : e.Elsewhere ? "Folder tej rzeczy leży naprawdę poza kwarantanną, więc to na serwerze skrót do innego miejsca." : null;
            if (why == null) return e;
            e.Dispose();
            throw why.Length == 0 ? None() : new Refusal(Codes.Refused, why + " Program jej nie rusza. Leży w „" + e.Folder + "”.");
        }

        /// <summary>The numbers of the entries, and how many other things lie among them.</summary>
        public static List<string> Ids(NetDisk disk, NetWay store, out int strange)
        {
            List<string> ids = new List<string>();
            strange = 0;
            foreach (FolderEntry e in disk.List(store.Folder, store.Folder))
                if (Tickets.ValidId(e.Name) && (e.Attributes & Native.ATTR_DIRECTORY) != 0 && !NetEntry.Link(e)) ids.Add(e.Name);
                // Its server writes what it likes into any folder.
                else if (!NetRules.OfServer(e.Name)) strange++;
            return ids;
        }

        /// <summary>
        /// Whether it is only what a cut-off of this account left: nothing of anybody's is in it. An empty folder is nobody's, and
        /// one that is not empty any more would not go.
        /// </summary>
        public static bool Left(NetHeld h, string owner, long now)
        {
            if (h.Item || !h.Plain || h.Elsewhere) return false;
            if (h.Meta != null) return h.Meta.Owner == owner && (now - h.Meta.MovedAtMs >= LeftMs || h.Meta.MovedAtMs > now + LeftMs);
            return h.Empty || h.Draft && h.Why == null && !h.Purging;
        }

        /// <summary>After the thing has gone: its entry, and the folder of the quarantine when that was the last one. What stays goes with the next list.</summary>
        public static void Close(NetWay store, NetHeld entry, string owner)
        {
            Drop(entry, owner);
            store.Dispose();
            NetFile.RemoveFolder(store.Folder);
        }

        public static void Drop(NetHeld entry, string owner)
        {
            bool clear = entry.Clear(owner);
            entry.Dispose();
            if (clear) NetFile.RemoveFolder(entry.Folder);
        }
    }
}
