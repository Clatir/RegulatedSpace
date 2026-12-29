// display.try, display.keep, display.drop, display.set (docs/kontrakty.md 10): another refresh rate of one monitor, first on
// trial. The picture may be gone with it, so nobody has to answer: after 15 s the old one comes back by itself, and also when
// the window is gone before that. Until it is kept nothing is saved, so a new start of Windows brings the old one too.
//
// Windows takes no change of the picture from a program while the screen is locked or a consent window is open, but the end of
// the program that has made a change for as long as it runs gives the old picture back even then. So the change belongs to a
// program of its own (TrialHolder), which this one ends.
using System;
using System.Collections.Generic;
using System.Globalization;
using System.Threading;

namespace RegulatedSpace
{
    public static class SystemRefresh
    {
        const int TrialMs = 15000, AgainMs = 1000;
        /// <summary>The program that holds the picture ends by itself only when this one hangs.</summary>
        const int HungMs = 2000;
        const uint ForNow = 0, Save = 1, OnlyAsk = 2;
        const int Done = 0, NeedsRestart = 1;

        static readonly object Gate = new object();
        /// <summary>The monitor on trial as it was before; stays until the old picture is there or is no longer ours to bring back.</summary>
        static DisplayNow tried;
        /// <summary>What is on the screen during the trial.</summary>
        static Displays.DEVMODE trial;
        static TrialHolder holder;
        static Timer clock;
        /// <summary>The trial is over and `wanted` is on its way back; `left`: what was on the screen when it was last looked at.</summary>
        static bool leaving;
        /// <summary>`wanted` is not the old picture but the one somebody else has put there during the trial.</summary>
        static bool theirs;
        static Displays.DEVMODE wanted, left;
        /// <summary>How the last trial ended without an answer; null = with the old picture.</summary>
        static Refusal last;

        static DisplayNow Find(string id)
        {
            foreach (DisplayNow d in Displays.All()) if (id != null && string.Equals(d.Id, id, StringComparison.OrdinalIgnoreCase)) return d;
            throw new Refusal(Codes.Missing, "Nie ma teraz takiego monitora. Podłącz go i odśwież listę.");
        }

        static bool Same(Displays.DEVMODE a, Displays.DEVMODE b)
        {
            return a.Width == b.Width && a.Height == b.Height && a.Frequency == b.Frequency;
        }

        static bool Near(Displays.DEVMODE a, Displays.DEVMODE b)
        {
            return a.Width == b.Width && a.Height == b.Height && RefreshRates.Near(a.Frequency, b.Frequency);
        }

        /// <summary>`now` is `one` and not `other`, which may be as near to it.</summary>
        static bool Is(Displays.DEVMODE now, Displays.DEVMODE one, Displays.DEVMODE other) { return Same(now, one) || (Near(now, one) && !Same(now, other)); }

        static string Words(long hz) { return hz.ToString(CultureInfo.InvariantCulture) + " Hz"; }

        /// <summary>`from`: the rate it must have now, 0 = any.</summary>
        public static void Try(JObj r, Dictionary<string, object> args, bool back)
        {
            string id = Json.Str(args, "display");
            long hz = Json.Long(args, "hz", 0), from = back ? Json.Long(args, "from", 0) : 0;
            if (id == null || hz < 2 || hz > 10000 || (back && from < 2)) throw new Refusal(Codes.Argument, "Nieprawidłowe odświeżanie monitora.");
            lock (Gate)
            {
                if (tried != null) throw new Refusal(Codes.Busy, leaving ? "Windows nie przywrócił jeszcze obrazu sprzed poprzedniej próby. RegulatedSpace próbuje dalej co sekundę, aż wróci." : "Trwa już próba innego odświeżania. Zostaw je albo przywróć poprzednie.");
                DisplayNow d = Find(id);
                if (d.Hz == 0) throw new Refusal(Codes.Refused, "Windows nie podał, jak często odświeża się teraz ten monitor, więc nie byłoby do czego wrócić.");
                if (d.Dynamic) throw new Refusal(Codes.Refused, "Windows sam dobiera odświeżanie tego monitora. Wyłącz to najpierw w zaawansowanych ustawieniach ekranu.");
                if (back && !RefreshRates.Still(d.Hz, from, hz)) throw new Refusal(Codes.Changed, "Odświeżanie tego monitora zmienił potem ktoś inny (Ty w Windowsie albo inny program), więc RegulatedSpace niczego nie ruszył.");
                hz = RefreshRates.Of(d.Choices, hz);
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
                next.Fields |= Displays.SizeAndRate;
                if (Displays.Switch(d.Device, next, OnlyAsk) != Done) throw new Refusal(Codes.Refused, "Windows sprawdził, że ten monitor albo karta nie przyjmie " + Words(hz) + ". Nic się nie zmieniło.");
                holder = TrialHolder.Start();
                tried = d;
                trial = next;
                leaving = theirs = false;
                last = null;
                int answer = holder.Show(d.Device, next, TrialMs + HungMs);
                Displays.DEVMODE now;
                if (answer != Done || !Displays.Now(d.Device, out now) || !Near(now, next) || Same(now, d.Mode))
                {
                    clock = new Timer(delegate { TimeUp(d); }, null, AgainMs, Timeout.Infinite);
                    throw Back(PatienceMs) ?? new Refusal(Codes.Failed, answer == NeedsRestart ? "Ten monitor zmieni odświeżanie dopiero po ponownym uruchomieniu Windowsa, więc nie da się tego wypróbować. Nic się nie zmieniło." : "Windows nie włączył " + Words(hz) + ". Zostało poprzednie odświeżanie.");
                }
                trial = now;
                clock = new Timer(delegate { TimeUp(d); }, null, TrialMs, Timeout.Infinite);
                r.Set("display", d.Id).Set("hz", (long)now.Frequency).Set("before", d.Hz).Set("until", Tickets.NowMs() + TrialMs);
            }
        }

        static void TimeUp(DisplayNow d)
        {
            Refusal end;
            bool again, over;
            lock (Gate)
            {
                // Another trial has begun meanwhile, or this one was answered.
                if (tried != d) return;
                again = leaving;
                end = Back(PatienceMs);
                over = tried == null;
            }
            // Once a second would fill the log.
            if (again && !over) return;
            // Not from inside: when the window is gone, the sending itself asks for End.
            AgentProgram.Send(new JObj().Set("type", "log").Set("level", over ? "info" : "warn").Set("message", "próba odświeżania bez odpowiedzi: " + (end == null ? "jest poprzednie" : end.Message)));
        }

        /// <summary>How long the program that holds the picture has to end, and the driver to show the old one.</summary>
        const int PatienceMs = 3000, HurryMs = 700;

        static string NotYet() { return "Windows nie przywrócił jeszcze poprzedniego odświeżania (" + Words(tried.Hz) + "). RegulatedSpace próbuje dalej co sekundę, aż wróci."; }

        /// <summary>
        /// One try. null = the old one is there; a refusal = what is there instead. As long as `tried` stays, it is not over, and
        /// the clock comes here again: a locked screen or a consent window may hold it up for any time.
        /// </summary>
        static Refusal Back(int patience)
        {
            DisplayNow d = tried;
            // Between two readings the number of a monitor may have gone to another one.
            string device = Displays.DeviceOf(d);
            Displays.DEVMODE now = d.Mode;
            bool there = device != null && Displays.Now(device, out now);
            if (!leaving)
            {
                wanted = d.Mode;
                // Somebody has changed it since: that stays, also when the end of our own program would take it away.
                theirs = there && !Is(now, trial, d.Mode) && !Is(now, d.Mode, trial);
                if (theirs) wanted = now;
            }
            // Between two of our tries.
            else if (there && !Same(now, left) && !Is(now, wanted, trial))
            {
                theirs = true;
                wanted = now;
            }
            leaving = true;
            if (holder != null) holder.End(patience);
            holder = null;
            if (!there || !Displays.Now(device, out now)) return Over(new Refusal(Codes.Missing, "Tego monitora nie widać teraz w Windowsie. Nowe odświeżanie nie było zapisane, więc po podłączeniu będzie poprzednie."));
            if (Is(now, wanted, trial) || (Displays.Switch(device, wanted, ForNow) == Done && Displays.Now(device, out now) && Is(now, wanted, trial)))
                return Over(theirs ? new Refusal(Codes.Changed, "Ustawienia ekranu zmienił w tym czasie ktoś inny (Ty w Windowsie albo inny program), więc RegulatedSpace niczego nie zapisał i zostawił je takie, jakie są.") : null);
            left = now;
            // Whoever has asked, „Przywróć” before the time as well: the next try comes as soon as the sentence below says.
            if (clock != null) clock.Change(AgainMs, Timeout.Infinite);
            return new Refusal(Codes.Failed, theirs ? "Ustawienia ekranu zmienił w tym czasie ktoś inny, ale Windows jeszcze ich nie przywrócił. RegulatedSpace próbuje dalej co sekundę, aż wrócą." : NotYet());
        }

        static Refusal Over(Refusal end)
        {
            tried = null;
            if (clock != null) clock.Dispose();
            clock = null;
            last = end;
            return end;
        }

        public static void Keep(JObj r)
        {
            lock (Gate)
            {
                if (tried == null) throw last ?? new Refusal(Codes.Missing, "Minęło 15 sekund bez odpowiedzi, więc wróciło poprzednie odświeżanie.");
                if (leaving || holder.Ended) throw new Refusal(Codes.Missing, "Minęło 15 sekund bez odpowiedzi, więc program przywraca poprzednie odświeżanie.");
                DisplayNow d = tried;
                Displays.DEVMODE now, saved, old;
                if (!Displays.Now(d.Device, out now) || !Is(now, trial, d.Mode)) throw Back(PatienceMs) ?? new Refusal(Codes.Changed, "W tym czasie wróciło poprzednie odświeżanie, więc RegulatedSpace niczego nie zapisał.");
                bool had = Displays.Saved(d.Device, out old);
                if (Displays.Switch(d.Device, trial, Save) != Done || !Displays.Saved(d.Device, out saved) || !Near(saved, trial))
                {
                    // It may have been saved halfway.
                    if (had) Displays.Switch(d.Device, old, Save);
                    throw Back(PatienceMs) ?? new Refusal(Codes.Failed, "Windows nie zapisał nowego odświeżania, więc wróciło poprzednie.");
                }
                // The end of that program brings what is saved, which is now the new one.
                holder.End(PatienceMs);
                holder = null;
                if (!Displays.Now(d.Device, out now) || !Is(now, trial, d.Mode)) Displays.Switch(d.Device, trial, ForNow);
                Over(null);
                r.Set("display", d.Id).Set("before", d.Hz).Set("after", (long)trial.Frequency);
            }
        }

        /// <summary>Also when the trial is already over: then the answer is how it ended.</summary>
        public static void Drop()
        {
            lock (Gate)
            {
                Refusal end = tried == null ? last : Back(PatienceMs);
                if (end != null) throw new Refusal(end.Code, end.Message);
            }
        }

        /// <summary>This program ends: the window is gone, so nobody will answer.</summary>
        public static void End()
        {
            lock (Gate) if (tried != null) Back(HurryMs);
        }
    }
}
