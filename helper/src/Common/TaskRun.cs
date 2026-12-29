// How a task of the scheduler stands (Scheduler.RunOf). Pure, so that what follows from it can be tried without Windows.
namespace RegulatedSpace
{
    /// <summary>How a task stands and how it last ended, in the numbers of Windows.</summary>
    public struct TaskRun
    {
        public const int Disabled = 1, Queued = 2, Running = 4;
        /// <summary>SCHED_S_TASK_HAS_NOT_RUN: it has never started.</summary>
        public const int Never = 0x41303;
        public int State, Result;
    }
}
