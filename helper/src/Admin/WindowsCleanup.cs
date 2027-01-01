// The cleanings only Windows may do (docs/kontrakty.md 8), each after its own consent: the store of components through DISM
// (never /ResetBase: updates have to stay removable), the previous Windows through Disk Cleanup, the bin through the shell.
using System;
using System.Collections.Generic;
using System.IO;
using System.Security.Principal;
using Microsoft.Win32;

namespace RegulatedSpace
{
    public static class WindowsCleanup
    {
        const int RestartNeeded = 3010;

        public static int Run(Ticket t)
        {
#if RS_TEST
            // The test build works only in the place of the test, and these work on the whole computer.
            return ExitCode.UnknownKind;
#else
            string sid;
            using (WindowsIdentity me = WindowsIdentity.GetCurrent()) sid = me.User.Value;
            List<string> letters = new List<string>();
            List<BinOfDisk> bins = null;
            if (t.Kind == CleanTickets.Bin)
            {
                bins = CleanTickets.Bins(t.Body);
                // A consent given with the password of another account would empty the bin of that account.
                if (sid != Config.Load().Owner) return ExitCode.OtherAccount;
                foreach (BinOfDisk b in bins)
                {
                    if (RecycleBin.Newer(b, sid)) return ExitCode.BinChanged;
                    letters.Add(b.Letter);
                }
            }
            else if (t.Kind == CleanTickets.OldWindows)
            {
                string letter = Json.Str(t.Body, "letter");
                int why = CleanTickets.CheckOldWindows(letter, Json.Long(t.Body, "seenAt", 0));
                if (why != ExitCode.Ok) return why;
                letters.Add(letter);
            }
            else letters.Add(Places.SystemDrive.Substring(0, 1));
            long before = Free(letters);
            int code = ExitCode.Unexpected, most = CleanTickets.WaitSeconds(t.Body);
            bool worked = false;
            Action begun = delegate() { worked = true; };
            try
            {
                if (t.Kind == CleanTickets.Bin) code = EmptyBins(bins, sid, begun);
                else if (t.Kind == CleanTickets.OldWindows) code = RemoveOldWindows(letters[0], most, begun);
                else code = CleanComponents(most, begun);
            }
            finally
            {
                long after = Free(letters);
                // Something else may have been writing meanwhile: less space than before says nothing about the cleaning.
                // And while Windows is still at it, the number is not yet the one that was won.
                long? freed = worked && code != ExitCode.StillWorking && before >= 0 && after >= before ? after - before : (long?)null;
                if (freed != null) CleanTickets.SaveFreed(t.Id, freed.Value);
                Log.Info(t.Kind + ": kod " + code + ", wolne przed " + before + ", po " + after);
                // The exit code does not tell it: a tool that Windows could not start ends as one that failed half way.
                if (worked) CleanJournal.Add(t.Id, t.Kind, letters, freed, code);
            }
            return code;
#endif
        }

#if !RS_TEST
        static long Free(List<string> letters)
        {
            long sum = 0;
            foreach (string l in letters)
            {
                ulong available, total, free;
                if (!Native.GetDiskFreeSpaceEx(l + ":\\", out available, out total, out free)) return -1;
                sum += (long)free;
            }
            return sum;
        }

        static int CleanComponents(int most, Action begun)
        {
            int code = Programs.CleanComponents(most, begun);
            if (code == Programs.StillWorking) return ExitCode.StillWorking;
            if (code == 0 || code == RestartNeeded) return ExitCode.Ok;
            Log.Error("dism: " + code);
            return ExitCode.ToolFailed;
        }

        static int EmptyBins(List<BinOfDisk> bins, string sid, Action begun)
        {
            int left = 0;
            foreach (BinOfDisk b in bins)
            {
                begun();
                try { RecycleBin.Empty(b.Letter); }
                catch (IOException e) { Log.Error(e.Message); }
                left += RecycleBin.Things(b.Letter, sid);
            }
            return left == 0 ? ExitCode.Ok : ExitCode.NotAll;
        }

        // ------------------------------------------------------------ the previous Windows

        const string Handler = "SOFTWARE\\Microsoft\\Windows\\CurrentVersion\\Explorer\\VolumeCaches\\Previous Installations";
        /// <summary>The number of our own selection in Disk Cleanup; nobody picks it by hand (it goes up to 9999).</summary>
        const int Selection = 7413;
        const string Value = "StateFlags7413";

        /// <summary>Our value, left by a run that was cut off, would add its kind of files to this one. false = it could not be removed.</summary>
        static bool DropSelection(RegistryKey root)
        {
            using (RegistryKey all = root.OpenSubKey(Path.GetDirectoryName(Handler)))
                foreach (string name in RegistryNames.Keys(all))
                {
                    using (RegistryKey k = all.OpenSubKey(name)) if (k == null || k.GetValue(Value) == null) continue;
                    try { using (RegistryKey k = all.OpenSubKey(name, true)) k.DeleteValue(Value, false); }
                    catch (System.Security.SecurityException e) { Log.Error(name + ": " + e.Message); return false; }
                    catch (UnauthorizedAccessException e) { Log.Error(name + ": " + e.Message); return false; }
                    catch (IOException e) { Log.Error(name + ": " + e.Message); return false; }
                }
            return true;
        }

        static int RemoveOldWindows(string letter, int most, Action begun)
        {
            using (RegistryKey root = RegistryKey.OpenBaseKey(RegistryHive.LocalMachine, RegistryView.Registry64))
            using (RegistryKey k = root.OpenSubKey(Handler, true))
            {
                if (k == null || !File.Exists(Places.System32 + "\\cleanmgr.exe")) return ExitCode.NoTool;
                if (Programs.DiskCleanupOpen()) return ExitCode.ToolBusy;
                if (!DropSelection(root)) return ExitCode.SelectionLeft;
                k.SetValue(Value, 2, RegistryValueKind.DWord);
                int code;
                try { code = Programs.DiskCleanup(Selection, most, delegate() { return !CleanTickets.HasOldWindows(letter); }, begun); }
                finally { k.DeleteValue(Value, false); }
                if (code == Programs.StillWorking) return ExitCode.StillWorking;
                if (code != 0) Log.Warn("cleanmgr: " + code);
            }
            return CleanTickets.HasOldWindows(letter) ? ExitCode.NotAll : ExitCode.Ok;
        }
#endif
    }
}
