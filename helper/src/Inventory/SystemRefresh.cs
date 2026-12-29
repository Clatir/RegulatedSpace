// display.try, display.keep, display.drop, display.set (docs/kontrakty.md 10): another refresh rate of one monitor, first on
// trial. The picture may be gone with it, so nobody has to answer: this program itself puts the old one back after 15 s, and
// also when the window is gone before that. Until it is kept nothing is saved, so a new start of Windows brings the old one too.
using System;
using System.Collections.Generic;
using System.Globalization;
using System.Threading;

namespace RegulatedSpace
{
    public static class SystemRefresh
    {
        const int TrialMs = 15000;
        const uint ForNow = 0, Save = 1, OnlyAsk = 2;
        /// <summary>CDS_FULLSCREEN: Windows itself takes such a change back when this program ends, even one that was killed.</summary>
        const uint WhileWeRun = 4;
        const int Done = 0, NeedsRestart = 1;
        /// <summary>DM_PELSWIDTH, DM_PELSHEIGHT and DM_DISPLAYFREQUENCY; the rest (place, depth, turn) stays as Windows gave it.</summary>
        const uint SizeAndRate = 0x580000;

        static readonly object Gate = new object();
        static DisplayNow tried;
        /// <summary>What is on the screen during the trial; `tried.Mode` is what was there before.</summary>
        static Displays.DEVMODE trial;
        static Timer clock;

        static DisplayNow Find(string id)
        {
            foreach (DisplayNow d in Displays.All()) if (id != null && string.Equals(d.Id, id, StringComparison.OrdinalIgnoreCase)) return d;
            throw new Refusal(Codes.Missing, "Nie ma teraz takiego monitora. Podłącz go i odśwież listę.");
        }

        static bool Same(Displays.DEVMODE a, Displays.DEVMODE b)
        {
            return a.Width == b.Width && a.Height == b.Height && a.Frequency == b.Frequency;
        }

        /// <summary>The rates of television are 59.94 and 23.976 Hz: asked for 60, Windows may say 59.</summary>
        static bool Near(Displays.DEVMODE a, Displays.DEVMODE b)
        {
            return a.Width == b.Width && a.Height == b.Height && Math.Abs((long)a.Frequency - b.Frequency) <= 1;
        }

        static string Words(long hz) { return hz.ToString(CultureInfo.InvariantCulture) + " Hz"; }

        /// <summary>`from`: the rate it must have now, 0 = any.</summary>
        public static void Try(JObj r, Dictionary<string, object> args, bool back)
        {
            string id = Json.Str(args, "display");
            long hz = Json.Long(args, "hz", 0), from = back ? Json.Long(args, "from", 0) : 0;
            if (id == null || hz < 2 || hz > 10000 || (back && from < 2)) throw new Refusal(Codes.Argument, "Nieprawidłowe odświeżanie monitora.");
            lock (Gate)
            {
                if (tried != null) throw new Refusal(Codes.Busy, "Trwa już próba innego odświeżania. Zostaw je albo przywróć poprzednie.");
                DisplayNow d = Find(id);
                if (d.Hz == 0) throw new Refusal(Codes.Refused, "Windows nie podał, jak często odświeża się teraz ten monitor, więc nie byłoby do czego wrócić.");
                if (d.Dynamic) throw new Refusal(Codes.Refused, "Windows sam dobiera odświeżanie tego monitora. Wyłącz to najpierw w zaawansowanych ustawieniach ekranu.");
                if (back && d.Hz != from) throw new Refusal(Codes.Changed, "Odświeżanie tego monitora zmienił potem ktoś inny (Ty w Windowsie albo inny program), więc RegulatedSpace niczego nie ruszył.");
                Displays.DEVMODE next = d.Mode;
                bool sized = false;
#if RS_TEST
                // The monitor of a virtual machine has one rate: there the size of the picture stands in for it.
                next.Width = (uint)Json.Long(args, "width", next.Width);
                next.Height = (uint)Json.Long(args, "height", next.Height);
                sized = !Same(next, d.Mode);
#endif
                if (hz == d.Hz && !sized) throw new Refusal(Codes.Refused, "Ten monitor odświeża się już " + Words(hz) + ".");
                if (!d.Choices.Contains(hz)) throw new Refusal(Codes.Refused, "Przy tej rozdzielczości Windows nie ma dla tego monitora odświeżania " + Words(hz) + ".");
                next.Frequency = (uint)hz;
                next.Fields |= SizeAndRate;
                if (Displays.Switch(d.Device, next, OnlyAsk) != Done) throw new Refusal(Codes.Refused, "Windows sprawdził, że ten monitor albo karta nie przyjmie " + Words(hz) + ". Nic się nie zmieniło.");
                tried = d;
                trial = next;
                int answer = Displays.Switch(d.Device, next, WhileWeRun);
                Displays.DEVMODE now;
                if (answer != Done || !Displays.Now(d.Device, out now) || !Near(now, next) || Same(now, d.Mode))
                {
                    string left = Back();
                    throw new Refusal(Codes.Failed, left ?? (answer == NeedsRestart ? "Ten monitor zmieni odświeżanie dopiero po ponownym uruchomieniu Windowsa, więc nie da się tego wypróbować. Nic się nie zmieniło." : "Windows nie włączył " + Words(hz) + ". Zostało poprzednie odświeżanie."));
                }
                trial = now;
                clock = new Timer(delegate { TimeUp(d); }, null, TrialMs, Timeout.Infinite);
                r.Set("display", d.Id).Set("hz", (long)now.Frequency).Set("before", d.Hz).Set("until", Tickets.NowMs() + TrialMs);
            }
        }

        static void TimeUp(DisplayNow d)
        {
            string trouble;
            lock (Gate)
            {
                // Another trial has begun meanwhile, or this one was answered.
                if (tried != d) return;
                trouble = Back();
            }
            // Not from inside: when the window is gone, the sending itself asks for End.
            AgentProgram.Send(new JObj().Set("type", "log").Set("level", trouble == null ? "info" : "error").Set("message", "próba odświeżania bez odpowiedzi: " + (trouble ?? "jest poprzednie")));
        }

        static void Over()
        {
            tried = null;
            if (clock != null) clock.Dispose();
            clock = null;
        }

        /// <summary>null = the old one is there; a sentence = it is not.</summary>
        static string Back()
        {
            DisplayNow d = tried;
            Displays.DEVMODE before = d.Mode, now;
            Over();
            // Between two readings the number of a monitor may have gone to another one.
            string device = Displays.DeviceOf(d.Id) ?? d.Device;
            // It may also have been taken away: for the next time it is plugged in the old one is saved.
            if (!Displays.Now(device, out now) || Same(now, before)) return null;
            // Somebody has changed it since, so it is no longer ours to put back.
            if (!Same(now, trial)) return null;
            for (int i = 0; i < 3; i++)
            {
                if (Displays.Switch(device, before, ForNow) == Done && Displays.Now(device, out now) && Same(now, before)) return null;
                Thread.Sleep(200);
            }
            return "Windows nie przywrócił poprzedniego odświeżania (" + Words(d.Hz) + "). Uruchom komputer ponownie: nowe nie jest zapisane, więc wróci poprzednie.";
        }

        public static void Keep(JObj r)
        {
            lock (Gate)
            {
                if (tried == null) throw new Refusal(Codes.Missing, "Minęło 15 sekund bez odpowiedzi, więc wróciło poprzednie odświeżanie.");
                DisplayNow d = tried;
                Displays.DEVMODE now;
                if (!Displays.Now(d.Device, out now) || !Same(now, trial))
                {
                    Over();
                    throw new Refusal(Codes.Changed, "Ustawienia ekranu zmienił w tym czasie ktoś inny, więc RegulatedSpace niczego nie zapisał.");
                }
                Displays.DEVMODE saved;
                if (Displays.Switch(d.Device, trial, Save) != Done || !Displays.Saved(d.Device, out saved) || !Same(saved, trial))
                {
                    string trouble = Back();
                    // It may have been saved halfway.
                    if (trouble == null) Displays.Switch(d.Device, d.Mode, Save);
                    throw new Refusal(Codes.Failed, trouble ?? "Windows nie zapisał nowego odświeżania, więc wróciło poprzednie.");
                }
                Over();
                r.Set("display", d.Id).Set("before", d.Hz).Set("after", (long)trial.Frequency);
            }
        }

        /// <summary>Also when the trial is already over: then the old one is there and nothing is left to do.</summary>
        public static void Drop()
        {
            lock (Gate)
            {
                if (tried == null) return;
                string trouble = Back();
                if (trouble != null) throw new Refusal(Codes.Failed, trouble);
            }
        }

        /// <summary>This program ends: the window is gone, so nobody will answer.</summary>
        public static void End()
        {
            lock (Gate) if (tried != null) Back();
        }
    }
}
