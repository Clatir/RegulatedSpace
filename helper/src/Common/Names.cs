// The names that differ between the program and its test build (docs/kontrakty.md 3). A test build can stand beside a real
// one: another service, another pipe, other folders.
namespace RegulatedSpace
{
    public static class Names
    {
#if RS_TEST
        public const bool Test = true;
        public const string Service = "RegulatedSpaceHelperTest";
        public const string Display = "RegulatedSpace – pomocnik (test)";
        public const string Pipe = "RegulatedSpace.Helper.Test";
        public const string Folder = "RegulatedSpace Test";
        /// <summary>The session of events PresentMon opens in Windows: always the same, so that one left behind can be closed.</summary>
        public const string FramesSession = "RegulatedSpaceFramesTest";
        /// <summary>The service ends this long after its last client; short, so that a test can wait for it.</summary>
        public const int IdleMs = 6000;
#else
        public const bool Test = false;
        public const string Service = "RegulatedSpaceHelper";
        public const string Display = "RegulatedSpace – pomocnik";
        public const string Pipe = "RegulatedSpace.Helper";
        public const string Folder = "RegulatedSpace";
        public const string FramesSession = "RegulatedSpaceFrames";
        public const int IdleMs = 60000;
#endif
        public const string ServiceExe = "rs-service.exe";
        public const string AdminExe = "rs-admin.exe";
        public const string AgentExe = "rs-agent.exe";
        public const string SetupExe = "rs-setup.exe";
        /// <summary>Folders in the root of a disk: of the service, and of the agent on a shared folder.</summary>
        public const string Quarantine = "$RegulatedSpace.Quarantine", NetQuarantine = Quarantine + ".siec";
    }
}
