// The client's end of the pipe to the service (the agent and rs-setup). Before the first line it proves who is on the other
// side: a program of the user's account could have made a pipe of this name while the service was not running.
using System;
using System.ComponentModel;
using System.Diagnostics;
using System.IO.Pipes;
using System.Runtime.InteropServices;
using System.Security.Principal;
using System.Threading;
using Microsoft.Win32.SafeHandles;

namespace RegulatedSpace
{
    public static class PipeLink
    {
        /// <summary>
        /// What a client may do with the pipe: read, write and wait. Without FILE_CREATE_PIPE_INSTANCE (4), which hides in
        /// GENERIC_WRITE: with it the user's programs could add their own instance and answer in place of the service.
        /// </summary>
        public const uint ClientRights = 0x12019B;
        const string LocalSystem = "S-1-5-18";
        const int ERROR_FILE_NOT_FOUND = 2, ERROR_ACCESS_DENIED = 5, ERROR_PIPE_BUSY = 231;

        /// <summary>Starts the service when needed and connects; throws a Refusal with a sentence for the window.</summary>
        public static NamedPipeClientStream Connect(int timeoutMs)
        {
            Stopwatch time = Stopwatch.StartNew();
            string name = "\\\\.\\pipe\\" + Names.Pipe;
            while (true)
            {
                uint pid = ServiceControl.EnsureRunning(timeoutMs);
                // The service works in the client's registry and folders as the client. Tracking: the other end gets the client's
                // identity only with a line it has read, so before Prove a foreign pipe has nothing to act with.
                SafeFileHandle h = Native.CreateFile(name, ClientRights, 0, IntPtr.Zero, Native.OPEN_EXISTING,
                    Native.FILE_FLAG_OVERLAPPED | Native.SECURITY_SQOS_PRESENT | Native.SECURITY_IMPERSONATION | Native.SECURITY_CONTEXT_TRACKING, IntPtr.Zero);
                if (!h.IsInvalid)
                {
                    try
                    {
                        Prove(h, pid);
                        // The stream takes the handle over; the first wrapper must not close it.
                        NamedPipeClientStream s = new NamedPipeClientStream(PipeDirection.InOut, true, true, new SafePipeHandle(h.DangerousGetHandle(), true));
                        h.SetHandleAsInvalid();
                        return s;
                    }
                    catch
                    {
                        h.Dispose();
                        throw;
                    }
                }
                int e = Marshal.GetLastWin32Error();
                h.Dispose();
                if (e == ERROR_ACCESS_DENIED) throw new Refusal(Codes.Refused, "Pomocnik nie przyjmuje połączeń z tego konta Windowsa.");
                // Not there: the service is just ending after its last client. Busy: between two instances of the pipe.
                if ((e != ERROR_FILE_NOT_FOUND && e != ERROR_PIPE_BUSY) || time.ElapsedMilliseconds > timeoutMs)
                    throw new Refusal(Codes.Failed, "Nie udało się połączyć z usługą pomocnika: " + new Win32Exception(e).Message);
                if (e == ERROR_PIPE_BUSY) Native.WaitNamedPipe(name, 1000);
                else Thread.Sleep(100);
            }
        }

        static void Prove(SafeFileHandle pipe, uint servicePid)
        {
            uint pid;
            if (!Native.GetNamedPipeServerProcessId(pipe, out pid) || pid != servicePid || OwnerOf(pipe) != LocalSystem)
                throw new Refusal(Codes.Refused, ExitCode.Text(ExitCode.ServicePipe));
        }

        /// <summary>The number of the process could be reused; a program without rights cannot make anything owned by Windows itself.</summary>
        static string OwnerOf(SafeFileHandle pipe)
        {
            SecurityIdentifier owner = Folders.SecurityOf(pipe, 1).Owner;
            return owner == null ? null : owner.Value;
        }
    }
}
