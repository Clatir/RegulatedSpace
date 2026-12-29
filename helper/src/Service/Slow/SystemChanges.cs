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
            /// <summary>Throws when it may not be changed now.</summary>
            public Action Check = delegate { };

            /// <summary>For hibernation „on” is as good as any file of it.</summary>
            public bool Is(string value) { return value == After || (After == HibernationState.On && HibernationState.IsOn(value)); }
        }

        static Wish Read(Dictionary<string, object> args)
        {
            switch (Json.Str(args, "what"))
            {
                case "plan": return Plan(Json.Str(args, "plan"));
                case "mode": return Mode(Json.Str(args, "mode"));
                case "hibernation":
                    Wish hibernate = Hibernate(On(args));
#if RS_TEST
                    // A virtual machine cannot hibernate; past this question Windows itself says so, which is a failure on the way.
                    if (Json.Bool(args, "anyway", false)) hibernate.Check = delegate { };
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

        static Wish Mode(string word)
        {
            string id = word == null ? null : PowerSettings.ModeId(word);
            if (id == null) throw new Refusal(Codes.Argument, "Nie ma takiego trybu zasilania.");
            // As in Settings: the one that is used now.
            bool battery = PowerSettings.OnBattery() == true;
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
            w.Check = delegate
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
            w.Check = delegate
            {
                if (on && !Hibernation.Possible()) throw new Refusal(Codes.Refused, "Ten komputer nie obsługuje hibernacji, więc nie da się jej włączyć. Tak mówi Windows, a zależy to od płyty głównej i jej BIOS-u.");
            };
            return w;
        }

        static Wish Wake(string id)
        {
            WakeDevice d = WakeDevices.All().Find(delegate(WakeDevice x) { return id != null && string.Equals(x.Id, id, StringComparison.OrdinalIgnoreCase); });
            if (d == null) throw new Refusal(Codes.Missing, "Nie ma teraz takiego urządzenia. Odśwież listę.");
            Wish w = new Wish();
            w.What = "wake";
            w.Target = "wake:" + d.Id;
            w.Name = d.Name;
            w.Kind = ChangePart.Wake;
            w.Key = d.Id;
            w.After = SystemParts.No;
            w.Already = "To urządzenie nie budzi komputera.";
            w.Summary = delegate(string before) { return "Urządzenie „" + d.Name + "”" + (d.Model == null ? "" : " (" + d.Model + ")") + " nie budzi już komputera."; };
            return w;
        }

        /// <summary>
        /// A second change of the same thing first takes back the one in force: so „Cofnij” always leads to what was there
        /// before this program, and choosing that very value is „Cofnij” itself (then the answer is the change it took back).
        /// </summary>
        public static ChangeRecord Set(Changes changes, Client c, Dictionary<string, object> args)
        {
            Wish w = Read(args);
            string sid = Changes.SidOf(c);
            ChangeRecord old = null;
            using (ChangeJournal.Alone())
                foreach (KeyValuePair<ChangeRecord, string> x in changes.InForce(c, sid))
                    if (string.Equals(x.Key.Target, w.Target, StringComparison.OrdinalIgnoreCase)) old = x.Key;
            if (old != null)
            {
                if (w.Is(old.Parts[0].After)) throw new Refusal(Codes.Refused, w.Already);
                w.Check();
                Ticket none;
                old = changes.Undo(c, old.Id, out none);
                if (w.Is(old.Parts[0].Before)) return old;
            }
            using (ChangeJournal.Alone())
            {
                Changes.NeedFree(c, sid, w.Target);
                ChangeRecord r = Changes.New(sid, w.What, w.Target, w.Name);
                ChangePart p = new ChangePart();
                p.Kind = w.Kind;
                p.Key = w.Key;
                // Whoever cannot say what is there now has nothing to go back to: this throws, and nothing is touched.
                p.Before = SystemParts.Now(p);
                if (w.Is(p.Before)) throw new Refusal(Codes.Refused, w.Already);
                w.Check();
                p.After = w.After;
                r.Parts.Add(p);
                r.Summary = w.Summary(p.Before);
                Changes.Make(c, r, null);
                return r;
            }
        }
    }
}
