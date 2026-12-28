// The logs of a made-up Windows behind the very classes EventLogs.cs reads the real ones with, which exist only on Windows.
using System;
using System.Collections.Generic;
using System.Threading;

namespace System.Diagnostics.Eventing.Reader
{
    public enum PathType { LogName = 1 }

    public sealed class EventLogException : Exception { }

    public sealed class EventLogQuery
    {
        public EventLogQuery(string log, PathType type) { }
        public EventLogQuery(string log, PathType type, string query) { }
        public bool ReverseDirection { get; set; }
    }

    public sealed class EventRecord : IDisposable
    {
        readonly string xml;
        public EventRecord(string xml) { this.xml = xml; }
        public string ToXml() { return xml; }
        public DateTime? TimeCreated { get { return null; } }
        public void Dispose() { }
    }

    public sealed class EventLogReader : IDisposable
    {
        /// <summary>The newest event first, and what comes after the last: null = the end of the log, `czas` and `przerwane` = the
        /// wait ends a moment too early, with either of the two errors, `blad` and `odmowa` = one of them at once.</summary>
        public static readonly List<string> Events = new List<string>();
        public static string Then;
        int next;

        public EventLogReader(EventLogQuery query) { }

        public EventRecord ReadEvent(TimeSpan wait)
        {
            if (next < Events.Count) return new EventRecord(Events[next++]);
            if (Then == null) return null;
            if (Then == "czas" || Then == "przerwane") Thread.Sleep(Math.Max(0, (int)wait.TotalMilliseconds - 40));
            if (Then == "przerwane" || Then == "odmowa") throw new OperationCanceledException();
            throw new EventLogException();
        }

        public void Dispose() { }
    }

    public sealed class EventLogConfiguration : IDisposable
    {
        public EventLogConfiguration(string log) { }
        public bool IsEnabled { get { return true; } }
        public void Dispose() { }
    }
}

namespace RegulatedSpace
{
    public static class Log { public static void Warn(string message) { } }

    public static class BootHistory { public const string Performance = "wydajność"; }
}
