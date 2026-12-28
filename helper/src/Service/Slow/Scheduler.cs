// The Task Scheduler of Windows, asked by the service. Tasks are named by their full path (`\Folder\Task`); the text of a
// task's definition is what the journal keeps and compares.
using System;
using System.Collections.Generic;
using System.IO;
using System.Reflection;
using System.Runtime.InteropServices;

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
        const int WithHidden = 1, Create = 2, InteractiveToken = 3, ActionExec = 0, ActionCom = 5;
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
            for (int i = 1; i <= Convert.ToInt32(Get(actions, "Count")); i++)
            {
                object a = Do(actions, "Item", BindingFlags.GetProperty, i);
                int type = Convert.ToInt32(Get(a, "Type"));
                if (type == ActionExec)
                {
                    string file = Get(a, "Path") as string ?? "", arguments = Get(a, "Arguments") as string ?? "";
                    // The path of an action may have quotes of its own and may have none despite spaces.
                    string program = ProgramFile.Of(file.IndexOf('"') >= 0 ? file : "\"" + file + "\"");
                    f.Actions.Add(new[] { program ?? CommandLine.Named("\"" + file.Trim('"') + "\""), arguments.Length == 0 ? file : file + " " + arguments, program });
                }
                else if (type == ActionCom) f.Actions.Add(new[] { null, "{COM} " + Get(a, "ClassId"), null });
            }
            return f;
        }

        /// <summary>Of every action that starts a program: the name of the task, the program, its arguments and the folder it starts in, as they are written.</summary>
        public static List<string[]> Commands()
        {
            List<string[]> all = new List<string[]>();
            Commands(Root(), all);
            return all;
        }

        static void Commands(object folder, List<string[]> all)
        {
            object tasks = Call(folder, "GetTasks", WithHidden);
            for (int i = 1; i <= Convert.ToInt32(Get(tasks, "Count")); i++)
            {
                object task = Do(tasks, "Item", BindingFlags.GetProperty, i);
                try
                {
                    object actions = Get(Get(task, "Definition"), "Actions");
                    for (int k = 1; k <= Convert.ToInt32(Get(actions, "Count")); k++)
                    {
                        object a = Do(actions, "Item", BindingFlags.GetProperty, k);
                        if (Convert.ToInt32(Get(a, "Type")) == ActionExec) all.Add(new[] { (string)Get(task, "Name"), Get(a, "Path") as string ?? "", Get(a, "Arguments") as string ?? "", Get(a, "WorkingDirectory") as string ?? "" });
                    }
                }
                // One that is gone, or has a definition Windows itself cannot read, does not run, and says nothing of the others.
                catch (COMException e) { Log.Warn("zaplanowane zadanie: " + e.Message); }
                catch (IOException e) { Log.Warn("zaplanowane zadanie: " + e.Message); }
                catch (UnauthorizedAccessException e) { Log.Warn("zaplanowane zadanie: " + e.Message); }
            }
            object folders = Call(folder, "GetFolders", 0);
            for (int i = 1; i <= Convert.ToInt32(Get(folders, "Count")); i++) Commands(Do(folders, "Item", BindingFlags.GetProperty, i), all);
        }

        /// <summary>
        /// Whether the caller, impersonated, may see this task: its file has the rights of the task. A task hidden from the
        /// account is not on the agent's list, so nobody can ask for it in good faith.
        /// </summary>
        public static bool Visible(string path)
        {
            try
            {
                using (new FileStream(Places.System32 + "\\Tasks" + path, FileMode.Open, FileAccess.Read, FileShare.ReadWrite | FileShare.Delete)) return true;
            }
            catch (UnauthorizedAccessException) { return false; }
            catch (IOException) { return false; }
        }

        public static void Switch(string path, bool on)
        {
            object task = Find(path);
            if (task == null) throw new Refusal(Codes.Missing, "Nie ma już zadania „" + path + "”.");
            Do(task, "Enabled", BindingFlags.SetProperty, on);
        }

        /// <summary>Makes a task in the program's own folder. The account may see it and start it, not change it.</summary>
        public static void Make(string path, string xml, string sid)
        {
            object root = Root();
            try { Call(root, "GetFolder", Own); }
            catch (FileNotFoundException) { Call(root, "CreateFolder", Own, null); }
            catch (DirectoryNotFoundException) { Call(root, "CreateFolder", Own, null); }
            Call(root, "RegisterTask", path, xml, Create, null, null, InteractiveToken, "D:P(A;;FA;;;SY)(A;;FA;;;BA)(A;;FRFX;;;" + sid + ")");
        }

        /// <summary>Removes a task of the program, and its folder once nothing is left there.</summary>
        public static void Remove(string path)
        {
            if (!path.StartsWith(Own + "\\", StringComparison.OrdinalIgnoreCase)) throw new Refusal(Codes.Refused, "Program usuwa tylko własne zadania.");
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
    }
}
