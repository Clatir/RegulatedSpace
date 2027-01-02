// The recycle bin of one account on one disk: what is in it, and emptying it with the shell's own function.
using System;
using System.IO;
using System.Runtime.InteropServices;
using System.Threading;

namespace RegulatedSpace
{
    public sealed class BinOfDisk
    {
        /// <summary>„C”</summary>
        public string Letter;
        /// <summary>When the scan began whose content the window showed (Unix ms): what was thrown away later stays.</summary>
        public long SeenAt;
    }

    public static class RecycleBin
    {
        const uint NoQuestion = 1, NoProgress = 2, NoSound = 4;
        const uint AlreadyEmpty = 0x8000FFFF;

        [DllImport("shell32.dll", CharSet = CharSet.Unicode)]
        static extern uint SHEmptyRecycleBin(IntPtr window, string root, uint flags);

        static string Folder(string letter, string sid) { return letter + ":\\$Recycle.Bin\\" + sid; }

        /// <summary>
        /// Everything thrown away has a file „$I…” made at that moment. true = one of them is younger than the scan, or that
        /// could not be checked.
        /// </summary>
        public static bool Newer(BinOfDisk bin, string sid)
        {
            DirectoryInfo folder = new DirectoryInfo(Folder(bin.Letter, sid));
            if (!folder.Exists) return false;
            // The dates come with the listing: a question about each of thousands of files would take minutes on an old disk.
            foreach (FileInfo f in folder.EnumerateFiles("$I*"))
                if ((f.CreationTimeUtc.Ticks - 621355968000000000L) / 10000 >= bin.SeenAt) return true;
            return false;
        }

        /// <summary>How many things lie in it; the „$R…” are the things themselves.</summary>
        public static int Things(string letter, string sid)
        {
            string folder = Folder(letter, sid);
            return Directory.Exists(folder) ? Directory.GetFileSystemEntries(folder, "$R*").Length : 0;
        }

        /// <summary>Of the account this program runs as: the shell knows no other.</summary>
        public static void Empty(string letter)
        {
            uint r = 0;
            // The objects of the shell live in an apartment of one thread. From any other they are asked through a go-between, file after file, and that takes three times as long.
            Thread t = new Thread(delegate() { r = SHEmptyRecycleBin(IntPtr.Zero, letter + ":\\", NoQuestion | NoProgress | NoSound); });
            t.SetApartmentState(ApartmentState.STA);
            t.Start();
            t.Join();
            if (r != 0 && r != AlreadyEmpty) throw new IOException("SHEmptyRecycleBin " + letter + ": 0x" + r.ToString("X8"));
        }
    }
}
