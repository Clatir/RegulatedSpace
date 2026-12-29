// troubles.list: what the logs of Windows say went wrong in the last 30 days.
using System;

namespace RegulatedSpace
{
    public static class Troubles
    {
        public static void Fill(JObj r)
        {
            TroubleList.Fill(r, EventLogs.Questions(), EventLogs.Oldest, (DateTime.UtcNow.Ticks - 621355968000000000L) / 10000);
        }
    }
}
