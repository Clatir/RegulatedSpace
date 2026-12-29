// The program a refresh rate on trial belongs to: rs-agent.exe started once more for those fifteen seconds. Its end, whatever
// brings it, makes Windows give the old picture back, also under a locked screen, where no program may change it.
using System;
using System.Collections.Generic;
using System.Diagnostics;
using System.IO;
using System.Threading;
using System.Threading.Tasks;

namespace RegulatedSpace
{
    public sealed class TrialHolder
    {
        /// <summary>CDS_FULLSCREEN: the change lasts as long as the program that has made it.</summary>
        const uint WhileWeRun = 4;
        /// <summary>A monitor may take seconds to find the new picture.</summary>
        const int MostMs = 10000;
        const int NoAnswer = -1;

        readonly Process process;

        TrialHolder(Process process) { this.process = process; }

        public static TrialHolder Start() { return new TrialHolder(Programs.Trial()); }

        /// <summary>What Windows says to the change; 0 = it is on the screen.</summary>
        public int Show(string device, Displays.DEVMODE mode, int ms)
        {
            try
            {
                byte[] b = Lines.Bytes(Json.Write(new JObj().Set("device", device).Set("width", (long)mode.Width).Set("height", (long)mode.Height).Set("hz", (long)mode.Frequency).Set("ms", (long)ms)));
                Stream to = process.StandardInput.BaseStream;
                to.Write(b, 0, b.Length);
                to.Flush();
                Task<string> said = process.StandardOutput.ReadLineAsync();
                return said.Wait(MostMs) && said.Result != null ? (int)Json.Long(Json.ParseObject(said.Result), "answer", NoAnswer) : NoAnswer;
            }
            // It was ended from outside before it could do anything, or while it did: Windows has taken the change back.
            catch (IOException) { return NoAnswer; }
            catch (AggregateException) { return NoAnswer; }
            catch (FormatException) { return NoAnswer; }
        }

        public bool Ended { get { return process.HasExited; } }

        /// <summary>The closed input tells it to go; one that does not is made to.</summary>
        public void End(int ms)
        {
            using (process)
            {
                try { process.StandardInput.Close(); }
                catch (IOException) { }
                if (process.WaitForExit(ms)) return;
                try { process.Kill(); }
                // Gone in this very moment.
                catch (InvalidOperationException) { return; }
                catch (System.ComponentModel.Win32Exception) { }
                process.WaitForExit(ms);
            }
        }

        /// <summary>The other side: the whole life of that program.</summary>
        public static int Run()
        {
            LineReader input = new LineReader(Console.OpenStandardInput());
            Dictionary<string, object> m = Json.ParseObject(input.Read() ?? "{}");
            string device = Json.Str(m, "device");
            Displays.DEVMODE mode;
            int answer = NoAnswer;
            if (device != null && Displays.Now(device, out mode))
            {
                mode.Width = (uint)Json.Long(m, "width", 0);
                mode.Height = (uint)Json.Long(m, "height", 0);
                mode.Frequency = (uint)Json.Long(m, "hz", 0);
                mode.Fields |= Displays.SizeAndRate;
                answer = Displays.Switch(device, mode, WhileWeRun);
            }
            byte[] b = Lines.Bytes(Json.Write(new JObj().Set("answer", (long)answer)));
            Stream output = Console.OpenStandardOutput();
            try
            {
                output.Write(b, 0, b.Length);
                output.Flush();
            }
            catch (IOException) { return 0; }
            if (answer != 0) return 0;
            using (ManualResetEvent over = new ManualResetEvent(false))
            {
                Thread wait = new Thread(delegate()
                {
                    // Nothing more is ever sent: the input ends with „Przywróć”, „Zostaw” and with the agent itself.
                    try { while (input.Read() != null) { } }
                    catch (Exception e) { Log.Warn(e.Message); }
                    over.Set();
                });
                wait.IsBackground = true;
                wait.Start();
                over.WaitOne((int)Json.Long(m, "ms", 0));
                return 0;
            }
        }
    }
}
