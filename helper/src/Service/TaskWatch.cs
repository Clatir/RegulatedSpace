// The programs of the scheduled tasks, read again only when Windows says that a task has changed. Asking the scheduler for all of
// them takes longer than everything else the service looks up before it takes a thing, and a large removal comes in many
// parts. The scheduler keeps its tasks in the registry, and the registry itself says when anything below a key is written.
using System;
using System.Collections.Generic;
using System.Diagnostics;
using System.IO;
using System.Runtime.InteropServices;
using System.Security;
using System.Threading;
using Microsoft.Win32;
using Microsoft.Win32.SafeHandles;

namespace RegulatedSpace
{
    public static class TaskWatch
    {
        const string Kept = "SOFTWARE\\Microsoft\\Windows NT\\CurrentVersion\\Schedule\\TaskCache";
        /// <summary>The scheduler writes a task down and then goes by it: a list read in between would be the old one. Long enough for that.</summary>
        const int SettleMs = 2000;
        /// <summary>
        /// And should it ever say something old later than that, this is how long it can matter. Seldom enough for a large removal,
        /// of which every part asks.
        /// </summary>
        const int KeptMs = 30000;
        /// <summary>Names and values, and the watch stays when the thread that asked for it ends.</summary>
        const uint What = 0x1 | 0x4 | 0x10000000;

        [DllImport("advapi32.dll")]
        static extern int RegNotifyChangeKeyValue(SafeRegistryHandle key, bool below, uint what, SafeWaitHandle changed, bool later);

        static readonly object Gate = new object();
        static readonly ManualResetEvent Changed = new ManualResetEvent(false);
        static readonly Stopwatch Quiet = new Stopwatch(), Age = new Stopwatch();
        static RegistryKey key;
        static bool watched;
        static List<string[]> known;
#if RS_TEST
        /// <summary>How many times the scheduler was asked, and how many times the watch began anew.</summary>
        static int reads, turns;
#endif

        /// <summary>From now on. When the service starts, so that the first list asked for can already be kept.</summary>
        public static void Begin() { lock (Gate) Watch(); }

        static void Watch()
        {
            known = null;
            watched = false;
#if RS_TEST
            turns++;
#endif
            try
            {
                if (key == null)
                    using (RegistryKey machine = RegistryKey.OpenBaseKey(RegistryHive.LocalMachine, RegistryView.Registry64)) key = machine.OpenSubKey(Kept);
                if (key == null) return;
                Changed.Reset();
                watched = RegNotifyChangeKeyValue(key.Handle, true, What, Changed.SafeWaitHandle, true) == 0;
            }
            catch (IOException e) { Log.Warn("zmiany zadań: " + e.Message); }
            catch (SecurityException e) { Log.Warn("zmiany zadań: " + e.Message); }
            catch (UnauthorizedAccessException e) { Log.Warn("zmiany zadań: " + e.Message); }
            Quiet.Restart();
        }

        /// <summary>As Scheduler.Commands says now. Whoever gets the list only reads it.</summary>
        public static List<string[]> Commands()
        {
            lock (Gate)
            {
                // Before the list is read: a change that comes meanwhile has to be seen the next time.
                if (!watched || Changed.WaitOne(0)) Watch();
                if (known != null && Age.ElapsedMilliseconds < KeptMs) return known;
                bool whole, quiet = watched && Quiet.ElapsedMilliseconds > SettleMs;
                Age.Restart();
#if RS_TEST
                reads++;
#endif
                List<string[]> all = Scheduler.Commands(out whole);
                known = quiet && whole ? all : null;
                return all;
            }
        }

#if RS_TEST
        /// <summary>A list that is kept gets read again after its time, although nothing has changed: 0 = so it was, 1 = it was not, 2 = something kept changing.</summary>
        public static int SelfTest()
        {
            Begin();
            for (int i = 0; i < 5; i++)
            {
                Thread.Sleep(SettleMs + 500);
                Commands();
                int before = reads, begun = turns;
                Commands();
                bool kept = reads == before;
                Thread.Sleep(KeptMs + 500);
                Commands();
                if (kept && turns == begun) return reads == before + 1 ? 0 : 1;
            }
            return 2;
        }
#endif
    }
}
