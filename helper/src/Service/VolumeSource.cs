// A volume as the scan reads it: `\\.\C:` opened for reading only, in blocks aligned to the disk's sectors, and what NTFS says
// about it from its memory. Asking changes nothing either: a disk without a journal does not get one.
using System;
using System.Collections.Generic;
using System.ComponentModel;
using System.IO;
using System.Runtime.InteropServices;
using System.Threading;
using Microsoft.Win32.SafeHandles;
using RegulatedSpace.Ntfs;

namespace RegulatedSpace
{
    public sealed class VolumeSource : IVolumeSource, ILiveVolume, IDisposable
    {
        const uint IOCTL_DISK_GET_LENGTH_INFO = 0x7405C;
        const uint FSCTL_GET_NTFS_VOLUME_DATA = 0x90064, FSCTL_GET_NTFS_FILE_RECORD = 0x90068, FSCTL_GET_VOLUME_BITMAP = 0x9006F;
        const uint FSCTL_QUERY_USN_JOURNAL = 0x900F4, FSCTL_READ_USN_JOURNAL = 0x900BB, USN_REASON_CLOSE = 0x80000000;
        const int ERROR_MORE_DATA = 234;
        const long Number = 0xFFFFFFFFFFFF;
        /// <summary>Usually it has 32 MB; one that takes longer to read than the disk itself is no help.</summary>
        const long MaxJournalBytes = 1L << 30;
        const int BufferBytes = 1024 * 1024;
        const int Align = 4096;

        readonly SafeFileHandle handle;
        readonly long length;
        readonly int sector;
        readonly object gate = new object();
        readonly byte[] question = new byte[40];
        byte[] answer = new byte[0];
        IntPtr buffer;

        public VolumeSource(VolumeFacts v)
        {
            sector = v.SectorBytes;
            handle = Native.CreateFile("\\\\.\\" + v.Letter + ":", Native.GENERIC_READ, 3, IntPtr.Zero, Native.OPEN_EXISTING, Native.FILE_FLAG_NO_BUFFERING, IntPtr.Zero);
            if (handle.IsInvalid) throw new Win32Exception();
            byte[] b = new byte[8];
            int got;
            if (!Native.DeviceIoControl(handle, IOCTL_DISK_GET_LENGTH_INFO, null, 0, b, 8, out got, IntPtr.Zero))
            {
                int e = Marshal.GetLastWin32Error();
                handle.Dispose();
                throw new Win32Exception(e);
            }
            length = BitConverter.ToInt64(b, 0);
            // Aligned to a page, as reading without the cache requires.
            buffer = Native.VirtualAlloc(IntPtr.Zero, new UIntPtr(BufferBytes), 0x3000, 4);
            if (buffer == IntPtr.Zero) throw new OutOfMemoryException();
        }

        public long Length { get { return length; } }
        public int SectorBytes { get { return sector; } }

        public void Read(long offset, byte[] target, int index, int count)
        {
            if (offset < 0 || count < 0 || offset > length - count) throw new ArgumentOutOfRangeException("offset");
            lock (gate)
            {
                if (buffer == IntPtr.Zero) throw new ObjectDisposedException("VolumeSource");
                while (count > 0)
                {
                    long from = offset - offset % Align;
                    // The end of the volume need not be a multiple of 4 KB, but always is one of the sector.
                    long to = Math.Min(length, Math.Min(from + BufferBytes, (offset + count + Align - 1) / Align * Align));
                    NativeOverlapped at = new NativeOverlapped();
                    at.OffsetLow = unchecked((int)(from & 0xFFFFFFFF));
                    at.OffsetHigh = (int)(from >> 32);
                    int got;
                    if (!Native.ReadFile(handle, buffer, (int)(to - from), out got, ref at)) throw new IOException("Odczyt dysku pod adresem " + from + " nie udał się: " + new Win32Exception().Message);
                    int skip = (int)(offset - from);
                    int take = Math.Min(count, got - skip);
                    if (take <= 0) throw new EndOfStreamException("Dysk skończył się wcześniej, niż mówi jego rozmiar.");
                    Marshal.Copy(IntPtr.Add(buffer, skip), target, index, take);
                    offset += take;
                    index += take;
                    count -= take;
                }
            }
        }

        // ---- ILiveVolume

        /// <summary>Asks NTFS a question of so many bytes; returns the length of the answer.</summary>
        int Ask(uint code, int asked, int bytes, string what)
        {
            if (answer.Length < bytes) answer = new byte[bytes];
            int got;
            if (Native.DeviceIoControl(handle, code, question, asked, answer, bytes, out got, IntPtr.Zero)) return got;
            int error = Marshal.GetLastWin32Error();
            if (error == ERROR_MORE_DATA) return got;
            throw Refused(what, new Win32Exception(error).Message);
        }

        void Put(int at, long value)
        {
            for (int i = 0; i < 8; i++) question[at + i] = (byte)(value >> (8 * i));
        }

        static IOException Refused(string what, string why)
        {
            Log.Warn("skan: Windows nie podał " + what + ", więc drugi odczyt jest z samego dysku: " + why);
            return new IOException("Windows nie podał " + what + ": " + why);
        }

        public ICollection<long> Changed(long sinceMs, Action check)
        {
            const string what = "dziennika zmian";
            // USN_JOURNAL_DATA: UsnJournalID, FirstUsn, NextUsn.
            Ask(FSCTL_QUERY_USN_JOURNAL, 0, 80, what);
            long journal = BitConverter.ToInt64(answer, 0), first = BitConverter.ToInt64(answer, 8), end = BitConverter.ToInt64(answer, 16);
            if (end - first > MaxJournalBytes) throw Refused(what, "jest za długi: " + ((end - first) >> 20) + " MB.");
            long since = sinceMs * 10000 + 116444736000000000;
            long oldest = long.MaxValue;
            HashSet<long> changed = new HashSet<long>(), open = new HashSet<long>();
            for (long at = first; at < end;)
            {
                check();
                // READ_USN_JOURNAL_DATA_V0: StartUsn, ReasonMask, ReturnOnlyOnClose, Timeout, BytesToWaitFor, UsnJournalID.
                Put(0, at);
                Put(8, 0xFFFFFFFF);
                Put(16, 0);
                Put(24, 0);
                Put(32, journal);
                int got = Ask(FSCTL_READ_USN_JOURNAL, 40, 1 << 16, what);
                long next = got < 8 ? at : BitConverter.ToInt64(answer, 0);
                if (next <= at) throw Refused(what, "odczyt stanął w miejscu.");
                at = next;
                int length;
                for (int r = 8; r < got; r += length)
                {
                    // USN_RECORD_V2: RecordLength, MajorVersion, FileReferenceNumber, ParentFileReferenceNumber, TimeStamp, Reason.
                    length = got - r < 60 ? 0 : BitConverter.ToInt32(answer, r);
                    if (length < 60 || length > got - r || BitConverter.ToUInt16(answer, r + 4) != 2) throw Refused(what, "wpis ma nieznaną postać.");
                    long file = BitConverter.ToInt64(answer, r + 8) & Number, time = BitConverter.ToInt64(answer, r + 32);
                    oldest = Math.Min(oldest, time);
                    if ((BitConverter.ToUInt32(answer, r + 40) & USN_REASON_CLOSE) != 0) open.Remove(file);
                    else open.Add(file);
                    if (time < since) continue;
                    changed.Add(file);
                    changed.Add(BitConverter.ToInt64(answer, r + 16) & Number);
                }
            }
            // A journal begun anew or cut meanwhile, or one that does not go back far enough, does not mean „nothing has changed”.
            Ask(FSCTL_QUERY_USN_JOURNAL, 0, 80, what);
            if (BitConverter.ToInt64(answer, 0) != journal || BitConverter.ToInt64(answer, 8) > first) throw Refused(what, "został w trakcie założony na nowo albo obcięty.");
            if (oldest > since) throw Refused(what, "nie sięga wystarczająco daleko wstecz.");
            int lately = changed.Count;
            changed.UnionWith(open);
            Log.Info("skan: drugi odczyt pyta Windowsa o " + changed.Count + " plików, w tym zmienione niedawno " + lately + "; dziennik ma " + ((end - first) >> 20) + " MB.");
            return changed;
        }

        public long CountRecords()
        {
            // NTFS_VOLUME_DATA_BUFFER: MftValidDataLength, BytesPerFileRecordSegment.
            Ask(FSCTL_GET_NTFS_VOLUME_DATA, 0, 128, "długości tablicy plików");
            return BitConverter.ToInt64(answer, 56) / BitConverter.ToUInt32(answer, 48);
        }

        public long ReadRecord(long number, byte[] record)
        {
            const string what = "wpisu tablicy plików";
            // NTFS_FILE_RECORD_OUTPUT_BUFFER: the number, the length, the record. Refused when the buffer has no room for the
            // padding of the structure.
            Put(0, number);
            Ask(FSCTL_GET_NTFS_FILE_RECORD, 8, 16 + record.Length, what);
            if (BitConverter.ToInt32(answer, 8) != record.Length) throw Refused(what, "ma inną długość niż na dysku.");
            Buffer.BlockCopy(answer, 12, record, 0, record.Length);
            return BitConverter.ToInt64(answer, 0) & Number;
        }

        public void ReadBitmap(long offset, byte[] target, int count)
        {
            const string what = "mapy zajętości";
            // VOLUME_BITMAP_BUFFER: the first cluster, the number of clusters from it to the end of the disk, the map.
            Put(0, offset * 8);
            int got = Ask(FSCTL_GET_VOLUME_BITMAP, 8, 16 + count, what);
            if (got < 16 + count || BitConverter.ToInt64(answer, 0) != offset * 8) throw Refused(what, "odpowiedź dotyczy innego miejsca.");
            Buffer.BlockCopy(answer, 16, target, 0, count);
        }

        public void Dispose()
        {
            lock (gate)
            {
                handle.Dispose();
                if (buffer != IntPtr.Zero) Native.VirtualFree(buffer, UIntPtr.Zero, 0x8000);
                buffer = IntPtr.Zero;
            }
        }
    }
}
