// Whether a process may be ended, and the sentence when not (docs/kontrakty.md 5, D22, D48). Facts in, answer out: the agent
// shows it, the service asks before it writes a ticket and rs-admin asks again before it ends anything.
using System;
using System.Collections.Generic;

namespace RegulatedSpace
{
    public sealed class ProcessFacts
    {
        public long Pid;
        /// <summary>As Windows' table of processes has it, with „.exe”.</summary>
        public string Name;
        /// <summary>The whole path; null = Windows did not tell.</summary>
        public string Program;
        /// <summary>The folder of Windows.</summary>
        public string Windows;
        public uint Session;
        /// <summary>The window or the agent of this program, known by more than its name.</summary>
        public bool Ours;
        /// <summary>Windows stops with it (IsProcessCritical) · Windows lets nobody end it (PPL).</summary>
        public bool Critical, Shielded;
        /// <summary>What the services that live in it are called.</summary>
        public List<string> Services = new List<string>();
        public Guarded Guard;
        /// <summary>Built together with Windows, wherever it lies.</summary>
        public bool OfWindows;
        /// <summary>Its file is on another computer.</summary>
        public bool Network;
        /// <summary>Whether this account has the right to end it.</summary>
        public bool Allowed;
        /// <summary>Whoever ends it for this account judges it once more with rights of its own, and those reach further.</summary>
        public bool JudgedAgain;
    }

    public sealed class ProcessAnswer
    {
        public const string Yes = "tak", Consent = "zgoda", Never = "nie";

        public string Endable, Why;
        /// <summary>Its windows may be asked to close; also those of a protected program, once its warning was read.</summary>
        public bool Askable;
        /// <summary>Of the refusal, for `nie`.</summary>
        public string Code = Codes.Refused;

        public ProcessAnswer(string endable, string why, bool askable)
        {
            Endable = endable;
            Why = why;
            Askable = askable;
        }
    }

    public static class ProcessRules
    {
        static readonly string[] Kernel = { "System", "Registry", "Memory Compression", "Secure System", "Idle", "System Idle Process" };

        static readonly string[] Own = { "RegulatedSpace.exe", Names.AgentExe, Names.ServiceExe, Names.AdminExe, Names.SetupExe };

        /// <summary>
        /// The shell, the session and the logon. Some of them Windows starts again and some end the session with everything open in
        /// it, so none is touched. They count only from the folder of Windows: elsewhere it is a program that borrowed the name.
        /// </summary>
        static readonly string[] OfSession =
        {
            "smss.exe", "csrss.exe", "wininit.exe", "winlogon.exe", "services.exe", "lsass.exe", "lsaiso.exe", "lsm.exe", "svchost.exe",
            "dwm.exe", "fontdrvhost.exe", "LogonUI.exe", "userinit.exe", "consent.exe", "LockApp.exe", "sihost.exe", "explorer.exe", "ShellHost.exe",
            "taskhostw.exe", "ctfmon.exe", "conhost.exe", "RuntimeBroker.exe", "ApplicationFrameHost.exe", "ShellExperienceHost.exe",
            "StartMenuExperienceHost.exe", "SearchHost.exe", "SearchApp.exe", "TextInputHost.exe", "UserOOBEBroker.exe", "WUDFHost.exe",
            "WUDFCompanionHost.exe", "dasHost.exe", "audiodg.exe", "atieclxx.exe", "rdpclip.exe", "AtBroker.exe", "SecurityHealthSystray.exe"
        };

        static bool Among(string[] list, string name) { return Array.Exists(list, delegate(string x) { return string.Equals(x, name, StringComparison.OrdinalIgnoreCase); }); }

        static ProcessAnswer No(string why) { return new ProcessAnswer(ProcessAnswer.Never, why, false); }

        public static ProcessAnswer Judge(ProcessFacts f)
        {
            if (f.Pid <= 4 || (f.Program == null && Among(Kernel, f.Name))) return No("To jądro Windowsa, a nie program. Bez niego komputer nie działa.");
            if (f.Ours || Among(Own, f.Name)) return No("To część programu RegulatedSpace. Kończy się razem z nim.");
            if (f.Guard != null && f.Guard.Id == Guarded.Security) return No("To część zabezpieczeń komputera. Program nigdy ich nie kończy.");
            bool windows = f.Program != null && f.Program.StartsWith(f.Windows + "\\", StringComparison.OrdinalIgnoreCase);
            if (f.Services.Count > 0) return No(OfServices(f.Services));
            if ((windows || f.Program == null) && Among(OfSession, f.Name)) return No("To część Windowsa, od której zależy pulpit, logowanie albo sprzęt. Program jej nie kończy.");
            if (windows && f.Program.IndexOf("\\DriverStore\\", StringComparison.OrdinalIgnoreCase) > 0) return No("To część sterownika, na przykład karty graficznej. Program jej nie kończy.");
            if (f.Critical) return No("Bez tego procesu Windows przestaje działać i komputer uruchamia się ponownie.");
            if (f.Shielded) return No("Windows chroni ten proces i nikomu nie pozwala go zakończyć.");
            if (f.Program == null) return No("Windows nie podał pliku tego procesu, więc nie wiadomo, co przestałoby działać.");
            // The setup of the next Windows works from a folder of its own.
            if ((windows || f.OfWindows) && f.Session == 0) return No("To część Windowsa, która działa w tle. Program jej nie kończy.");
            if (f.Network && !f.Allowed) return No("To program z sieci, który działa z prawami administratora albo na innym koncie. RegulatedSpace nie sięga do sieci z takimi prawami, więc go nie kończy.");
            bool unknown = f.Guard != null && f.Guard.IsUnknown;
            if (unknown && (f.Allowed || !f.JudgedAgain)) return new ProcessAnswer(ProcessAnswer.Never, f.Guard.Warning, false) { Code = Codes.Busy };
            if (f.Guard != null && !unknown) return new ProcessAnswer(ProcessAnswer.Never, "Tego programu RegulatedSpace nie kończy na siłę. Możesz go tylko poprosić o zamknięcie.", true);
            if (f.Allowed) return new ProcessAnswer(ProcessAnswer.Yes, null, true);
            return new ProcessAnswer(ProcessAnswer.Consent, "Ten proces działa z prawami administratora albo na innym koncie, więc Windows zapyta o zgodę.", true);
        }

        static string OfServices(List<string> names)
        {
            return names.Count == 1
                ? "To proces usługi „" + names[0] + "”. Co można z nią zrobić, jest na liście usług."
                : "To proces usług " + Words.Listed(names) + ". Co można z nimi zrobić, jest na liście usług.";
        }
    }
}
