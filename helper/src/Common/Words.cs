// Pieces of the sentences the window shows.
using System.Collections.Generic;
using System.Globalization;
using System.Text;

namespace RegulatedSpace
{
    public static class Words
    {
        const int MostNames = 3;

        /// <summary>„A”, „B”, „C” i jeszcze 2</summary>
        public static string Listed(IList<string> names)
        {
            StringBuilder sb = new StringBuilder();
            int shown = names.Count > MostNames ? MostNames : names.Count;
            for (int i = 0; i < shown; i++)
            {
                if (i > 0) sb.Append(i == names.Count - 1 ? " i " : ", ");
                sb.Append('„').Append(names[i]).Append('”');
            }
            if (names.Count > shown) sb.Append(" i jeszcze ").Append((names.Count - shown).ToString(CultureInfo.InvariantCulture));
            return sb.ToString();
        }
    }
}
