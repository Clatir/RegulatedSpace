// Where rs-agent.exe begins: for the window it is the agent (AgentMain.cs), for the scheduler the measurement of a start. Apart,
// because the second one is installed with the helper and only what it uses counts into the helper's version
// (scripts/helper-programs.mjs): a new command of the window is no reason to ask for Windows' consent again.
namespace RegulatedSpace
{
    public static class AgentStart
    {
        public static int Main(string[] args)
        {
            Hardening.Culture();
            return args.Length > 0 && args[0] == BootRunTask.Argument ? BootRun.Run(args) : AgentProgram.Run(args);
        }
    }
}
