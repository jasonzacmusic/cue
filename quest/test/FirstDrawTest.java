package com.igalia.wolvic;

import java.util.ArrayDeque;
import java.util.ArrayList;
import java.util.Deque;
import java.util.List;

/** Java's side of the first drawing of a window: whatever the order, native is asked to run before it is asked to let go. */
public class FirstDrawTest {
    private static int sPassed;

    private static void check(boolean ok, String name) {
        if (!ok) throw new AssertionError(name);
        sPassed++;
    }

    public static void main(String[] args) throws Exception {
        for (String order : new String[]{"", "D", "DD", "F", "DF", "DDF", "FF", "DFF", "DFDF"}) {
            for (boolean held : new boolean[]{false, true}) { // Whether the renderer is waiting, as with the headset off.
                Deque<Runnable> queue = new ArrayDeque<>();
                List<String> did = new ArrayList<>();
                int[] painted = {0};
                FinalizerRunnable first = new FinalizerRunnable(() -> {
                    queue.add(() -> did.add("run"));
                    painted[0]++;
                }, () -> queue.add(() -> did.add("drop")));
                for (char event : order.toCharArray()) {
                    if (event == 'D') first.run(); else first.finalize();
                    while (!held && !queue.isEmpty()) queue.remove().run();
                }
                while (!queue.isEmpty()) queue.remove().run();
                long draws = order.chars().filter(c -> c == 'D').count();
                check(painted[0] == draws, order + ": the window is shown each time it is drawn");
                check(did.stream().filter("run"::equals).count() == draws, order + ": native hears of each");
                check(did.stream().filter("drop"::equals).count() == (order.startsWith("F") ? 1 : 0), order + ": dropped once, and only when never drawn");
            }
        }
        System.out.println(sPassed + " first drawing checks passed");
    }
}
