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
                new[] { "SecurityHealthSystray.exe", "SecurityHealthService.exe", "MsMpEng.exe" },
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

        /// <summary>null = an ordinary program. Any of the four may be unknown; one that fits is enough.</summary>
        public static Guarded Find(string service, string program, string command, string publisher)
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
        public static Guarded Stricter(Guarded a, Guarded b) { return a == null || (b != null && b.Id == Security) ? b : a; }

        public JObj ToJson() { return new JObj().Set("id", Id).Set("warning", Warning); }
    }
}
