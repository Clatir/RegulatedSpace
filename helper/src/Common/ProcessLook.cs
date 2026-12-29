// The facts about a process ProcessRules needs, read from the process itself while it is held.
using System;
using System.Collections.Generic;

namespace RegulatedSpace
{
    public static class ProcessLook
    {
        /// <summary>For a program with rights of its own: what is there, whoever may end it.</summary>
        public static ProcessFacts At(HeldProcess p, List<ServiceNow> services)
        {
            ProcessFacts f = Of(p.Pid, null, p.Program, p.Package, services);
            f.Critical = p.Critical;
            f.Shielded = p.Shielded;
            return f;
        }

        /// <summary>`name` null = the one of the file.</summary>
        public static ProcessFacts Of(long pid, string name, string program, string package, List<ServiceNow> services)
        {
            ProcessFacts f = new ProcessFacts();
            uint session;
            f.Pid = pid;
            f.Program = program;
            f.Name = name ?? (program == null ? "" : program.Substring(program.LastIndexOf('\\') + 1));
            f.Windows = Places.Windows;
            f.Session = Native.ProcessIdToSessionId((uint)pid, out session) ? session : uint.MaxValue;
            foreach (ServiceNow s in services) if (s.Pid == pid) f.Services.Add(s.Name);
            Whose(f, ProgramFile.OnDisk(program) ? ProgramFile.MakerOf(program) : Maker.Unread, package);
            return f;
        }

        /// <summary>What its file and its package say. The same for everybody who judges it.</summary>
        public static void Whose(ProcessFacts f, Maker maker, string package)
        {
            f.OfWindows = maker.OfWindows;
            f.Network = ProgramFile.OnNetwork(f.Program);
            f.Guard = Guarded.OfProcess(f.Program ?? f.Name, maker, package);
        }
    }
}
