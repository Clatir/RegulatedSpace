// What went wrong on this computer, from the logs every account may read: programs that crashed or stopped answering, sudden
// ends, the driver of the card, the hardware, the memory and the disks. Pure (helper/tests/slow-cli): an event becomes a
// row of facts, without saying whose fault it was.
using System;
using System.Collections.Generic;

namespace RegulatedSpace
{
    public static class TroubleEvent
    {
        const string Kernel = "Microsoft-Windows-Kernel-Power", Hardware = "Microsoft-Windows-WHEA-Logger", Exhausted = "Microsoft-Windows-Resource-Exhaustion-Detector";
        const int Warning = 3;

        static JObj Row(LogEvent e, string kind) { return new JObj().Set("at", e.At).Set("kind", kind); }

        /// <summary>null = the event says nothing this program shows.</summary>
        public static JObj From(LogEvent e)
        {
            switch (e.Provider)
            {
                case "Application Error": return e.Id == 1000 ? Crash(e) : null;
                case "Application Hang": return e.Id == 1002 ? Hang(e) : null;
                case Kernel: return e.Id == 41 ? Sudden(e) : null;
                // The older source is called by the same name as a file.
                case "Display": return e.Id == 4101 ? Row(e, "karta").Set("driver", e.Text("DriverName", 0)) : null;
                // An error is one nobody mended, a warning one the hardware mended by itself, the rest only reports. 29 is a fatal
                // one that Windows marks as a warning.
                case Hardware: return e.Level == 0 || e.Level > Warning ? null : Row(e, "sprzet").Set("fixed", e.Level == Warning && e.Id != 29);
                case Exhausted: return e.Id == 2004 ? Row(e, "pamiec").Set("programs", Hungry(e)) : null;
                default: return Disk(e);
            }
        }

        static JObj Crash(LogEvent e)
        {
            string program = e.Text("AppName", 0);
            if (program == null) return null;
            string module = e.Text("ModuleName", 3);
            return Row(e, "awaria").Set("program", program).Set("path", e.Text("AppPath", 10)).Set("module", module == "unknown" ? null : module);
        }

        static JObj Hang(LogEvent e)
        {
            string program = e.Text("AppName", 0);
            return program == null ? null : Row(e, "zawieszenie").Set("program", program).Set("path", e.Text("ExeFileName", 5));
        }

        static JObj Sudden(LogEvent e)
        {
            // The time the power button was held down is a time of its own; 0 = it was not.
            long? pressed = e.Number("PowerButtonTimestamp");
            bool? longPress = e.Yes("LongPowerButtonPressDetected");
            // The kind of sleep, in some versions of the event only yes or no.
            long? sleep = e.Number("SleepInProgress");
            bool? asleep = sleep == null ? e.Yes("SleepInProgress") : sleep != 0;
            return Row(e, "wylaczenie").Set("stopCode", e.Number("BugcheckCode"))
                .Set("button", longPress == true || pressed > 0 ? (object)true : longPress == null && pressed == null ? null : (object)false)
                .Set("sleeping", asleep == null ? null : (object)asleep.Value);
        }

        /// <summary>
        /// Up to six of `<Process_1>` with a `Name` and then a `CommitCharge`. The tags of the pool have a `Name` too, but no charge.
        /// </summary>
        static List<object> Hungry(LogEvent e)
        {
            List<object> programs = new List<object>();
            string name = null;
            foreach (KeyValuePair<string, string> d in e.Data)
            {
                if (d.Key == "Name") name = LogEvent.Clean(d.Value);
                else if (d.Key == "CommitCharge" && name != null)
                {
                    long bytes;
                    programs.Add(new JObj().Set("name", name).Set("bytes", long.TryParse(d.Value, out bytes) && bytes > 0 ? (object)bytes : null));
                    name = null;
                }
            }
            return programs.Count > 3 ? programs.GetRange(0, 3) : programs;
        }

        const string Device = "\\Device\\";

        static JObj Disk(LogEvent e)
        {
            string where = e.Data.Count == 0 ? null : e.Text(e.Data[0].Key ?? "", 0);
            if (where == null || !where.StartsWith(Device, StringComparison.OrdinalIgnoreCase)) return null;
            // 129 is written by the driver of the controller, which has many names; those of the network use the number too.
            if (e.Id == 129) return !OfDisks(where) ? null : Row(e, "dysk").Set("what", "reset").Set("disk", null).Set("driver", e.Provider);
            if (e.Id != 153 || e.Provider != "disk") return null;
            return Row(e, "dysk").Set("what", "powtorka").Set("disk", Number(where)).Set("driver", e.Provider);
        }

        static bool OfDisks(string device)
        {
            foreach (string s in new[] { "RaidPort", "ScsiPort", "Scsi\\", "Ide\\", "Harddisk" })
                if (device.StartsWith(Device + s, StringComparison.OrdinalIgnoreCase)) return true;
            return false;
        }

        /// <summary>`\Device\Harddisk2\DR2` → 2</summary>
        static object Number(string device)
        {
            const string start = Device + "Harddisk";
            if (!device.StartsWith(start, StringComparison.OrdinalIgnoreCase)) return null;
            int end = start.Length;
            while (end < device.Length && char.IsDigit(device[end])) end++;
            int n;
            return int.TryParse(device.Substring(start.Length, end - start.Length), out n) ? (object)n : null;
        }
    }
}
