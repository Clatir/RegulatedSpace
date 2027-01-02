// Counting the things of a group for the consent to remove them, and once more before the first of them goes. To open each and to
// count it as a thing of its own takes many times longer, and its record in the file table says all of it.
using System;
using System.Collections.Generic;
using System.ComponentModel;
using System.IO;

namespace RegulatedSpace
{
    /// <summary>For one disk and one thread.</summary>
    public sealed class QuarantineGroupCounter : IDisposable
    {
        readonly QuarantineVolume table;
        readonly QuarantineMarks marks = new QuarantineMarks();

        public QuarantineGroupCounter(QuarantineStore s)
        {
            table = new QuarantineVolume(s.Volume);
            table.Origin = s.Origin;
        }

        public void Dispose()
        {
            marks.Dispose();
            table.Dispose();
        }

        /// <summary>A file with one name, and no link.</summary>
        public static bool Plain(RecordFacts f)
        {
            return f != null && !f.Directory && f.Names.Count == 1 && !((f.Attributes & Native.ATTR_REPARSE) != 0 && QuarantineRules.Link(f.Tag));
        }

        /// <summary>`e`: a thing of a group that lies there. Throws as QuarantineStore.Count.</summary>
        public QuarantineGroupCount Of(QuarantineEntry e)
        {
            QuarantineGroupCount c = new QuarantineGroupCount();
            RecordFacts f = table.Facts(e.Meta.Reference);
            if (Plain(f) && f.Names[0].Parent == e.Group.ItemsNumber)
            {
                c.Files = c.Names = 1;
                c.Bytes = f.Bytes;
                c.Kept = QuarantineMarks.Top(marks.Kept(f, e.Meta.Reference));
                return c;
            }
            // Somebody has given it one more name since.
            QuarantineContent now = QuarantineStore.Count(e, table);
            c.Files = now.Files;
            c.Bytes = now.Bytes;
            c.Names = now.Names;
            c.Kept = QuarantineMarks.Top(now.Kept);
            return c;
        }
    }
}
