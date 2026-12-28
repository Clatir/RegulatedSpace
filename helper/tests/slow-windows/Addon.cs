// An add-on of Explorer for tests/windows: two entries of the menu of the right button from one library, one on files and one
// on folders. Built there with csc.exe and registered only for the time of a test. C# 5.
using System;
using System.Reflection;
using System.Runtime.InteropServices;

[assembly: AssemblyTitle("RS dodatek")]
[assembly: AssemblyVersion("1.0.0.0")]
[assembly: ComVisible(false)]

namespace RsAddon
{
    [ComImport, Guid("000214E8-0000-0000-C000-000000000046"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
    public interface IShellExtInit
    {
        void Initialize(IntPtr folder, IntPtr data, IntPtr key);
    }

    [ComImport, Guid("000214E4-0000-0000-C000-000000000046"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
    public interface IContextMenu
    {
        [PreserveSig] int QueryContextMenu(IntPtr menu, uint at, uint first, uint last, uint flags);
        void InvokeCommand(IntPtr info);
        [PreserveSig] int GetCommandString(UIntPtr id, uint type, IntPtr reserved, IntPtr name, uint size);
    }

    public abstract class Entry : IShellExtInit, IContextMenu
    {
        const uint BY_POSITION = 0x400, DEFAULT_ONLY = 1;

        [DllImport("user32.dll", CharSet = CharSet.Unicode)]
        static extern bool InsertMenu(IntPtr menu, uint at, uint flags, UIntPtr id, string text);

        protected abstract string Text { get; }

        public void Initialize(IntPtr folder, IntPtr data, IntPtr key) { }

        public int QueryContextMenu(IntPtr menu, uint at, uint first, uint last, uint flags)
        {
            if ((flags & DEFAULT_ONLY) != 0) return 0;
            InsertMenu(menu, at, BY_POSITION, new UIntPtr(first), Text);
            // How many numbers of commands were used.
            return 1;
        }

        public void InvokeCommand(IntPtr info) { }

        public int GetCommandString(UIntPtr id, uint type, IntPtr reserved, IntPtr name, uint size) { return unchecked((int)0x80004001); }
    }

    [ComVisible(true), Guid("7a1f0c52-51d0-4a0e-9a53-0d5a5b0f1c01"), ClassInterface(ClassInterfaceType.None)]
    public class OnFile : Entry { protected override string Text { get { return "RS na pliku"; } } }

    [ComVisible(true), Guid("7a1f0c52-51d0-4a0e-9a53-0d5a5b0f1c02"), ClassInterface(ClassInterfaceType.None)]
    public class OnFolder : Entry { protected override string Text { get { return "RS na folderze"; } } }
}
