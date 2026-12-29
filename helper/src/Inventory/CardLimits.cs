// Why an NVIDIA card does not run at its highest clock, from the bits its driver gives (nvml.h). Pure (helper/tests/slow-cli).
namespace RegulatedSpace
{
    public static class CardLimits
    {
        /// <summary>Nothing runs; the limit of power and the brake of the power supply; the two slowdowns for heat.</summary>
        const ulong Idle = 0x1, Power = 0x4 | 0x80, Heat = 0x20 | 0x40;
        /// <summary>The hardware has halved the clock or more; which of its reasons it was, two other bits say, or nobody.</summary>
        const ulong Slowdown = 0x8, SlowdownTold = 0x40 | 0x80;

        public static JObj Row(string name, ulong why)
        {
            return new JObj().Set("name", name).Set("heat", (why & Heat) != 0).Set("power", (why & Power) != 0)
                .Set("slowed", (why & Slowdown) != 0 && (why & SlowdownTold) == 0).Set("idle", (why & Idle) != 0);
        }
    }
}
