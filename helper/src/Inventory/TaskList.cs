// tasks.list: the scheduled tasks, hidden ones too (D18). Asked from the Task Scheduler itself, which gives an ordinary
// account the tasks it may see; how many it holds back is not known, so the list says whose it is.
using System;
using System.Collections.Generic;
using System.Reflection;
using System.Runtime.InteropServices;

namespace RegulatedSpace
{
    public static class TaskList
    {
        const int WithHidden = 1, Running = 4;
        const int TriggerBoot = 8, TriggerLogon = 9;
        const int ActionExec = 0, ActionCom = 5;

        static object Get(object o, string name) { return o.GetType().InvokeMember(name, BindingFlags.GetProperty, null, o, null); }
        static object Call(object o, string name, params object[] args) { return o.GetType().InvokeMember(name, BindingFlags.InvokeMethod, null, o, args); }
        static object Item(object list, int i) { return list.GetType().InvokeMember("Item", BindingFlags.GetProperty, null, list, new object[] { i }); }
        static int Count(object list) { return Convert.ToInt32(Get(list, "Count")); }

        /// <summary>The scheduler answers several questions at once, and nearly all of the time goes for waiting until it tells what a task is.</summary>
        const int AskedAtOnce = 4;

        /// <summary>A task and the folder it was found in, or a gap in the list: what could not be read stays in its place.</summary>
        sealed class Found
        {
            public object Task;
            public string Folder, Gap;
            public JObj Row;
        }

        public static void Fill(JObj r)
        {
            List<Found> all = new List<Found>();
            object service = Activator.CreateInstance(Type.GetTypeFromProgID("Schedule.Service"));
            try
            {
                Call(service, "Connect");
                Folder(Call(service, "GetFolder", "\\"), all);
                AtOnce.Each(all.Count, AskedAtOnce, delegate(int i) { Ask(all[i]); });
            }
            finally { Marshal.ReleaseComObject(service); }
            List<object> entries = new List<object>(), gaps = new List<object>();
            foreach (Found f in all)
                if (f.Gap != null) gaps.Add(f.Gap);
                else entries.Add(f.Row);
            r.Set("entries", entries).Set("gaps", gaps);
        }

        static void Ask(Found f)
        {
            if (f.Gap != null) return;
            string name = null;
            try
            {
                name = (string)Get(f.Task, "Path");
                f.Row = Row(f.Task);
            }
            catch (TargetInvocationException) { f.Gap = name == null ? Nameless(f) : "Zadanie „" + name + "” ma opis, którego nie da się odczytać."; }
            catch (COMException) { f.Gap = Nameless(f); }
        }

        static string Nameless(Found f) { return "Jednego z zadań w folderze „" + f.Folder + "” nie da się odczytać."; }

        static void Folder(object folder, List<Found> all)
        {
            string path = (string)Get(folder, "Path");
            try
            {
                object tasks = Call(folder, "GetTasks", WithHidden);
                for (int i = 1; i <= Count(tasks); i++) all.Add(new Found { Task = Item(tasks, i), Folder = path });
                object folders = Call(folder, "GetFolders", 0);
                for (int i = 1; i <= Count(folders); i++) Folder(Item(folders, i), all);
            }
            catch (TargetInvocationException) { all.Add(new Found { Gap = "Windows nie pozwala odczytać zadań w folderze „" + path + "”." }); }
        }

        /// <summary>The scheduler writes „never” as a date of 1899 or 1999.</summary>
        static object Ms(object date)
        {
            if (!(date is DateTime) || ((DateTime)date).Year < 2000) return null;
            return (long)(((DateTime)date).ToUniversalTime() - new DateTime(1970, 1, 1, 0, 0, 0, DateTimeKind.Utc)).TotalMilliseconds;
        }

        static JObj Row(object task)
        {
            string path = (string)Get(task, "Path");
            object definition = Get(task, "Definition");
            string command = null, program = null;
            object actions = Get(definition, "Actions");
            for (int i = 1; i <= Count(actions) && command == null; i++)
            {
                object a = Item(actions, i);
                int type = Convert.ToInt32(Get(a, "Type"));
                if (type == ActionExec)
                {
                    string file = Get(a, "Path") as string ?? "", arguments = Get(a, "Arguments") as string ?? "";
                    // The path of an action may have quotes of its own and may have none despite spaces.
                    program = ProgramFile.Of(file.IndexOf('"') >= 0 ? file : "\"" + file + "\"");
                    command = arguments.Length == 0 ? file : file + " " + arguments;
                }
                else if (type == ActionCom) command = "{COM} " + Get(a, "ClassId");
            }
            bool atStart = false;
            object triggers = Get(definition, "Triggers");
            for (int i = 1; i <= Count(triggers); i++)
            {
                object t = Item(triggers, i);
                int type = Convert.ToInt32(Get(t, "Type"));
                if ((type == TriggerBoot || type == TriggerLogon) && Convert.ToBoolean(Get(t, "Enabled"))) atStart = true;
            }
            Maker maker = ProgramFile.MakerOf(program);
            Guarded guard = Guarded.Stricter(Guarded.Find(null, program, ProgramFile.LongIn(command), maker), Guarded.Find(null, null, path, Maker.Nobody));
            return new JObj().Set("id", "task:" + path).Set("name", (string)Get(task, "Name")).Set("program", program).Set("publisher", maker.Name)
                .Set("protected", guard == null ? null : guard.ToJson()).Set("changeId", null)
                .Set("path", path).Set("command", command).Set("enabled", Convert.ToBoolean(Get(task, "Enabled")))
                .Set("running", Convert.ToInt32(Get(task, "State")) == Running)
                .Set("hidden", Convert.ToBoolean(Get(Get(definition, "Settings"), "Hidden")))
                .Set("microsoft", path.StartsWith("\\Microsoft\\", StringComparison.OrdinalIgnoreCase)).Set("atStart", atStart)
                .Set("lastRun", Ms(Get(task, "LastRunTime"))).Set("nextRun", Ms(Get(task, "NextRunTime")));
        }
    }
}
