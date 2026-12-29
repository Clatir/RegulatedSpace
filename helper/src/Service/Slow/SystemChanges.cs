// system.set (docs/kontrakty.md 10): the client says what is to be; what can be chosen and what there is now is read here, so
// a value nobody has seen on the list never reaches Windows.
using System;
using System.Collections.Generic;

namespace RegulatedSpace
{
    public static class SystemChanges
    {
        /// <summary>One thing that can be set, as it is now, and what is wished of it.</summary>
        sealed class Wish
        {
            public string What, Target, Name, Kind, Key, After;
            /// <summary>For the user: why there is nothing to do when it is so already.</summary>
            public string Already;
            /// <summary>From the value before; only when it is really about to be changed.</summary>
            public Func<string, string> Summary;
            /// <summary>Of a device: what all of them said when it was found among them.</summary>
            public Func<string, bool> Armed;
            /// <summary>Throws when it may not be changed from what there is now.</summary>
            public Action<string> Check = delegate { };

            public ChangePart Part()
            {
                ChangePart p = new ChangePart();
                p.Kind = Kind;
                p.Key = Key;
                p.After = After;
                p.Armed = Armed;
                return p;
            }
        }

        /// <summary>Whether a change is one of these, by its `what`.</summary>
        public static bool Own(string what) { return what == "power" || what == "hibernation" || what == "wake"; }

        static Wish Read(Dictionary<string, object> args)
        {
            switch (Json.Str(args, "what"))
            {
                case "plan": return Plan(Json.Str(args, "plan"));
                case "mode": return Mode(Json.Str(args, "mode"), Json.Str(args, "source") ?? SystemParts.Mains);
                case "hibernation":
                    Wish hibernate = Hibernate(On(args));
#if RS_TEST
                    // A virtual machine cannot hibernate; past this question Windows itself says so, which is a failure on the way.
                    if (Json.Bool(args, "anyway", false)) hibernate.Check = delegate(string now) { };
#endif
                    return hibernate;
                case "wake":
                    if (On(args)) throw new Refusal(Codes.Argument, "Budzenie można tylko wyłączyć. Z powrotem włącza je „Cofnij”.");
                    return Wake(Json.Str(args, "device"));
                default: throw new Refusal(Codes.Argument, "Tego ustawienia program nie zmienia.");
            }
        }

        static bool On(Dictionary<string, object> args)
        {
            object v;
            if (!args.TryGetValue("on", out v) || !(v is bool)) throw new Refusal(Codes.Argument, "Nie wiadomo, czy włączyć, czy wyłączyć.");
            return (bool)v;
        }

        static string PlanName(List<PowerPlan> plans, string id)
        {
            PowerPlan p = plans.Find(delegate(PowerPlan x) { return x.Id == id; });
            return p == null ? "inny plan" : "„" + p.Name + "”";
        }

        static Wish Plan(string id)
        {
            List<PowerPlan> plans = PowerSettings.Plans();
            PowerPlan plan = plans.Find(delegate(PowerPlan x) { return id != null && string.Equals(x.Id, id, StringComparison.OrdinalIgnoreCase); });
            if (plan == null) throw new Refusal(Codes.Missing, "Nie ma takiego planu zasilania. Odśwież listę.");
            Wish w = new Wish();
            w.What = "power";
            w.Target = "power:plan";
            w.Name = "Plan zasilania";
            w.Kind = w.Key = ChangePart.Plan;
            w.After = plan.Id;
            w.Already = "Ten plan zasilania jest już włączony.";
            w.Summary = delegate(string before) { return "Plan zasilania: „" + plan.Name + "” zamiast " + PlanName(plans, before) + "."; };
            return w;
        }

        static string ModeName(string id)
        {
            string word = PowerSettings.ModeWord(id);
            return word == "oszczedny" ? "oszczędny" : word == "zrownowazony" ? "zrównoważony" : word == "wydajny" ? "wydajny" : "inny";
        }

        /// <summary>`source`: which of the two modes the client saw when it chose this one.</summary>
        static Wish Mode(string word, string source)
        {
            string id = word == null ? null : PowerSettings.ModeId(word);
            if (id == null || (source != SystemParts.Mains && source != SystemParts.Battery)) throw new Refusal(Codes.Argument, "Nie ma takiego trybu zasilania.");
            // As in Settings: the one that is used now.
            bool battery = PowerSettings.OnBattery() == true;
            if (battery != (source == SystemParts.Battery))
                throw new Refusal(Codes.Changed, "Komputer przeszedł w tym czasie na zasilanie z " + (battery ? "baterii" : "prądu") + ", a ono ma swój tryb. Program niczego nie zmienił. Sprawdź wybór i spróbuj jeszcze raz.");
            Wish w = new Wish();
            w.What = "power";
            w.Key = battery ? SystemParts.Battery : SystemParts.Mains;
            w.Target = "power:mode:" + w.Key;
            w.Name = "Tryb zasilania";
            w.Kind = ChangePart.Mode;
            w.After = id;
            w.Already = "Ten tryb zasilania jest już włączony.";
            string where = PowerSettings.HasBattery() == false ? "" : battery ? " przy pracy z baterii" : " przy pracy z prądu";
            w.Summary = delegate(string before) { return "Tryb zasilania" + where + ": " + ModeName(id) + " zamiast: " + ModeName(before) + "."; };
            w.Check = delegate(string now)
            {
                if (PowerSettings.Plan() != PowerSettings.Balanced) throw new Refusal(Codes.Refused, "Tryb zasilania działa tylko z planem „Zrównoważony”. Najpierw włącz ten plan.");
            };
            return w;
        }

        static Wish Hibernate(bool on)
        {
            Wish w = new Wish();
            w.What = w.Target = w.Kind = w.Key = "hibernation";
            w.Name = "Hibernacja";
            w.After = on ? HibernationState.On : HibernationState.Off;
            w.Already = on ? "Hibernacja jest już włączona." : "Hibernacja jest już wyłączona.";
            w.Summary = delegate(string before) { return on ? "Hibernacja jest włączona." : "Hibernacja jest wyłączona, a plik hiberfil.sys zniknął z dysku. Szybkie uruchamianie Windowsa też nie działa."; };
            w.Check = delegate(string now)
            {
                if (!on && now == HibernationState.On) throw new Refusal(Codes.Refused, "Windows nie podał, jaki ma teraz plik hibernacji, więc po wyłączeniu nie dałoby się przywrócić dokładnie takiego samego.");
                if (on && !Hibernation.Possible()) throw new Refusal(Codes.Refused, "Ten komputer nie obsługuje hibernacji, więc nie da się jej włączyć. Tak mówi Windows, a zależy to od płyty głównej i jej BIOS-u.");
            };
            return w;
        }

        static Wish Wake(string id)
        {
            List<WakeDevice> all = WakeDevices.All(WakeDevices.PatienceMs);
            WakeDevice d = all.Find(delegate(WakeDevice x) { return id != null && string.Equals(x.Id, id, StringComparison.OrdinalIgnoreCase); });
            if (d == null) throw new Refusal(Codes.Missing, "Nie ma teraz takiego urządzenia. Odśwież listę.");
            Wish w = new Wish();
            w.What = "wake";
            w.Target = "wake:" + d.Id;
            w.Name = d.Name;
            w.Kind = ChangePart.Wake;
            w.Key = d.Id;
            w.After = SystemParts.No;
            w.Armed = new WakeLook(all).Armed;
            w.Already = "To urządzenie nie budzi komputera.";
            w.Summary = delegate(string before) { return "Urządzenie „" + d.Name + "”" + (d.Model == null ? "" : " (" + d.Model + ")") + " nie budzi już komputera."; };
            return w;
        }

        /// <summary>
        /// A second change of the same thing goes straight from what the first one has left to what is chosen now, and takes over
        /// what was there before the first: so „Cofnij” always leads there. When it cannot be done, the first one stays in force.
        /// Choosing that very value is „Cofnij” itself; then the answer is the change it took back.
        /// </summary>
        public static ChangeRecord Set(Changes changes, string sid, Dictionary<string, object> args)
        {
            Wish w = Read(args);
            ChangeRecord old = null;
            using (ChangeJournal.Alone())
            {
                foreach (KeyValuePair<ChangeRecord, string> x in Changes.InForce(null, sid, Changes.By(w.Armed, Changes.Of(w.Target)))) old = x.Key;
                ChangePart p = w.Part();
                // Whoever cannot say what is there now has nothing to go back to: this throws, and nothing is touched.
                string now = SystemParts.Now(p);
                if (SystemParts.Is(p, now, w.After)) throw new Refusal(Codes.Refused, w.Already);
                w.Check(now);
                string before = old == null ? now : old.Parts[0].Before;
                if (old == null || !SystemParts.Is(p, before, w.After))
                {
                    if (!SystemParts.Can(p, now)) throw new Refusal(Codes.Refused, "Windows nie pokazuje na liście planu, który jest teraz włączony, więc „Cofnij” nie miałoby do czego wrócić. Nic się nie zmieniło.");
                    if (!SystemParts.Can(p, before))
                    {
                        // The way back is gone, whatever is done now. From here on it leads to what there is now.
                        Changes.Close(old, ChangeState.Elsewhere);
                        old = null;
                        before = now;
                    }
                    Changes.NeedFree(null, sid, w.Target, old, w.Armed);
                    ChangeRecord r = Changes.New(sid, w.What, w.Target, w.Name);
                    if (old != null)
                    {
                        r.Over = old.Id;
                        p.From = now;
                    }
                    p.Before = before;
                    r.Parts.Add(p);
                    r.Summary = w.Summary(before);
                    Changes.Make(null, r, null);
                    return r;
                }
            }
            Ticket none;
            return changes.Undo(null, old.Id, out none);
        }
    }
}
