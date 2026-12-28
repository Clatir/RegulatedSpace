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
            ProcessFacts f = Of(p.Pid, null, p.Program, services);
            f.Critical = p.Critical;
            f.Shielded = p.Shielded;
            return f;
        }

        /// <summary>`name` null = the one of the file.</summary>
        public static ProcessFacts Of(long pid, string name, string program, List<ServiceNow> services)
        {
            ProcessFacts f = new ProcessFacts();
            uint session;
            f.Pid = pid;
            f.Program = program;
            f.Name = name ?? (program == null ? "" : program.Substring(program.LastIndexOf('\\') + 1));
            f.Windows = Places.Windows;
            f.Session = Native.ProcessIdToSessionId((uint)pid, out session) ? session : uint.MaxValue;
            foreach (ServiceNow s in services) if (s.Pid == pid) f.Services.Add(s.Name);
            f.Guard = Guarded.Find(null, program ?? name, null, OfThisComputer(program) ? ProgramFile.MakerOf(program) : Maker.Unread);
            return f;
        }

        /// <summary>A program may run from a network; its file is not opened then, because that would greet the server as Windows itself.</summary>
        static bool OfThisComputer(string program)
        {
            return program != null && program.Length > 3 && program[1] == ':' && Native.GetDriveType(program.Substring(0, 3)) != Native.DRIVE_REMOTE;
        }
    }
}
