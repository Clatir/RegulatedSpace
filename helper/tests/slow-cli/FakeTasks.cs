// A made-up scheduler and folder of the service, in place of what asks Windows (Scheduler, Places, Changes, Folders, Native):
// with them the orders of the measurement of a start (helper/src/Service/Slow/BootRunOrders.cs) are tried with a task that
// Windows will not let go of and with a file nobody can read.
using System;
using System.Collections.Generic;
using System.IO;
using System.Runtime.InteropServices;

namespace RegulatedSpace
{
    public sealed class Client { }

    public static class Changes
    {
        public static string SidOf(Client c) { return "S-1-5-21-1-2-3-1001"; }
    }

    public static class Places
    {
        public static string Data;
        public static string AgentExe { get { return typeof(Places).Assembly.Location; } }
    }

    public static class Folders
    {
        public static string PersonSid(string text) { return text.StartsWith("S-1-5-21-", StringComparison.Ordinal) ? text : null; }
    }

    public static class Tickets
    {
        public static long NowMs() { return (DateTime.UtcNow.Ticks - 621355968000000000L) / 10000; }
        public static bool ValidId(string id) { return id != null && id.Length == 32; }
    }

    public static class Native
    {
        public const uint MOVEFILE_REPLACE_EXISTING = 1, MOVEFILE_WRITE_THROUGH = 8;
        public static bool MoveFileEx(string from, string to, uint how) { File.Move(from, to, true); return true; }
    }

    public static class Scheduler
    {
        public const string Own = "\\RegulatedSpace";
        public static readonly Dictionary<string, TaskRun> Tasks = new Dictionary<string, TaskRun>();
        /// <summary>Windows says no to the removal of every task with this in its name; null = of none.</summary>
        public static string Holds;

        public static void Make(string path, string xml, string sid) { Put(path, 3, TaskRun.Never); }
        public static void Put(string path, int state, int result) { Tasks[path] = new TaskRun { State = state, Result = result }; }
        public static TaskRun? RunOf(string path) { return Tasks.ContainsKey(path) ? (TaskRun?)Tasks[path] : null; }
        public static void StopAndRemove(string path) { Remove(path); }

        public static void Remove(string path)
        {
            if (Holds != null && path.Contains(Holds)) throw new COMException("Odmowa.");
            Tasks.Remove(path);
        }

        public static List<string> Named(string prefix)
        {
            List<string> all = new List<string>();
            foreach (string path in Tasks.Keys) if (path.StartsWith(Own + "\\" + prefix, StringComparison.Ordinal)) all.Add(path);
            return all;
        }
    }
}
