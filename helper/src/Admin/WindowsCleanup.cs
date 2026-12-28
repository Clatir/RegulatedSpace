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
            else if (t.Kind == CleanTickets.OldWindows) letters = WithOldWindows();
            else letters.Add(Places.SystemDrive.Substring(0, 1));
            long before = Free(letters);
            int code;
            if (t.Kind == CleanTickets.Bin) code = EmptyBins(bins, sid);
            else if (t.Kind == CleanTickets.OldWindows) code = letters.Count == 0 ? ExitCode.NothingToClean : RemoveOldWindows();
            else code = CleanComponents();
            long after = Free(letters);
            // Something else may have been writing meanwhile: less space than before says nothing about the cleaning.
            if (before >= 0 && after >= before) CleanTickets.SaveFreed(t.Id, after - before);
            Log.Info(t.Kind + ": kod " + code + ", wolne przed " + before + ", po " + after);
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

        static int CleanComponents()
        {
            int code = Programs.CleanComponents();
            if (code == 0 || code == RestartNeeded) return ExitCode.Ok;
            Log.Error("dism: " + code);
            return ExitCode.ToolFailed;
        }

        static int EmptyBins(List<BinOfDisk> bins, string sid)
        {
            int left = 0;
            foreach (BinOfDisk b in bins)
            {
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

        static List<string> WithOldWindows()
        {
            List<string> letters = new List<string>();
            foreach (DriveInfo d in DriveInfo.GetDrives())
                if (d.DriveType == DriveType.Fixed && Directory.Exists(d.Name + "Windows.old")) letters.Add(d.Name.Substring(0, 1).ToUpperInvariant());
            return letters;
        }

        static int RemoveOldWindows()
        {
            string value = "StateFlags" + Selection;
            using (RegistryKey root = RegistryKey.OpenBaseKey(RegistryHive.LocalMachine, RegistryView.Registry64))
            {
                using (RegistryKey all = root.OpenSubKey(Path.GetDirectoryName(Handler)))
                {
                    if (all == null || !File.Exists(Places.System32 + "\\cleanmgr.exe")) return ExitCode.NoTool;
                    // The selection has to hold this one kind of files and nothing else.
                    foreach (string name in all.GetSubKeyNames())
                        using (RegistryKey k = all.OpenSubKey(name)) if (k != null && k.GetValue(value) != null) return ExitCode.ToolFailed;
                }
                using (RegistryKey k = root.OpenSubKey(Handler, true))
                {
                    if (k == null) return ExitCode.NoTool;
                    k.SetValue(value, 2, RegistryValueKind.DWord);
                    int code;
                    try { code = Programs.DiskCleanup(Selection); }
                    finally { k.DeleteValue(value, false); }
                    if (code != 0) Log.Warn("cleanmgr: " + code);
                }
            }
            return WithOldWindows().Count == 0 ? ExitCode.Ok : ExitCode.NotAll;
        }
#endif
    }
}
