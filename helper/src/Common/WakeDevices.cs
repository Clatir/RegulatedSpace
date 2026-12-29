// The devices that may wake this computer, one by one. Windows' own tool knows them only by their names, and two mice of the
// same model have the same one; here each is the very device in its socket (the number Windows gives it).
using System;
using System.Collections;
using System.Collections.Generic;
using System.Reflection;
using System.Runtime.InteropServices;
using System.Text;

namespace RegulatedSpace
{
    public sealed class WakeDevice
    {
        /// <summary>The instance id, as the Device Manager shows it.</summary>
        public string Id;
        public string Name;
        /// <summary>What the thing calls itself on its cable („Gaming Mouse”), when `Name` is only its kind; null = nothing more is known.</summary>
        public string Model;
        public bool Armed;
    }

    public static class WakeDevices
    {
#if RS_TEST
        // No device of a virtual machine may wake it. This switch („may be put to sleep”) has the same shape and stands in for it.
        const string Class = "MSPower_DeviceEnable";
#else
        const string Class = "MSPower_DeviceWakeEnable";
#endif
#if RS_TEST
        public static int StallMs;
        public static string Away;
#endif
        const int NotSupported = unchecked((int)0x8004100C), NotFound = unchecked((int)0x80041002);
        const int Most = 500;

        [StructLayout(LayoutKind.Sequential)]
        struct DEVPROPKEY
        {
            public Guid Set;
            public uint Id;
            public DEVPROPKEY(string set, uint id) { Set = new Guid(set); Id = id; }
        }

        [DllImport("cfgmgr32.dll", CharSet = CharSet.Unicode)] static extern int CM_Locate_DevNodeW(out uint node, string id, uint flags);
        [DllImport("cfgmgr32.dll")] static extern int CM_Get_Parent(out uint parent, uint node, uint flags);
        [DllImport("cfgmgr32.dll")] static extern int CM_Get_DevNode_PropertyW(uint node, ref DEVPROPKEY key, out uint type, byte[] value, ref uint size, uint flags);

        static object Get(object of, string name) { return of.GetType().InvokeMember(name, BindingFlags.GetProperty, null, of, null); }
        static object Call(object of, string name, params object[] given) { return of.GetType().InvokeMember(name, BindingFlags.InvokeMethod, null, of, given); }

        /// <summary>Every switch of the drivers; `each` gives false when it has seen enough.</summary>
        static void Visit(Func<string, object, bool> each)
        {
#if RS_TEST
            System.Threading.Thread.Sleep(StallMs);
#endif
            object locator = Activator.CreateInstance(Type.GetTypeFromProgID("WbemScripting.SWbemLocator", true));
            try
            {
                object found = Call(Call(locator, "ConnectServer", ".", "root\\wmi"), "InstancesOf", Class);
                int n = 0;
                foreach (object row in (IEnumerable)found)
                {
                    string id = IdOf(Get(row, "InstanceName") as string);
#if RS_TEST
                    if (id == Away) continue;
#endif
                    if (id != null && (!each(id, row) || ++n == Most)) return;
                }
            }
            catch (TargetInvocationException e)
            {
                COMException inner = e.InnerException as COMException;
                if (inner == null) throw;
                if (!None(inner)) throw inner;
            }
            // The list is only made while it is gone through.
            catch (COMException e) { if (!None(e)) throw; }
            finally { Marshal.ReleaseComObject(locator); }
        }

        /// <summary>No driver has such a switch.</summary>
        static bool None(COMException e) { return e.ErrorCode == NotSupported || e.ErrorCode == NotFound; }

        /// <summary>WMI puts „_0” behind the number of the device.</summary>
        static string IdOf(string instance)
        {
            int at = instance == null ? -1 : instance.LastIndexOf('_');
            if (at <= 0 || at == instance.Length - 1) return null;
            for (int i = at + 1; i < instance.Length; i++) if (instance[i] < '0' || instance[i] > '9') return null;
            return instance.Substring(0, at);
        }

        public static List<WakeDevice> All()
        {
            List<WakeDevice> all = new List<WakeDevice>();
            Visit(delegate(string id, object row)
            {
                uint node;
                if (CM_Locate_DevNodeW(out node, id, 0) != 0) return true;
                WakeDevice d = new WakeDevice();
                d.Id = id;
                d.Name = Property(node, new DEVPROPKEY("b725f130-47ef-101a-a5f1-02608c9eebac", 10)) ?? id;
                d.Model = Model(node, d.Name);
                d.Armed = Convert.ToBoolean(Get(row, "Enable"));
                all.Add(d);
                return true;
            });
            all.Sort(delegate(WakeDevice a, WakeDevice b)
            {
                int c = string.Compare(a.Name, b.Name, StringComparison.CurrentCultureIgnoreCase);
                return c != 0 ? c : string.CompareOrdinal(a.Id, b.Id);
            });
            return all;
        }

        /// <summary>A mouse is „HID-compliant mouse”; the name it was sold under lies on the receiver or the plug above it.</summary>
        static string Model(uint node, string name)
        {
            const int above = 3;
            for (int i = 0; i <= above; i++)
            {
                string s = Property(node, new DEVPROPKEY("540b947e-8b40-45bc-a8a2-6a0b894cbda2", 4));
                if (s != null) return string.Equals(s, name, StringComparison.OrdinalIgnoreCase) ? null : s;
                if (CM_Get_Parent(out node, node, 0) != 0) break;
            }
            return null;
        }

        static string Property(uint node, DEVPROPKEY key)
        {
            const uint text = 0x12;
            byte[] b = new byte[2048];
            uint size = (uint)b.Length, type;
            if (CM_Get_DevNode_PropertyW(node, ref key, out type, b, ref size, 0) != 0 || type != text) return null;
            string s = Encoding.Unicode.GetString(b, 0, (int)size);
            int end = s.IndexOf('\0');
            s = (end < 0 ? s : s.Substring(0, end)).Trim();
            return s.Length == 0 ? null : s;
        }

        static Refusal Gone() { return new Refusal(Codes.Changed, "Tego urządzenia nie ma teraz w komputerze, więc nie wiadomo, czy ta zmiana jest jeszcze w mocy. Podłącz je w to samo gniazdo i spróbuj jeszcze raz."); }

        public static bool Armed(string id)
        {
            bool? armed = null;
            Visit(delegate(string found, object row)
            {
                if (!string.Equals(found, id, StringComparison.OrdinalIgnoreCase)) return true;
                armed = Convert.ToBoolean(Get(row, "Enable"));
                return false;
            });
            if (armed == null) throw Gone();
            return armed.Value;
        }

        /// <summary>This one device alone.</summary>
        public static void Set(string id, bool on)
        {
            bool found = false;
            Visit(delegate(string one, object row)
            {
                if (!string.Equals(one, id, StringComparison.OrdinalIgnoreCase)) return true;
                found = true;
                row.GetType().InvokeMember("Enable", BindingFlags.SetProperty, null, row, new object[] { on });
                Call(row, "Put_");
                return false;
            });
            if (!found) throw Gone();
            if (Armed(id) != on) throw new Refusal(Codes.Failed, "Sterownik tego urządzenia nie przyjął zmiany. Zostało tak, jak było.");
        }
    }
}
