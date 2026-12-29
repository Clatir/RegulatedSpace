// rs-setup.exe: installs, updates and removes the helper, after Windows' consent. It carries rs-service.exe, rs-admin.exe and
// rs-agent.exe and PresentMon inside, so what gets installed is what the consent was given for. Its answer is the exit code (ExitCode).
using System;
using System.Collections.Generic;
using System.ComponentModel;
using System.IO;
using System.IO.Pipes;
using System.Reflection;
using System.Runtime.InteropServices;
using System.Text;
using System.Threading;
using Microsoft.Win32.SafeHandles;

namespace RegulatedSpace
{
    public static class SetupProgram
    {
        // The service last: the version of the helper is the version of its file, so an update cut off in between is seen as not done.
        // The agent here is only for the measurement of a start (BootRunTask): the window's own one lies where any program of the account
        // may put another in its place, and a helper of 1.0.0 has none.
        static readonly string[] Files = { Build.PresentMon, Names.AdminExe, Names.AgentExe, Names.ServiceExe };

        public static int Main(string[] args)
        {
            int code;
            try
            {
                Hardening.Apply();
                code = Run(args);
            }
            catch (Stop e)
            {
                Log.Error(e.Code + ": " + e.Message);
                code = e.Code;
            }
            catch (Exception e)
            {
                Log.Error(e.ToString());
                code = ExitCode.Unexpected;
            }
            Say(code);
            return code;
        }

        /// <summary>For a person or a test that starts it from an elevated console; the agent sees the exit code alone.</summary>
        static void Say(int code)
        {
            try
            {
                byte[] b = Lines.Bytes(Json.Write(new JObj().Set("code", code).Set("text", ExitCode.Text(code)).Set("version", Build.Version)));
                using (Stream o = Console.OpenStandardOutput()) o.Write(b, 0, b.Length);
            }
            catch (IOException) { }
        }

#if RS_TEST
        static bool failTrial;
#endif

        static int Run(string[] args)
        {
            if (!Hardening.Elevated()) return ExitCode.NotElevated;
            if (AccountTraps.Inside() != null) return ExitCode.Trapped;
            string testRoot = null, owner = null;
            string what = args.Length > 0 ? args[0] : "";
            if (what != "install" && what != "remove") return ExitCode.Arguments;
#if RS_TEST
            for (int i = 1; i < args.Length; i += 2)
            {
                if (what != "install" || i + 1 >= args.Length) return ExitCode.Arguments;
                if (args[i] == "--test-root") testRoot = args[i + 1];
                else if (args[i] == "--test-fail" && args[i + 1] == "trial") failTrial = true;
                else if (args[i] == "--test-owner") owner = Folders.PersonSid(args[i + 1]);
                else return ExitCode.Arguments;
            }
            if (what == "install")
            {
                try { testRoot = PathGuard.ValidTestRoot(testRoot, null); }
                catch (Refusal e) { throw new Stop(ExitCode.TestRoot, e.Message); }
            }
#else
            if (args.Length != 1) return ExitCode.Arguments;
#endif
            foreach (string p in new[] { "SeBackupPrivilege", "SeRestorePrivilege", "SeTakeOwnershipPrivilege" }) Hardening.Privilege(p);
            if (what == "remove") return Remove();
            owner = owner ?? SessionOwner.Sid();
            if (owner == null) return ExitCode.NoOwner;
            return Install(owner, testRoot);
        }

        // ------------------------------------------------------------ install

        /// <summary>
        /// Never over a newer helper: another account with an older program would bring back what was mended since. The same
        /// version is a repair, and after an update cut off between the two files either of the two versions may finish.
        /// </summary>
        static int Install(string owner, string testRoot)
        {
            Folder(Places.ProgramFiles, Names.Folder, Folders.ProgramRights, ExitCode.ProgramFolder, null);
            using (FileStream alone = Alone())
            {
                if (ServiceControl.Look().Exists && HelperVersion.Compare(HelperVersion.Lowest(), Build.Version) > 0)
                {
                    alone.Dispose();
                    DropFile(LockFile);
                    return ExitCode.NewerInstalled;
                }
                Config before = Before();
                bool update = File.Exists(Places.ServiceExe) && File.Exists(Places.AdminExe);
                try
                {
                    // Until the new files lie in place nobody can start the service: whoever kept starting it would keep its file in
                    // use, and a folder it holds cannot be set aside.
                    ServiceSetup.Block();
                    if (!ServiceSetup.Stop()) throw new Stop(ExitCode.ServiceStop, "usługa nie zatrzymała się");
                    DataFolders(owner);
                    Log.Info("instalacja " + Build.Version + " dla " + owner);
                    Unpack();
                    Swap(update);
                    Config c = new Config();
                    c.Owner = owner;
                    c.TestRoot = testRoot;
                    c.Save();
                    try { ServiceSetup.Install(owner); }
                    catch (Win32Exception e) { throw new Stop(ExitCode.ServiceCreate, e.Message); }
                    Trial();
                }
                catch (Exception e)
                {
                    Log.Error("cofnięcie: " + e.Message);
                    if (!Undo(update, before)) throw new Stop(ExitCode.Undo, e.Message);
                    if (e is Stop) throw new Stop(((Stop)e).Code, e.Message);
                    throw;
                }
                foreach (string f in Files) DropFile(Places.Programs + "\\" + f + ".old");
                DropOldPresentMon();
                SetupNotes.Changes(0);
                Log.Info("gotowe");
            }
            DropFile(LockFile);
            return ExitCode.Ok;
        }

        /// <summary>
        /// The data folder as it has to be, and out of one that was set aside the changes this helper has signed. It is hidden like
        /// a part of Windows: „Kontynuuj” in the Explorer would give the account full rights to it. `owner`: null = only the
        /// journal.
        /// </summary>
        static void DataFolders(string owner)
        {
            Folder(Places.ProgramData, Names.Folder, Folders.DataRights, ExitCode.DataFolder, "\\journal");
            foreach (KeyValuePair<string, string> f in Folders.Subfolders(owner))
                if (owner != null || f.Key == "journal") Folder(Places.Data, f.Key, f.Value, ExitCode.DataFolder, f.Key == "journal" ? "" : null);
            Folders.MakeChanges();
            Signature.Prepare();
            File.SetAttributes(Places.Data, FileAttributes.Hidden | FileAttributes.System);
            if (owner != null) Log.Init(Places.LogFolder + "\\setup.log");
            foreach (string j in SetupNotes.Journals()) if (ChangeJournal.TakeOver(j)) SetupNotes.Journal(j, false);
        }

        /// <summary>Whose the helper was until now, null = nobody's we know. A folder somebody else made is not believed.</summary>
        static Config Before()
        {
            if (Folders.DistrustAt(Places.Data) != null) return null;
            try { return Config.Load(); }
            catch (Exception e) { Log.Warn("poprzednie ustawienia: " + e.Message); return null; }
        }

        /// <summary>
        /// Everything as it was: the files, the owner, the rights and the start of the service. False = the previous helper did
        /// not come back; then there is none, so that nobody takes a broken one for a working one.
        /// </summary>
        static bool Undo(bool update, Config before)
        {
            bool whole = true;
            if (Swapped.Count == 0)
            {
                // Only the rights of the folders and the start of the service were touched.
                try { if (before != null) DataFolders(before.Owner); }
                catch (Exception e) { Log.Error("cofnięcie: " + e.Message); }
                // Also when the folders stay as they are: the service looks at them itself.
                try { ServiceSetup.Allow(); }
                catch (Exception e) { Log.Error("cofnięcie: " + e.Message); }
            }
            else
            {
                // The new service may be running, and its owner's account may start it over and over.
                try
                {
                    ServiceSetup.Block();
                    if (!ServiceSetup.Stop()) Log.Error("cofnięcie: usługa nie zatrzymała się");
                }
                catch (Win32Exception e) { Log.Error("cofnięcie: " + e.Message); }
                whole = update && Restore();
                if (whole)
                    try
                    {
                        if (before == null) ServiceSetup.Allow();
                        else
                        {
                            DataFolders(before.Owner);
                            before.Save();
                            ServiceSetup.Install(before.Owner);
                        }
                    }
                    catch (Exception e) { Log.Error("cofnięcie: " + e.Message); whole = false; }
                if (!whole)
                {
                    try { ServiceSetup.Remove(); }
                    catch (Win32Exception e) { Log.Error("cofnięcie: " + e.Message); }
                    foreach (string f in Files) DropFile(Places.Programs + "\\" + f);
                }
            }
            foreach (string f in Files)
            {
                DropFile(Places.Programs + "\\" + f + ".new");
                DropFile(Places.Programs + "\\" + f + ".old");
            }
            // A first installation has nothing to go back to: nothing left behind is all there is to undo.
            return whole || !update;
        }

        static string LockFile { get { return Places.Programs + "\\setup.lock"; } }

        /// <summary>Two installations at once would swap files under each other; the lock lies where only administrators can write.</summary>
        static FileStream Alone()
        {
            try { return new FileStream(LockFile, FileMode.OpenOrCreate, FileAccess.ReadWrite, FileShare.None); }
            catch (IOException e) { throw new Stop(ExitCode.AlreadyRunning, e.Message); }
        }

        /// <summary>
        /// Makes `name` in `parent` with exactly these rights, or takes over the one that is there when it is ours. Anything
        /// else (a folder of another owner, a link, a file) is renamed and left alone: what is in it is not ours to delete.
        /// `journal`: where the journal of changes lies in it (null = not there). Such a folder goes to ProgramData, out of the way
        /// of a removal, and is written down first.
        /// </summary>
        static void Folder(string parent, string name, string rights, int code, string journal)
        {
            const uint access = Native.READ_CONTROL | Native.WRITE_DAC | Native.WRITE_OWNER | Native.FILE_READ_ATTRIBUTES;
            const uint options = NtFile.FILE_OPEN_REPARSE_POINT | NtFile.FILE_OPEN_FOR_BACKUP_INTENT;
            using (SafeFileHandle above = Native.CreateFile(parent, Native.FILE_READ_ATTRIBUTES | Native.FILE_TRAVERSE, Native.SHARE_ALL, IntPtr.Zero, Native.OPEN_EXISTING, Native.FILE_FLAG_BACKUP_SEMANTICS, IntPtr.Zero))
            {
                if (above.IsInvalid) throw new Stop(code, parent + ": " + new Win32Exception().Message);
                string last = null, to = null;
                for (int i = 0; i < 20; i++)
                {
                    SafeFileHandle h;
                    int status = NtFile.Open(above, name, access, NtFile.FILE_CREATE, NtFile.FILE_DIRECTORY_FILE | options, Native.SHARE_ALL, Folders.Descriptor(rights), out h);
                    if (status >= 0) { h.Dispose(); return; }
                    if (status != NtFile.STATUS_OBJECT_NAME_COLLISION) throw new Stop(code, NtFile.Error(status, name).Message);

                    status = NtFile.Open(above, name, access, NtFile.FILE_OPEN, options, Native.SHARE_ALL, null, out h);
                    if (status >= 0)
                    {
                        using (h)
                        {
                            string why = Folders.Distrust(h) ?? (journal == "" ? Folders.DistrustChanges(h) : null);
                            if (why == null) { Folders.SetSecurity(h, rights); return; }
                            last = why;
                        }
                        status = NtFile.Open(above, name, Native.DELETE | Native.FILE_READ_ATTRIBUTES, NtFile.FILE_OPEN, options, Native.SHARE_ALL, null, out h);
                        if (to == null)
                        {
                            to = (journal == null ? name : Names.Folder) + ".obcy-" + Guid.NewGuid().ToString("N").Substring(0, 8);
                            // Without a key nothing in there can be ours.
                            if (journal != null && Signature.Ready) SetupNotes.Journal(to + journal, true);
                        }
                        if (status >= 0)
                            using (h) status = NtFile.Rename(h, journal == null ? to : "\\??\\" + Places.ProgramData + "\\" + to);
                        if (status >= 0) { to = null; continue; }
                    }
                    last += " " + NtFile.Error(status, name).Message;
                    // Somebody holds it open; let them finish.
                    Thread.Sleep(250);
                }
                throw new Stop(code, parent + "\\" + name + ": " + last);
            }
        }

        /// <summary>The programs from the inside of this one, beside the old ones, flushed to the disk before anything is touched.</summary>
        static void Unpack()
        {
            foreach (string f in Files)
            {
                string to = Places.Programs + "\\" + f + ".new";
                using (Stream from = Assembly.GetExecutingAssembly().GetManifestResourceStream(f))
                using (FileStream file = new FileStream(to, FileMode.Create, FileAccess.Write, FileShare.None, 65536, FileOptions.WriteThrough))
                {
                    if (from == null) throw new Stop(ExitCode.Replace, "brak " + f + " w instalatorze");
                    from.CopyTo(file);
                    file.Flush(true);
                }
                if (f != Build.PresentMon) continue;
                try { PresentMonFile.Hold(to).Dispose(); }
                catch (IOException e) { throw new Stop(ExitCode.Replace, e.Message); }
            }
        }

        /// <summary>Its version is in its name, so the one of the previous helper is not written over.</summary>
        static void DropOldPresentMon()
        {
            foreach (string f in Directory.GetFiles(Places.Programs, "PresentMon-*.exe"))
                if (!string.Equals(Path.GetFileName(f), Build.PresentMon, StringComparison.OrdinalIgnoreCase)) DropFile(f);
        }

        static bool Move(string from, string to) { return Move(from, to, 40); }

        static bool Move(string from, string to, int tries)
        {
            for (int i = 0; ; i++)
            {
                if (Native.MoveFileEx(from, to, Native.MOVEFILE_REPLACE_EXISTING | Native.MOVEFILE_WRITE_THROUGH)) return true;
                // An antivirus looks at a new file for a moment; rs-admin may still be working.
                if (i >= tries) { Log.Error(to + ": " + new Win32Exception(Marshal.GetLastWin32Error()).Message); return false; }
                Thread.Sleep(250);
            }
        }

        /// <summary>Each file changes in one step, never missing in between.</summary>
        static void Swap(bool update)
        {
            if (update)
                foreach (string f in Files)
                {
                    // An old copy from an update that was cut off would pass for what lies here now.
                    DropFile(Places.Programs + "\\" + f + ".old");
                    // PresentMon and the agent are not there in a helper older than 1.1.0.
                    if (File.Exists(Places.Programs + "\\" + f)) File.Copy(Places.Programs + "\\" + f, Places.Programs + "\\" + f + ".old", true);
                }
            foreach (string f in Files)
            {
                string at = Places.Programs + "\\" + f;
                // It may be measuring a start right now, and that is let to end: up to five minutes nobody has to wait for.
                bool measures = f == Names.AgentExe;
                if (!Move(at + ".new", at, measures ? 4 : 40) && !(measures && Aside(at) && Move(at + ".new", at))) throw new Stop(ExitCode.Replace, f);
                Swapped.Add(f);
            }
        }

        /// <summary>A running program cannot be written over but can be renamed; it goes with the next start of Windows.</summary>
        static bool Aside(string at)
        {
            string aside = at + "." + Guid.NewGuid().ToString("N").Substring(0, 8) + ".old";
            if (!Native.MoveFileEx(at, aside, Native.MOVEFILE_WRITE_THROUGH)) return false;
            Native.MoveFileEx(aside, null, Native.MOVEFILE_DELAY_UNTIL_REBOOT);
            return true;
        }

        /// <summary>The files that are new now; the others were never touched.</summary>
        static readonly List<string> Swapped = new List<string>();

        static bool Restore()
        {
            bool whole = true;
            foreach (string f in Swapped)
            {
                string at = Places.Programs + "\\" + f;
                // The previous helper had none.
                if ((f == Names.AgentExe || f == Build.PresentMon) && !File.Exists(at + ".old")) { DropFile(at); continue; }
                if (Move(at + ".old", at)) continue;
                if (!Aside(at) || !Move(at + ".old", at)) whole = false;
            }
            return whole;
        }

        /// <summary>The new service has to start and say its version, before the previous one is given up.</summary>
        static void Trial()
        {
            try
            {
                using (NamedPipeClientStream s = PipeLink.Connect(30000))
                {
                    byte[] hello = Lines.Bytes("{\"id\":1,\"cmd\":\"hello\"}");
                    s.Write(hello, 0, hello.Length);
                    string line = null;
                    Thread t = new Thread(delegate() { try { line = new LineReader(s).Read(); } catch (Exception) { } });
                    t.IsBackground = true;
                    t.Start();
                    if (!t.Join(15000) || line == null) throw new Stop(ExitCode.Trial, "usługa nie odpowiedziała");
                    if (Json.Str(Json.ParseObject(line), "version") != Build.Version) throw new Stop(ExitCode.Trial, "inna wersja: " + line);
#if RS_TEST
                    if (failTrial) throw new Stop(ExitCode.Trial, "nieudana na życzenie testu");
#endif
                }
            }
            catch (Refusal e) { throw new Stop(ExitCode.Trial, e.Message); }
        }

        // ------------------------------------------------------------ remove

        static int Remove()
        {
            // Without the helper nobody could put these files back, and only their own folders would say where they belong.
            Stop kept = InQuarantine();
            if (kept != null) throw kept;
            QuarantinePoints.Begin();
            QuarantinePoints.At("kept.none");
            bool clean, keep = false, task = false;
            int changes = 0;
            using (FileStream alone = Folders.DistrustAt(Places.Programs) == null ? Alone() : null)
            {
                // Started again between its end and its removal, the service would go on running with nobody to stop it.
                ServiceSetup.Block();
                bool ended = false, empty = false;
                try
                {
                    ended = ServiceSetup.Stop();
                    // The service may have taken something in since the first look; from now on nobody can.
                    if (ended) empty = (kept = InQuarantine()) == null;
                }
                finally { if (!empty) ServiceSetup.Allow(); }
                if (!ended) throw new Stop(ExitCode.ServiceStop, "usługa nie zatrzymała się");
                if (!empty) throw kept;
                ServiceSetup.Remove();
                // A measurement of a start that was asked for has nobody to report to any more, and the program it runs goes too.
                task = !DropTasks();
                string place;
                if (QuarantinePlace(out place)) QuarantineReconcile.Leave(place);
                clean = QuarantineJournal.Forget();
                if (Folders.DistrustAt(Places.Data) != "nie istnieje" || SetupNotes.Journals().Length > 0)
                {
                    try
                    {
                        DataFolders(null);
                        changes = SetupNotes.Journals().Length > 0 ? -1 : ChangeJournal.InForce();
                    }
                    // What cannot be counted may be in force.
                    catch (Exception) { changes = -1; }
                }
                keep = changes != 0;
                clean = Drop(Places.Data, keep ? Places.Journal : null) && clean;
                // What stays on the disk against our will stays readable for the next installation.
                if (keep || !clean) SetupNotes.Changes(changes);
                else Signature.Forget();
            }
            clean = Drop(Places.Programs, null) && clean;
            if (task) return keep ? ExitCode.TaskLeftKept : ExitCode.TaskLeft;
            if (!clean) return keep ? ExitCode.LeftoversKept : ExitCode.Leftovers;
            return changes < 0 ? ExitCode.KeptUnknown : keep ? ExitCode.WithKept(changes) : ExitCode.Ok;
        }

        /// <summary>false = at least one is left. One that Windows holds is no reason to leave those of other accounts.</summary>
        static bool DropTasks()
        {
            bool all = true;
            try
            {
                foreach (string path in Scheduler.Named(BootRunTask.Prefix))
                {
                    try { Scheduler.StopAndRemove(path); }
                    catch (Exception e)
                    {
                        Log.Warn("zadanie pomiaru startu: " + e.Message);
                        all = false;
                    }
                }
            }
            catch (Exception e)
            {
                Log.Warn("zadania pomiaru startu: " + e.Message);
                all = false;
            }
            return all;
        }

        /// <summary>null = nothing lies in the quarantine; a test build asks only about the place of the test.</summary>
        static Stop InQuarantine()
        {
            string place, kept;
            if (!QuarantinePlace(out place)) return null;
            kept = QuarantineStore.Kept(place);
            if (kept != null) return new Stop(ExitCode.Quarantine, kept);
            kept = NetKept.Of(place);
            return kept == null ? null : new Stop(QuarantineExit.OnShare, kept);
        }

        /// <summary>null = whole disks; false = a test build that does not know the place of its test.</summary>
        static bool QuarantinePlace(out string place)
        {
            place = null;
#if RS_TEST
            try { place = Config.Load().TestRoot; }
            catch (Exception e) { Log.Warn("miejsce testu nieznane: " + e.Message); return false; }
#endif
            return true;
        }

        static void DropFile(string path)
        {
            try { File.Delete(path); }
            catch (IOException) { }
            catch (UnauthorizedAccessException) { }
        }

        /// <summary>
        /// Removes a folder of ours with everything in it; a link inside is removed itself, not what it leads to. `keep`: a
        /// folder directly in it that stays, and `top` with it; null = none.
        /// </summary>
        static bool Drop(string top, string keep)
        {
            string why = Folders.DistrustAt(top);
            if (why == "nie istnieje") return true;
            if (why != null) return false;
            for (int i = 0; i < 40; i++)
            {
                try { Empty(new DirectoryInfo(top), keep); return true; }
                catch (IOException) { Thread.Sleep(250); }
                catch (UnauthorizedAccessException) { Thread.Sleep(250); }
            }
            return false;
        }

        static void Empty(DirectoryInfo d, string keep)
        {
            foreach (FileSystemInfo x in d.GetFileSystemInfos())
            {
                if (keep != null && string.Equals(x.FullName, keep, StringComparison.OrdinalIgnoreCase)) continue;
                DirectoryInfo sub = x as DirectoryInfo;
                if (sub != null && (sub.Attributes & FileAttributes.ReparsePoint) == 0) Empty(sub, null);
                else
                {
                    if (sub == null && (x.Attributes & FileAttributes.ReadOnly) != 0) x.Attributes = FileAttributes.Normal;
                    x.Delete();
                }
            }
            if (keep == null) d.Delete();
        }
    }
}
