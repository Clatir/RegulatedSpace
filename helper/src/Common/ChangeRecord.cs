// One change as the journal keeps it (ChangeJournal). What is meant is written down before anything is done, and what came of
// it afterwards; the sentences for the user are made of both and of what the system shows (ServiceFollow).
using System;
using System.Collections.Generic;

namespace RegulatedSpace
{
    public static class ChangeState
    {
        /// <summary>Prepared, nothing touched: waits for Windows' consent.</summary>
        public const string Waiting = "waiting";
        /// <summary>The system is being changed; found at the start of the service, it was interrupted.</summary>
        public const string Pending = "pending";
        public const string Undoing = "undoing";
        public const string Active = "active";
        public const string Undone = "undone";
        public const string Elsewhere = "changed-elsewhere";

        public static bool Known(string s) { return s == Waiting || s == Pending || s == Undoing || s == Active || s == Undone || s == Elsewhere; }
    }

    /// <summary>One place in the system. Before and After: null = there was or is nothing.</summary>
    public sealed class ChangePart
    {
        /// <summary>A value of the registry · a task switched off · a task this program made · the start of a service · a service only stopped, with nothing else changed.</summary>
        public const string Value = "value", Switch = "switch", Task = "task", Service = "service", Stop = "stop";
        /// <summary>
        /// Windows' own settings, whose Before and After are whole values of theirs: the power plan in use (its GUID) · the power
        /// mode for the mains or for the battery (its GUID) · hibernation (HibernationState) · whether a device may wake the computer.
        /// </summary>
        public const string Plan = "plan", Mode = "mode", Hibernation = "hibernation", Wake = "wake";

        public string Kind;
        /// <summary>RawKey's place, for a value.</summary>
        public string Place;
        /// <summary>The key of the registry, the path of the task, the name of the service, „prad” or „bateria” of a mode, the device.</summary>
        public string Key;
        public string Name;
        public string Before, After;
        /// <summary>Of a second change of one of Windows' own settings: what the first one had left there, for as long as this one is on its way.</summary>
        public string From;
        /// <summary>
        /// On the way back of hibernation, which takes more than one step: what the last of them has left there. Whatever else is
        /// found after a break may be somebody's own choice, and then only „Cofnij” goes on.
        /// </summary>
        public string Left;
        /// <summary>Of a service: it was running before the change, so „Cofnij” starts it.</summary>
        public bool Running;
        /// <summary>Not kept: what Parts.Compare has found there.</summary>
        public string Found;
        /// <summary>Not kept: whether a device may wake the computer, when all of them were asked together (WakeLook); null = asked anew.</summary>
        public Func<string, bool> Armed;

        public bool OfUser { get { return Kind == Value && Place != RawKey.Machine; } }
    }

    public sealed class ChangeRecord
    {
        public string Id, Account, What, Target, Name, Summary, State;
        /// <summary>The change of the same thing this one was made on top of; it is over once this one has got through. null again from then on.</summary>
        public string Over;
        /// <summary>What the system showed the last time somebody asked about a change in force, when it was something else; null = still in force.</summary>
        public string Seen;
        /// <summary>Of a delayed start: the command of the entry as it was written, and the file its task opens.</summary>
        public string Written, Program;
        /// <summary>The sentence for when only the first part got through: a program delayed without its task is switched off.</summary>
        public string FirstPartSummary;
        public long At, TouchedAt;
        /// <summary>0 = not delayed.</summary>
        public int Delay;
        /// <summary>Done and undone only by rs-admin, with Windows' consent.</summary>
        public bool Consent;
        /// <summary>The ticket that waits for the consent; null = none.</summary>
        public string Ticket;
        /// <summary>Of a service: it is also stopped at once.</summary>
        public bool StopNow;
        /// <summary>
        /// Of a service that is to be stopped: the process it ran in, and why it still does; 0 = it was stopped, or did not run.
        /// Of one only stopped, later: why there is nothing left to undo.
        /// </summary>
        public long StopPid;
        public string StopWhy;
        /// <summary>That process has taken the order to stop, so it may still do it at any time.</summary>
        public bool StopTaken;
        /// <summary>Of a change of a service „Cofnij” takes back: the service still has to be started, and why it was not.</summary>
        public bool StartDue;
        public string StartWhy;
        /// <summary>Of a service only stopped: in which run of Windows (WindowsRun). The next one starts it as ever.</summary>
        public string Run;
        public List<ChangePart> Parts = new List<ChangePart>();
        /// <summary>Not kept: what to know about it before „Cofnij”, a sentence. null = nothing.</summary>
        public string Trouble;
        /// <summary>Not kept: only the task is left of a delay, because the program was switched on again elsewhere.</summary>
        public bool OnlyTask;
        /// <summary>Not kept: „Cofnij” was broken off between two of its steps, and does the rest when it is asked once more.</summary>
        public bool Half;
        /// <summary>Not kept: nothing came of it, so the journal has no such entry.</summary>
        public bool Dropped;

        public bool OfUser
        {
            get
            {
                foreach (ChangePart p in Parts) if (p.OfUser) return true;
                return false;
            }
        }

        /// <summary>The part of a change of a service or of its stopping; null = it is a change of something else.</summary>
        public ChangePart OfService { get { return Parts.Count == 1 && (Parts[0].Kind == ChangePart.Service || Parts[0].Kind == ChangePart.Stop) ? Parts[0] : null; } }
        public bool OnlyStop { get { return OfService != null && OfService.Kind == ChangePart.Stop; } }

        /// <summary>`Change` of src/shared/slow.ts.</summary>
        public JObj ToJson(string state)
        {
            JObj o = new JObj().Set("id", Id).Set("at", At).Set("what", What).Set("target", Target).Set("name", Name).Set("summary", Summary)
                .Set("delayMinutes", Delay == 0 ? null : (object)Delay).Set("state", state);
            // With the fast start Windows only sleeps, and the service goes on as it was.
            if (What == ChangePart.Service && !StopNow) o.Set("atRestart", true);
            return Trouble == null ? o : o.Set("trouble", Trouble);
        }
    }
}
