// The Task Scheduler of Windows, asked by the service and, when the helper is removed, by rs-setup. Tasks are named by their
// full path (`\Folder\Task`); the text of a task's definition is what the journal keeps and compares.
using System;
using System.Collections.Generic;
using System.IO;
using System.Reflection;
using System.Runtime.InteropServices;
using System.Security.AccessControl;
using System.Security.Principal;
using System.Threading;
using Microsoft.Win32.SafeHandles;

namespace RegulatedSpace
{
    public sealed class TaskFacts
    {
        public string Path, Name, Xml;
        public bool Enabled;
        /// <summary>The program and the whole command of each action.</summary>
        public List<string[]> Actions = new List<string[]>();
    }

    public static class Scheduler
    {
        /// <summary>It answers several questions at once, and nearly all of the time goes for waiting until it tells what a task is.</summary>
        public const int AskedAtOnce = 4;
        const int WithHidden = 1, Create = 2, InteractiveToken = 3, OfGroup = 4, ActionExec = 0, ActionCom = 5;
        static readonly Guid Class = new Guid("0f87369f-a4e5-4cfc-bd3e-73e6154572dd");

        /// <summary>The folder of the tasks this program makes.</summary>
        public const string Own = "\\" + Names.Folder;

        static object Do(object o, string name, BindingFlags how, params object[] args)
        {
            try { return o.GetType().InvokeMember(name, how, null, o, args); }
            catch (TargetInvocationException e)
            {
                // The reason itself, not „an exception has been thrown by the target of an invocation”.
                if (e.InnerException != null) throw e.InnerException;
                throw;
            }
        }
        static object Get(object o, string name) { return Do(o, name, BindingFlags.GetProperty); }
        static object Call(object o, string name, params object[] args) { return Do(o, name, BindingFlags.InvokeMethod, args); }

        static object Root()
        {
            object service = Activator.CreateInstance(Type.GetTypeFromCLSID(Class));
            Call(service, "Connect");
            return Call(service, "GetFolder", "\\");
        }

        /// <summary>A path with nothing in it that could mean another task than the one written.</summary>
        public static bool ValidPath(string path)
        {
            if (path == null || path.Length < 2 || path.Length > 1000 || path[0] != '\\') return false;
            foreach (char c in path) if (c == '/' || c == ':' || char.IsControl(c)) return false;
            foreach (string part in path.Substring(1).Split('\\')) if (part.Length == 0 || part.Trim(' ', '.').Length == 0) return false;
            return true;
        }

        static object Find(string path)
        {
            if (!ValidPath(path)) throw new Refusal(Codes.Argument, "Nieprawidłowa ścieżka zadania.");
            try { return Call(Root(), "GetTask", path); }
            catch (FileNotFoundException) { return null; }
            catch (DirectoryNotFoundException) { return null; }
        }

        /// <summary>null = there is no such task.</summary>
        public static string Xml(string path)
        {
#if RS_TEST
            // The scheduler keeps a good copy in its memory, so a test cannot spoil a task for real.
            if (File.Exists(Places.Data + "\\zadania-nieczytelne")) throw new COMException("The task image is corrupt or has been tampered with.", unchecked((int)0x80041321));
#endif
            object task = Find(path);
            return task == null ? null : (string)Get(task, "Xml");
        }

        public static bool Enabled(string path)
        {
            object task = Find(path);
            return task != null && Convert.ToBoolean(Get(task, "Enabled"));
        }

        public static TaskFacts Read(string path)
        {
            object task = Find(path);
            if (task == null) return null;
            TaskFacts f = new TaskFacts();
            f.Path = (string)Get(task, "Path");
            f.Name = (string)Get(task, "Name");
            f.Xml = (string)Get(task, "Xml");
            f.Enabled = Convert.ToBoolean(Get(task, "Enabled"));
            object actions = Get(Get(task, "Definition"), "Actions");
            // Anybody may write an action, also one that leads through a link to a network.
            RealPlace places = new RealPlace(true);
            for (int i = 1; i <= Convert.ToInt32(Get(actions, "Count")); i++)
            {
                object a = Do(actions, "Item", BindingFlags.GetProperty, i);
                int type = Convert.ToInt32(Get(a, "Type"));
                if (type == ActionExec)
                {
                    string file = Get(a, "Path") as string ?? "", arguments = Get(a, "Arguments") as string ?? "";
                    // The path of an action may have quotes of its own and may have none despite spaces.
                    string program = ProgramFile.Of(file.IndexOf('"') >= 0 ? file : "\"" + file + "\"", places);
                    f.Actions.Add(new[] { program ?? CommandLine.Named("\"" + file.Trim('"') + "\""), arguments.Length == 0 ? file : file + " " + arguments, program });
                }
                else if (type == ActionCom) f.Actions.Add(new[] { null, "{COM} " + Get(a, "ClassId"), null });
            }
            return f;
        }

        /// <summary>Of every action of an enabled task that starts a program: the name of the task, the program, its arguments and the folder it starts in, as they are written. `whole` = every task could be read.</summary>
        public static List<string[]> Commands(out bool whole)
        {
            List<object> tasks = new List<object>();
            Tasks(Root(), tasks);
            return Commands(tasks, out whole);
        }

        static List<string[]> Commands(List<object> tasks, out bool whole)
        {
            List<string[]>[] found = new List<string[]>[tasks.Count];
            string[] errors = new string[tasks.Count];
            Ask(tasks.Count, delegate(int i) { return (errors[i] = Add(tasks[i], found[i] = new List<string[]>())) == null; });
            List<string[]> all = new List<string[]>();
            foreach (List<string[]> one in found) all.AddRange(one);
            whole = true;
            foreach (string error in errors)
                if (error != null)
                {
                    whole = false;
                    Log.Warn("zaplanowane zadanie: " + error);
                }
            return all;
        }

        /// <summary>`ask`: false = this one could not be read. It is asked once more, alone, so that no task is missed only because others were asked beside it.</summary>
        public static void Ask(int count, Predicate<int> ask)
        {
            bool[] again = new bool[count];
            AtOnce.Each(count, AskedAtOnce, delegate(int i) { again[i] = !ask(i); });
            for (int i = 0; i < count; i++) if (again[i]) ask(i);
        }

        static void Tasks(object folder, List<object> all)
        {
            object tasks = Call(folder, "GetTasks", WithHidden);
            for (int i = 1; i <= Convert.ToInt32(Get(tasks, "Count")); i++) all.Add(Do(tasks, "Item", BindingFlags.GetProperty, i));
            object folders = Call(folder, "GetFolders", 0);
            for (int i = 1; i <= Convert.ToInt32(Get(folders, "Count")); i++) Tasks(Do(folders, "Item", BindingFlags.GetProperty, i), all);
        }

        /// <summary>null, or why not all of it could be read.</summary>
        static string Add(object task, List<string[]> all)
        {
            try
            {
                if (!Convert.ToBoolean(Get(task, "Enabled"))) return null;
                object actions = Get(Get(task, "Definition"), "Actions");
                for (int k = 1; k <= Convert.ToInt32(Get(actions, "Count")); k++)
                {
                    object a = Do(actions, "Item", BindingFlags.GetProperty, k);
                    if (Convert.ToInt32(Get(a, "Type")) == ActionExec) all.Add(new[] { (string)Get(task, "Name"), Get(a, "Path") as string ?? "", Get(a, "Arguments") as string ?? "", Get(a, "WorkingDirectory") as string ?? "" });
                }
                return null;
            }
            // One that is gone, or has a definition Windows itself cannot read, does not run, and says nothing of the others.
            catch (COMException e) { return e.Message; }
            catch (IOException e) { return e.Message; }
            catch (UnauthorizedAccessException e) { return e.Message; }
        }

#if RS_TEST
        /// <summary>A task as the scheduler gives it, which does not answer the first `silent` times it is asked.</summary>
        public sealed class SilentTask
        {
            public sealed class Lot
            {
                public object[] All;
                public int Count { get { return All.Length; } }
                public object this[int i] { get { return All[i - 1]; } }
            }
            public sealed class Of { public Lot Actions { get; set; } }
            public sealed class Start
            {
                public int Type { get { return ActionExec; } }
                public string Path { get; set; }
                public string Arguments { get { return null; } }
                public string WorkingDirectory { get { return null; } }
            }

            public int Silent;
            public string Name { get; set; }
            public bool Enabled { get { return true; } }
            public Of Definition
            {
                get
                {
                    if (Silent-- > 0) throw new COMException("zajęty", unchecked((int)0x8001010A));
                    return new Of { Actions = new Lot { All = new object[] { new Start { Path = Name + ".exe" } } } };
                }
            }
        }

        /// <summary>The programs of eight tasks: one of them answers only when asked again, one never.</summary>
        public static string SelfTest()
        {
            List<object> tasks = new List<object>();
            for (int i = 0; i < 8; i++) tasks.Add(new SilentTask { Name = "z" + i, Silent = i == 2 ? 1 : 0 });
            bool all, some;
            string first = Programs(Commands(tasks, out all));
            ((SilentTask)tasks[2]).Silent = 1;
            ((SilentTask)tasks[5]).Silent = int.MaxValue;
            string second = Programs(Commands(tasks, out some));
            return first + (all ? " wszystkie; " : " nie wszystkie; ") + second + (some ? " wszystkie" : " nie wszystkie");
        }

        static string Programs(List<string[]> found) { return string.Join(" ", found.ConvertAll(delegate(string[] c) { return c[1]; }).ToArray()); }
#endif

        /// <summary>The file of a task by its disk, not by a letter, which means to the client whatever the client wants it to.</summary>
        public static string FileOf(string path)
        {
            return Volumes.Device(Places.SystemDrive.Substring(0, 1)) + Places.System32.Substring(2) + "\\Tasks" + path;
        }

        /// <summary>
        /// Whether the caller, impersonated, may see the task of this file (FileOf): the file has the rights of the task. A task
        /// hidden from the account is not on the agent's list, so nobody can ask for it in good faith.
        /// </summary>
        public static bool Visible(string file)
        {
            SafeFileHandle h;
            int status = NtFile.Open(null, file, Native.FILE_READ_DATA, NtFile.FILE_OPEN, NtFile.FILE_NON_DIRECTORY_FILE | NtFile.FILE_COMPLETE_IF_OPLOCKED, Native.SHARE_ALL, null, out h);
            if (status >= 0) h.Dispose();
            // Rights are looked at before anybody else's hold on the file.
            return status >= 0 || status == NtFile.STATUS_SHARING_VIOLATION;
        }

        public static void Switch(string path, bool on)
        {
            object task = Find(path);
            if (task == null) throw new Refusal(Codes.Missing, "Nie ma już zadania „" + path + "”.");
            Do(task, "Enabled", BindingFlags.SetProperty, on);
        }

        /// <summary>Everyone may see what is in it, as in the folders of Windows; only administrators may add and remove.</summary>
        const string OwnRights = "O:BAG:SYD:P(A;OICI;FA;;;SY)(A;OICI;FA;;;BA)(A;OICI;FRFX;;;BU)";

        /// <summary>
        /// Makes sure of the folder. Any account can make one of this name first, and whoever owns the folder can remove the tasks
        /// in it, whatever rights those have; one made before 1.0.0 has the rights of the root, where any account may add tasks.
        /// </summary>
        static void Folder(object root)
        {
            object own = Existing(root);
            if (own == null)
            {
                try { own = Call(root, "CreateFolder", Own, OwnRights); }
                // Somebody was faster: then it is looked at like any other.
                catch (IOException) { own = Existing(root); }
                catch (COMException) { own = Existing(root); }
            }
            if (own != null && Distrust(own) != null)
            {
                Log.Warn("folder zadań: " + Distrust(own) + " – prawa ustawione na nowo");
                Call(own, "SetSecurityDescriptor", OwnRights, 0);
                own = Existing(root);
            }
            if (own == null || Distrust(own) != null) throw new Refusal(Codes.Failed, "Folder zadań „" + Own + "” w Harmonogramie zadań Windowsa należy do innego konta i nie udało się go przejąć.");
        }

        static object Existing(object root)
        {
            try { return Call(root, "GetFolder", Own); }
            catch (FileNotFoundException) { return null; }
            catch (DirectoryNotFoundException) { return null; }
        }

        /// <summary>null = only Windows and administrators can change what is in the folder.</summary>
        static string Distrust(object folder)
        {
            RawSecurityDescriptor sd = new RawSecurityDescriptor((string)Call(folder, "GetSecurityDescriptor", 1 | 2 | 4));
            if (sd.Owner == null || !(sd.Owner.IsWellKnown(WellKnownSidType.LocalSystemSid) || sd.Owner.IsWellKnown(WellKnownSidType.BuiltinAdministratorsSid))) return "obcy właściciel";
            return Folders.Writer(sd);
        }

        /// <summary>Makes a task in the program's own folder. The account (null = every one) may see it and start it, not change it.</summary>
        public static void Make(string path, string xml, string sid)
        {
            object root = Root();
            Folder(root);
            Call(root, "RegisterTask", path, xml, Create, null, null, sid == null ? OfGroup : InteractiveToken, "D:P(A;;FA;;;SY)(A;;FA;;;BA)(A;;FRFX;;;" + (sid ?? "BU") + ")");
        }

        /// <summary>Removes a task of the program, and its folder once nothing is left there.</summary>
        public static void Remove(string path)
        {
            if (!path.StartsWith(Own + "\\", StringComparison.OrdinalIgnoreCase)) throw new Refusal(Codes.Refused, "Program usuwa tylko własne zadania.");
#if RS_TEST
            // In the file: a part of the name of the one that stays; empty = all of them.
            string stays = Places.Data + "\\zadania-zostaja";
            if (File.Exists(stays) && path.IndexOf(File.ReadAllText(stays), StringComparison.Ordinal) >= 0) throw new COMException("Zadanie zostaje na życzenie testu.");
#endif
            object root = Root();
            try { Call(root, "DeleteTask", path, 0); }
            catch (FileNotFoundException) { }
            catch (DirectoryNotFoundException) { }
            try
            {
                object own = Call(root, "GetFolder", Own);
                if (Convert.ToInt32(Get(Call(own, "GetTasks", 1), "Count")) == 0 && Convert.ToInt32(Get(Call(own, "GetFolders", 0), "Count")) == 0) Call(root, "DeleteFolder", Own, 0);
            }
            catch (Exception e) { Log.Warn("folder zadań: " + e.Message); }
        }

        /// <summary>null = there is no such task.</summary>
        public static TaskRun? RunOf(string path)
        {
            object task = Find(path);
            if (task == null) return null;
            TaskRun r = new TaskRun();
            r.State = Convert.ToInt32(Get(task, "State"));
            r.Result = Convert.ToInt32(Get(task, "LastTaskResult"));
            return r;
        }

        /// <summary>Ends what the task has started, when it still works, and removes the task.</summary>
        public static void StopAndRemove(string path)
        {
            object task = Find(path);
            if (task == null) return;
            if (Convert.ToInt32(Get(task, "State")) == TaskRun.Running) Call(task, "Stop", 0);
            Remove(path);
        }

        /// <summary>The tasks in the program's own folder whose names begin so.</summary>
        public static List<string> Named(string prefix)
        {
            List<string> all = new List<string>();
            // Windows keeps each folder of tasks on the disk too, and this is asked at every start of the service.
            if (!Directory.Exists(Places.System32 + "\\Tasks" + Own)) return all;
            object own = Existing(Root());
            if (own == null) return all;
            object tasks = Call(own, "GetTasks", WithHidden);
            for (int i = 1; i <= Convert.ToInt32(Get(tasks, "Count")); i++)
            {
                string name = (string)Get(Do(tasks, "Item", BindingFlags.GetProperty, i), "Name");
                if (name.StartsWith(prefix, StringComparison.OrdinalIgnoreCase)) all.Add(Own + "\\" + name);
            }
            return all;
        }
    }
}
