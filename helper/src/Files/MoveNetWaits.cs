// What the agent waits for on a server just now, for the tests: a test that hangs has to say which call, on which thread and
// on which open file. The ordinary build has none of this.
#if RS_TEST
using System;
using System.Collections.Generic;
using System.Diagnostics;
using System.Globalization;
using System.Reflection;
using System.Runtime.InteropServices;
using Microsoft.Win32.SafeHandles;

namespace RegulatedSpace.Files
{
    sealed class NetWaits
    {
        const int First = 3000, Next = 30000;

        [DllImport("kernel32.dll")]
        static extern uint GetCurrentThreadId();

        sealed class Wait
        {
            public string What;
            public uint Thread;
            public readonly Stopwatch Since = Stopwatch.StartNew();
            public long Told;
        }

        readonly List<Wait> now = new List<Wait>();

        /// <summary>`with`: the open file, or what the call has at hand; 0 = nobody ends it.</summary>
        public object Begin(string what, object with, int patience)
        {
            Wait w = new Wait();
            w.What = what + (patience == 0 ? "" : ", limit " + patience.ToString(CultureInfo.InvariantCulture) + " ms") + Handles(with, 0);
            w.Thread = GetCurrentThreadId();
            lock (now) now.Add(w);
            return w;
        }

        public void End(object wait)
        {
            Wait w = (Wait)wait;
            lock (now) now.Remove(w);
            if (w.Since.ElapsedMilliseconds > First) Say(w, "trwało");
        }

        /// <summary>Called by a clock.</summary>
        public void Tell()
        {
            Wait[] all;
            lock (now) all = now.ToArray();
            foreach (Wait w in all)
            {
                if (w.Since.ElapsedMilliseconds < (w.Told == 0 ? First : w.Told + Next)) continue;
                w.Told = w.Since.ElapsedMilliseconds;
                Say(w, "czeka");
            }
        }

        static void Say(Wait w, string how)
        {
            AgentProgram.Send(new JObj().Set("type", "log").Set("level", "warn").Set("message", "sieć: " + how + " " + w.Since.ElapsedMilliseconds + " ms, wątek " + w.Thread + ": " + w.What));
        }

        static string Handles(object with, int deep)
        {
            const int deepest = 3;
            if (with == null || deep > deepest) return "";
            SafeFileHandle h = with as SafeFileHandle;
            if (h != null) return ", uchwyt " + (h.IsClosed ? "zamknięty" : h.DangerousGetHandle().ToString());
            string all = "";
            foreach (FieldInfo f in with.GetType().GetFields(BindingFlags.Instance | BindingFlags.Public | BindingFlags.NonPublic))
                // What a call has at hand is kept in classes the compiler makes; the open file of an item is its own.
                if (f.FieldType == typeof(SafeFileHandle) || typeof(DiskItem).IsAssignableFrom(f.FieldType) || f.FieldType.Name.StartsWith("<", StringComparison.Ordinal)) all += Handles(f.GetValue(with), deep + 1);
            return all;
        }
    }
}
#endif
