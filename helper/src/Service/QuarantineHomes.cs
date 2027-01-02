// On which disk a thing of the quarantine lies now, and what to say when it lies on none of those that can be seen. A disk
// that is not there is no proof that the thing is gone (T406): only the journal knows whether it went back or was removed.
using System;
using System.Collections.Generic;
using System.IO;

namespace RegulatedSpace
{
    /// <summary>For one command, whose things may be looked for by several threads at once.</summary>
    public sealed class QuarantineHomes
    {
        readonly List<QuarantineStore> stores;
        readonly string owner;
        readonly object once = new object();
        /// <summary>Read for the first thing that is missing, and only then; all of it under `once`.</summary>
        List<HashSet<string>> folders;
        QuarantineTold told;
        QuarantineFacts accounts;

        /// <summary>`owner`: the account the service works for.</summary>
        public QuarantineHomes(List<QuarantineStore> stores, string owner)
        {
            this.stores = stores;
            this.owner = owner;
        }

        public QuarantineStore Of(string id)
        {
            QuarantineStore found = null;
            bool over = false, lost = false;
            foreach (QuarantineStore s in stores)
                using (QuarantineEntry e = s.Open(id))
                {
                    if (e == null || e.State == QuarantineState.Unknown) continue;
                    if (!e.Kept)
                    {
                        if (e.State == QuarantineState.Lost) lost = true;
                        else over = true;
                        continue;
                    }
                    if (found != null) throw new Refusal(Codes.Refused, "Ta sama kwarantanna jest na dyskach " + found.Volume.Letter + ": i " + s.Volume.Letter + ":, bo jeden jest kopią drugiego. Odłącz jeden z nich i spróbuj jeszcze raz.");
                    found = s;
                }
            if (found != null) return found;
            if (over) throw QuarantineTold.Over();
            if (lost) throw new Refusal(QuarantineExit.Unknown, "Nie wiadomo, gdzie jest ta rzecz: była w kwarantannie, ale zniknęła stamtąd bez udziału tego programu.");
            throw Missing(id);
        }

        Refusal Missing(string id)
        {
            lock (once)
            {
                if (folders == null) Look();
                // Its group may lie here still, with others in it and no description to tell which.
                if (told != null && told.Ended(id)) return QuarantineTold.Over();
                // There is a folder of it all the same, its own or that of its group, only not one the program can trust.
                string home = QuarantineGroupId.GroupOf(id);
                for (int i = 0; i < stores.Count; i++)
                    if (folders[i].Contains(id) || (home != null && folders[i].Contains(home))) return new Refusal(Codes.Failed, "Ta rzecz leży w kwarantannie na dysku " + stores[i].Volume.Letter + ":, ale program nie może jej użyć: ktoś zmienił uprawnienia jej folderu albo jej opis jest nieczytelny.");
                return QuarantineTold.Absent(told, id, delegate(string path) { return QuarantineRules.OtherAccount(path, accounts); });
            }
        }

        void Look()
        {
            try { told = new QuarantineTold(QuarantineJournal.Read()); }
            catch (IOException e) { Log.Warn("dziennik: " + e.Message); }
            catch (UnauthorizedAccessException e) { Log.Warn("dziennik: " + e.Message); }
            accounts = QuarantineLook.Accounts(owner);
            folders = stores.ConvertAll<HashSet<string>>(delegate(QuarantineStore s) { return new HashSet<string>(s.Ids(null)); });
        }
    }
}
