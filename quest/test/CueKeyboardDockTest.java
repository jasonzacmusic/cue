import com.igalia.wolvic.input.CueKeyboardDock;

/** Where the keyboard goes. Run by quest/test/run.sh, no Android needed. */
public class CueKeyboardDockTest {
    static int checks;

    static void check(String what, boolean ok) {
        checks++;
        if (!ok) throw new AssertionError(what);
        System.out.println("ok  " + what);
    }

    /** {height, distance from the eyes} of a point given in the window's frame. */
    static double[] scene(float bottom, float distance, double tilt, double y, double z) {
        return new double[]{
                bottom + y * Math.cos(tilt) - z * Math.sin(tilt),
                distance - (y * Math.sin(tilt) + z * Math.cos(tilt))};
    }

    static double below(double[] p) {
        return Math.toDegrees(Math.atan2(CueKeyboardDock.EYE - p[0], p[1]));
    }

    public static void main(String[] args) {
        final float aspect = 278f / 774f; // the English keyboard, in dp
        final double lying = Math.toRadians(36);
        // window's lower edge, distance, tilt: nearest and farthest setting, dragged low and near, lying down
        final double[][] windows = {
                {0.35, 4.2, 0}, {0.35, 5.7, 0}, {0.35, 7.2, 0}, {0.35, 2.2, 0}, {0.0, 4.2, 0}, {1.0, 4.2, 0},
                {0.35 + 0.92, 4.2, lying}};
        for (double[] w : windows) {
            for (float size : new float[]{0.7f, 1f, 1.3f}) {
                final float bottom = (float) w[0], distance = (float) w[1];
                final CueKeyboardDock k = CueKeyboardDock.place(bottom, distance, w[2], 1f, aspect, size);
                final double height = k.worldWidth * aspect;
                final double[] low = scene(bottom, distance, w[2], k.y, k.z);
                final double[] high = scene(bottom, distance, w[2],
                        k.y + height * Math.cos(k.rotation), k.z + height * Math.sin(k.rotation));
                final double[] bar = scene(bottom, distance, w[2], -CueKeyboardDock.BAR_BELOW_WINDOW, 0);
                final String name = String.format("window at %.2f, %.1f m, tilt %.0f, size %.1f: keys from %.0f to %.0f degrees down",
                        bottom, distance, Math.toDegrees(w[2]), size, below(high), below(low));
                check(name + ", clear of the address bar", below(high) > below(bar) + 1);
                check("  in front of the window and of the face", high[1] < distance - 0.3 && low[1] > 0.8);
                check("  no need to look at one's own chest", below(low) < 65);
                final double wide = 2 * Math.toDegrees(Math.atan(k.worldWidth / 2 / Math.hypot(high[1], 1.7 - high[0])));
                check(String.format("  %.0f degrees wide", wide), wide > 25 && wide < 65);
            }
        }
        final CueKeyboardDock a = CueKeyboardDock.place(0.35f, 4.2f, 0, 1f, aspect, 1f);
        final CueKeyboardDock b = CueKeyboardDock.place(0.35f, 4.2f, 0, 1f, aspect, 1f);
        check("the same place every time", a.y == b.y && a.z == b.z && a.rotation == b.rotation);
        System.out.println(checks + " keyboard placement checks passed");
    }
}
