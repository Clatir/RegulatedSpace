// What rs-setup leaves for others in `HKLM\SOFTWARE\<folder of the helper>`: everybody may read it, only an administrator writes.
using System;
using System.Collections.Generic;
using Microsoft.Win32;

namespace RegulatedSpace
{
    public static class SetupNotes
    {
        const string Active = "ActiveChanges", Unknown = "UnknownChanges", Waiting = "JournalsSetAside", LeftTask = "TaskLeft";

        static RegistryKey Root() { return RegistryKey.OpenBaseKey(RegistryHive.LocalMachine, RegistryView.Registry64); }

        static void Put(string name, object value, RegistryValueKind kind)
        {
            using (RegistryKey root = Root())
            using (RegistryKey k = root.CreateSubKey(Signature.Home))
            {
                if (value == null) k.DeleteValue(name, false);
                else k.SetValue(name, value, kind);
                // Before the folder it speaks of is touched.
                k.Flush();
            }
        }

        /// <summary>
        /// After a removal, for the uninstaller of the app, which has no right to look into the journal: how many changes stay in
        /// force; −1 = some may, and nobody can count them.
        /// </summary>
        public static void Changes(int inForce)
        {
            Put(Active, inForce > 0 ? (object)inForce : null, RegistryValueKind.DWord);
            Put(Unknown, inForce < 0 ? (object)1 : null, RegistryValueKind.DWord);
        }

        /// <summary>For the same reader: Windows did not let go of the task that measures a start. The next installation takes it back.</summary>
        public static void Task(bool left) { Put(LeftTask, left ? (object)1 : null, RegistryValueKind.DWord); }

        /// <summary>
        /// Journals in folders that were set aside, whose changes are not all taken over yet: paths below ProgramData. Written
        /// down before the folder is moved, so that an interrupted setup is finished by the next one.
        /// </summary>
        public static string[] Journals()
        {
            using (RegistryKey root = Root())
            using (RegistryKey k = root.OpenSubKey(Signature.Home)) return (k == null ? null : k.GetValue(Waiting) as string[]) ?? new string[0];
        }

        public static void Journal(string path, bool waits)
        {
            List<string> all = new List<string>(Journals());
            all.Remove(path);
            if (waits) all.Add(path);
            Put(Waiting, all.Count == 0 ? null : all.ToArray(), RegistryValueKind.MultiString);
        }
    }
}
