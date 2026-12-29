// One process in one reading of Windows' own table (ProcessSample.cs); every number grows from its birth on.
namespace RegulatedSpace
{
    public sealed class ProcessState
    {
        public long Pid, Parent, Created, CpuTicks, PrivateBytes, ReadBytes, WriteBytes, HardFaults;
        public uint Session;
        public string Name;
    }
}
