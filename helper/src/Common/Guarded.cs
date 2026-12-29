// Programs whose change needs a warning of its own (D22): what stops working is said before, not found out after. The agent
// shows the sentence, the service checks the same list again, because the agent's word is only a text.
using System;
using System.Collections.Generic;

namespace RegulatedSpace
{
    public sealed class Guarded
    {
        public readonly string Id, Warning;
        readonly string[] services, folders, files, publishers;

        Guarded(string id, string warning, string[] services, string[] folders, string[] files, string[] publishers)
        {
            Id = id;
            Warning = warning;
            this.services = services;
            this.folders = folders;
            this.files = files;
            this.publishers = publishers;
        }

        static readonly string[] None = new string[0];

        public const string Security = "zabezpieczenia";
        /// <summary>Its file could not be read, and with it who made it: it may be security, so nothing is done to it.</summary>
        static readonly Guarded Unknown = new Guarded("nie-wiadomo", "Nie udało się odczytać pliku tego programu, więc nie wiadomo, czy to zabezpieczenia komputera. RegulatedSpace go nie rusza.",
            None, None, None, None);

        /// <summary>The service does not look for its file. Such an entry can still be switched off, but only after a word that nobody knows what it is.</summary>
        public static readonly Guarded Afar = new Guarded("poza-zasiegiem", "Plik tego programu leży w sieci albo za dowiązaniem, za które pomocnik nie zagląda, więc nie wiadomo, czy to zabezpieczenia komputera.",
            None, None, None, None);

        static readonly Guarded[] All =
        {
            new Guarded("vanguard", "Bez Vanguarda nie uruchomi się League of Legends ani Valorant, dopóki go nie włączysz i nie uruchomisz komputera ponownie.",
                new[] { "vgc", "vgk" }, new[] { "\\Riot Vanguard\\" }, new[] { "vgtray.exe", "vgc.exe" }, None),
            new Guarded(Security, "To część zabezpieczeń komputera. Bez niej wirusy mogą działać niezauważone.",
                new[] { "WinDefend", "WdNisSvc", "MDCoreSvc", "Sense", "SecurityHealthService", "wscsvc", "mpssvc", "BFE", "webthreatdefsvc", "SgrmBroker", "uhssvc",
                    "a2AntiMalware", "WRSVC", "WRCoreService", "WRSkyClient", "CmdAgent", "vsmon", "NanoServiceMain", "PSUAService", "PandaAgent", "ekrn", "MBAMService", "CSFalconService", "SentinelAgent" },
                new[] { "\\Windows Defender\\", "\\Windows Defender Advanced Threat Protection\\", "\\Microsoft\\Windows Defender\\", "\\Microsoft Update Health Tools\\", "\\Microsoft Security Client\\",
                    "\\ESET\\", "\\Bitdefender\\", "\\Bitdefender Agent\\", "\\Kaspersky Lab\\", "\\Avast Software\\", "\\AVG\\", "\\Avira\\", "\\Malwarebytes\\", "\\McAfee\\", "\\McAfee.com\\", "\\Norton\\", "\\Norton Security\\", "\\Symantec\\", "\\Sophos\\", "\\Trend Micro\\",
                    "\\F-Secure\\", "\\WithSecure\\", "\\G DATA\\", "\\ArcaBit\\", "\\mks_vir\\", "\\Emsisoft Anti-Malware\\", "\\Webroot\\", "\\COMODO\\", "\\Xcitium\\", "\\CheckPoint\\", "\\ZoneAlarm\\", "\\Panda Security\\", "\\CrowdStrike\\", "\\SentinelOne\\",
                    "\\Cylance\\", "\\CarbonBlack\\", "\\DrWeb\\", "\\AhnLab\\", "\\Quick Heal\\", "\\K7 Computing\\", "\\TotalAV\\", "\\BullGuard Ltd\\", "\\VIPRE\\", "\\Fortinet\\", "\\Palo Alto Networks\\", "\\HitmanPro\\", "\\HitmanPro.Alert\\", "\\SUPERAntiSpyware\\", "\\Zemana\\" },
                new[] { "SecurityHealthSystray.exe", "SecurityHealthService.exe", "SecurityHealthHost.exe", "SecHealthUI.exe", "smartscreen.exe", "MsMpEng.exe" },
                new[] { "ESET", "Bitdefender", "Kaspersky", "AO Kaspersky", "Avast", "AVG Technologies", "Avira", "Malwarebytes", "McAfee", "Norton", "Gen Digital", "Symantec", "Sophos", "Trend Micro", "F-Secure", "WithSecure", "G DATA", "ArcaBit", "mks_vir",
                    "Emsisoft", "Webroot", "COMODO", "Xcitium", "Check Point", "Zone Labs", "Panda Security", "CrowdStrike", "SentinelOne", "Sentinel Labs", "Cylance", "Carbon Black", "Trellix", "Musarubra", "FireEye", "Doctor Web", "AhnLab", "Quick Heal", "K7 Computing",
                    "TotalAV", "Protected.net", "BullGuard", "VIPRE", "ThreatTrack", "Fortinet", "Palo Alto Networks", "Cybereason", "Zemana", "SurfRight", "SUPERAntiSpyware", "Adaware", "Lavasoft", "MicroWorld", "Qihoo", "Qihu", "Intego", "Safer-Networking", "TrustPort", "IKARUS", "Heimdal" }),
            new Guarded("onedrive", "OneDrive przestanie synchronizować pliki, więc dane Twoich aplikacji nie trafią do chmury ani na inne urządzenia.",
                new[] { "OneDrive Updater Service" }, new[] { "\\Microsoft\\OneDrive\\", "\\Microsoft OneDrive\\" }, new[] { "OneDrive.exe", "OneDriveSetup.exe", "OneDriveStandaloneUpdater.exe" }, None),
            new Guarded("tailscale", "Komputer zniknie z Twojej sieci Tailscale i nie połączysz się z nim z innych urządzeń.",
                new[] { "Tailscale" }, new[] { "\\Tailscale\\" }, new[] { "tailscale-ipn.exe", "tailscaled.exe" }, None),
            new Guarded("ssh", "Nie połączysz się z tym komputerem przez SSH, a klucze trzeba będzie podawać za każdym razem.",
                new[] { "sshd", "ssh-agent" }, new[] { "\\OpenSSH\\", "\\OpenSSH-Win64\\" }, new[] { "sshd.exe", "ssh-agent.exe" }, None),
            new Guarded("argus", "Argus Monitor steruje wentylatorami. Bez niego działają według ustawień płyty głównej, głośniej albo za wolno.",
                new[] { "ArgusMonitorService" }, new[] { "\\ArgusMonitor\\", "\\Argus Monitor\\" }, new[] { "ArgusMonitor.exe", "ArgusControlService.exe" }, new[] { "Argotronic" }),
            new Guarded("regulatedday", "Regulated Day przestanie pilnować planu dnia do czasu, aż go uruchomisz.",
                None, new[] { "\\Regulated Day\\", "\\regulated-day\\", "\\RegulatedDay\\" }, new[] { "Regulated Day.exe" }, None)
        };

        /// <summary>Microsoft's own apps for security, by the name of the package: Windows' window for it and Microsoft Defender.</summary>
        static readonly string[] SecurityApps = { "Microsoft.SecHealthUI", "Microsoft.Windows.SecHealthUI", "Microsoft.6365217CE6EB4" };

        /// <summary>What never changes, whatever the user has agreed to; null = the warning is enough.</summary>
        public Refusal Never
        {
            get
            {
                if (Id == Security) return new Refusal(Codes.Refused, "To część zabezpieczeń komputera. Program nigdy ich nie zmienia.");
                return IsUnknown ? new Refusal(Codes.Busy, Warning) : null;
            }
        }

        public bool IsUnknown { get { return this == Unknown; } }

        /// <summary>null = an ordinary program. Any of the four may be missing; one that fits is enough.</summary>
        public static Guarded Find(string service, string program, string command, Maker maker)
        {
            Guarded g = Known(service, program, command, maker.Name);
            return maker == Maker.Unread ? Stricter(g, Unknown) : g;
        }

        /// <summary>
        /// A process also has the package it was started from. Windows lets nobody read the files of some games of the Store; the
        /// name of the package then says enough to tell them from security. `program` may be only the name of a file.
        /// </summary>
        public static Guarded OfProcess(string program, Maker maker, string package)
        {
            if (package == null) return Find(null, program, null, maker);
            Guarded security = Array.Find(All, delegate(Guarded g) { return g.Id == Security; });
            return OfSecurity(package, security.publishers) ? security : Known(null, program, null, maker.Name);
        }

        /// <summary>„5A894077.McAfeeSecurity_2.1_x64__…”: a maker's number, what it calls the app, the version.</summary>
        static bool OfSecurity(string package, string[] makers)
        {
            string name = package.Split('_')[0];
            if (Array.Exists(SecurityApps, delegate(string a) { return string.Equals(a, name, StringComparison.OrdinalIgnoreCase); })) return true;
            return Array.Exists(name.Split('.'), delegate(string part)
            {
                return Array.Exists(makers, delegate(string m) { return part.StartsWith(m.Replace(" ", "").Replace(".", ""), StringComparison.OrdinalIgnoreCase); });
            });
        }

        static Guarded Known(string service, string program, string command, string publisher)
        {
            string file = program == null ? null : program.Substring(program.LastIndexOf('\\') + 1);
            foreach (Guarded g in All)
            {
                if (service != null) foreach (string s in g.services) if (string.Equals(s, service, StringComparison.OrdinalIgnoreCase)) return g;
                foreach (string f in g.files) if (file != null && string.Equals(f, file, StringComparison.OrdinalIgnoreCase)) return g;
                foreach (string f in g.folders)
                {
                    if (program != null && program.IndexOf(f, StringComparison.OrdinalIgnoreCase) >= 0) return g;
                    // A program started through another one, for example through cmd.exe or a script.
                    if (command != null && command.IndexOf(f, StringComparison.OrdinalIgnoreCase) >= 0) return g;
                }
                // The beginning of the name: „ESET, spol. s r.o.”, „Avast Software”.
                if (publisher != null) foreach (string p in g.publishers) if (publisher.StartsWith(p, StringComparison.OrdinalIgnoreCase)) return g;
            }
            return null;
        }

        /// <summary>The one that forbids more.</summary>
        public static Guarded Stricter(Guarded a, Guarded b) { return Weight(b) > Weight(a) ? b : a; }

        static int Weight(Guarded g) { return g == null ? 0 : g.Id == Security ? 3 : g.IsUnknown ? 2 : 1; }

        public JObj ToJson() { return new JObj().Set("id", Id).Set("warning", Warning); }
    }
}
