// What tells one run of Windows from the next: a key of the registry Windows forgets when it is started anew. „Zamknij” with
// the fast start only puts Windows to sleep, services and this key alike, so that a service stopped before it still is.
using System;
using Microsoft.Win32;

namespace RegulatedSpace
{
    public static class WindowsRun
    {
        const string Id = "Id";

        /// <summary>Within ChangeJournal.Alone: two programs would each make a number of their own.</summary>
        public static string Now()
        {
            using (RegistryKey root = RegistryKey.OpenBaseKey(RegistryHive.LocalMachine, RegistryView.Registry64))
            using (RegistryKey k = root.CreateSubKey(Signature.Home + "\\Session", RegistryKeyPermissionCheck.ReadWriteSubTree, RegistryOptions.Volatile))
            {
                string id = k.GetValue(Id) as string;
                if (id == null) k.SetValue(Id, id = Guid.NewGuid().ToString("N"));
                return id;
            }
        }
    }
}
