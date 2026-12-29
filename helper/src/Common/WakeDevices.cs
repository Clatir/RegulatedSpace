// The devices that may wake this computer, one by one. Windows' own tool knows them only by their names, and two mice of the
// same model have the same one; here each is the very device in its socket (the number Windows gives it).
using System;
using System.Collections;
using System.Collections.Generic;
using System.Reflection;
using System.Runtime.InteropServices;
using System.Text;
using System.Threading;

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

        /// <summary>
        /// The first question after the start of Windows may take many seconds, and one to a broken WMI has no end. After GiveUpMs
        /// it is said that Windows does not answer.
        /// </summary>
        const int GiveUpMs = 60000;
        /// <summary>For somebody who can do nothing without them; and where the journal of changes waits with them.</summary>
        public const int PatienceMs = 20000, InTurnMs = 4000;
        static readonly OneByOne<List<WakeDevice>> Line = new OneByOne<List<WakeDevice>>(GiveUpMs);
#if RS_TEST
        /// <summary>For the test: how long WMI thinks, and a device that is pulled out.</summary>
        public static int StallMs;
        public static string Away;
#endif

        /// <summary>Every switch of the drivers; `each` gives false when it has seen enough.</summary>
        static void Visit(Func<string, object, bool> each)
        {
            object locator = Activator.CreateInstance(Type.GetTypeFromProgID("WbemScripting.SWbemLocator", true));
            try
            {
                object found = Call(Call(locator, "ConnectServer", ".", "root\\wmi"), "InstancesOf", Class);
                int n = 0;
                foreach (object row in (IEnumerable)found)
                {
                    string id = IdOf(Get(row, "InstanceName") as string);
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

        /// <summary>
        /// Asks Windows, and waits for nothing. `number`: of a question of before, whose answer is wanted now; 0 = a new one.
        /// </summary>
        public static OneByOne<List<WakeDevice>>.Question Ask(long number) { return number > 0 ? Line.Read(Read, number) : Line.Read(Read); }

        /// <summary>null = Windows is still looking for them, and the question goes on. Throws when it could not find out.</summary>
        public static List<WakeDevice> Of(OneByOne<List<WakeDevice>>.Question q, long ms)
        {
            Told told = Line.Wait(q, ms);
            if (told == Told.Silent) throw new Refusal(Codes.Failed, "Windows nie odpowiada, więc nie wiadomo, które urządzenia mogą teraz obudzić komputer.");
            if (told == Told.Reading) return null;
            if (q.Trouble != null) throw new InvalidOperationException(q.Trouble.Message, q.Trouble);
            return q.Found;
        }

        public static List<WakeDevice> All(int ms)
        {
            List<WakeDevice> all = Of(Ask(0), ms);
            if (all == null) throw new Refusal(Codes.Failed, "Windows długo szuka urządzeń, które mogą obudzić komputer. Spróbuj za chwilę.");
            return all;
        }

        static List<WakeDevice> Read()
        {
#if RS_TEST
            Thread.Sleep(StallMs);
#endif
            List<WakeDevice> all = new List<WakeDevice>();
            Visit(delegate(string id, object row)
            {
#if RS_TEST
                if (id == Away) return true;
#endif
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

        /// <summary>This one device alone.</summary>
        public static void Set(string id, bool on)
        {
            bool found = false;
            OneByOne<List<WakeDevice>>.Question q = Line.Do(delegate
            {
#if RS_TEST
                Thread.Sleep(StallMs);
#endif
                Visit(delegate(string one, object row)
                {
                    if (!string.Equals(one, id, StringComparison.OrdinalIgnoreCase)) return true;
                    found = true;
                    row.GetType().InvokeMember("Enable", BindingFlags.SetProperty, null, row, new object[] { on });
                    Call(row, "Put_");
                    return false;
                });
                return null;
            });
            if (Line.Wait(q, InTurnMs) != Told.Here)
                throw new Refusal(Codes.Failed, Line.Withdraw(q) ? "Windows szuka jeszcze urządzeń, więc niczego nie zmienił. Spróbuj za chwilę." : "Windows nie odpowiedział na czas, więc nie wiadomo, czy przyjął tę zmianę. Za chwilę pokaże to zakładka „Zmiany”.");
            if (q.Trouble != null) throw q.Trouble;
            if (!found) throw WakeLook.Gone();
            if (new WakeLook(All(InTurnMs)).Armed(id) != on) throw new Refusal(Codes.Failed, "Sterownik tego urządzenia nie przyjął zmiany. Zostało tak, jak było.");
        }
    }

    /// <summary>What all of them said at one moment, for everybody who asks about one of them; also that they said nothing.</summary>
    public sealed class WakeLook
    {
        readonly List<WakeDevice> all;
        readonly Exception trouble;
        /// <summary>Windows has not finished looking: the number of that question. 0 = it has.</summary>
        public long Reading;

        public WakeLook(List<WakeDevice> all) { this.all = all; }
        WakeLook(Exception trouble) { this.trouble = trouble; }

        public static WakeLook Now(int ms) { return Of(delegate { return WakeDevices.All(ms); }); }

        /// <summary>
        /// For a list, whose other rows wait with it: when Windows is still looking, it says so and is asked again soon, with the
        /// `number` of that question (as WakeDevices.Ask).
        /// </summary>
        public static WakeLook Soon(int ms, long number)
        {
            long reading = 0;
            WakeLook look = Of(delegate
            {
                OneByOne<List<WakeDevice>>.Question q = WakeDevices.Ask(number);
                List<WakeDevice> all = WakeDevices.Of(q, ms);
                if (all == null) reading = q.Number;
                if (reading > 0) throw new Refusal(Codes.Failed, "Windows jeszcze szuka urządzeń, które mogą obudzić komputer. Za chwilę będzie wiadomo, czy ta zmiana jest w mocy.");
                return all;
            });
            look.Reading = reading;
            return look;
        }

        static WakeLook Of(Func<List<WakeDevice>> ask)
        {
            try { return new WakeLook(ask()); }
            catch (Exception e) { return new WakeLook(e); }
        }

        public static Refusal Gone() { return new Refusal(Codes.Changed, "Tego urządzenia nie ma teraz w komputerze, więc nie wiadomo, czy ta zmiana jest jeszcze w mocy. Podłącz je w to samo gniazdo i spróbuj jeszcze raz."); }

        public bool Armed(string id)
        {
            if (trouble is Refusal) throw new Refusal(((Refusal)trouble).Code, trouble.Message);
            if (trouble != null) throw new InvalidOperationException(trouble.Message, trouble);
            WakeDevice d = all.Find(delegate(WakeDevice x) { return string.Equals(x.Id, id, StringComparison.OrdinalIgnoreCase); });
            if (d == null) throw Gone();
            return d.Armed;
        }
    }
}
