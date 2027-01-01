// A disk without one free block: nothing can be written there, not even the description of a thing that is about to go to the
// quarantine. Windows says it with a number in many places; here it becomes a sentence that says what helps.
using System;
using System.ComponentModel;
using System.IO;

namespace RegulatedSpace
{
    /// <summary>Nothing of what was asked for has been done.</summary>
    public sealed class DiskFull : Refusal
    {
        const int Full = 112, HandleFull = 39;
        const int OfWindows = unchecked((int)0x80070000);

        public const string Advice = "Opróżnij Kosz tego dysku albo usuń z niego mały plik i spróbuj jeszcze raz.";

        /// <summary>`letter` null = nobody knows which disk it is.</summary>
        public DiskFull(string letter) : base(QuarantineExit.Full, Upper(Words(letter)) + " i nie ma na nim miejsca nawet na mały zapis, którego potrzebuje kwarantanna. " + Advice) { }

        /// <summary>A part of a sentence.</summary>
        public static string Words(string letter) { return letter == null ? "dysk jest całkiem pełny" : "dysk " + letter + ": jest całkiem pełny"; }

        static string Upper(string text) { return char.ToUpperInvariant(text[0]) + text.Substring(1); }

        public static bool Is(Exception e)
        {
            Win32Exception w = e as Win32Exception;
            if (w != null) return w.NativeErrorCode == Full || w.NativeErrorCode == HandleFull;
            int code = e is IOException ? System.Runtime.InteropServices.Marshal.GetHRForException(e) : 0;
            return code == (OfWindows | Full) || code == (OfWindows | HandleFull);
        }

        /// <summary>Why a step on this disk failed: `before` + the words of Windows + `after`, unless the disk is full.</summary>
        public static Refusal Refused(Win32Exception e, string letter, string before, string after)
        {
            if (!Is(e)) return new Refusal(Codes.Failed, before + e.Message + after);
            Log.Error("pełny dysk: " + before + e.Message + after);
            return new DiskFull(letter);
        }

        /// <summary>A step that writes to this disk, and to no other.</summary>
        public static T Said<T>(string letter, Func<T> work)
        {
            try { return work(); }
            catch (Win32Exception e)
            {
                if (!Is(e)) throw;
                Log.Error("pełny dysk: " + e.Message);
                throw new DiskFull(letter);
            }
            catch (IOException e)
            {
                if (!Is(e)) throw;
                Log.Error("pełny dysk: " + e.Message);
                throw new DiskFull(letter);
            }
        }
    }
}
