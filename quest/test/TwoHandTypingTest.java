import android.view.MotionEvent;
import com.igalia.wolvic.input.MotionEventGenerator;
import com.igalia.wolvic.ui.widgets.Widget;

/** Two hands on one keyboard, through the app's real MotionEventGenerator. Run by quest/test/run.sh. */
public class TwoHandTypingTest {
    static int checks;

    /** One touch at a time, like an Android view. x is the key; a key is typed when it is let go. */
    static class Pad implements Widget {
        final boolean keyboard;
        final StringBuilder typed = new StringBuilder();
        char down;
        int cancels;
        Pad(boolean keyboard) { this.keyboard = keyboard; }
        @Override public boolean supportsMultipleInputDevices() { return keyboard; }
        @Override public void handleHoverEvent(MotionEvent e) {}
        @Override public void handleTouchEvent(MotionEvent e) {
            if (e.action == MotionEvent.ACTION_DOWN) down = (char) e.x;
            else if (e.action == MotionEvent.ACTION_UP && down != 0) { typed.append(down); down = 0; }
            else if (e.action == MotionEvent.ACTION_CANCEL) { cancels++; down = 0; }
        }
    }

    static void hand(Widget w, int device, boolean pressed, char key) {
        MotionEventGenerator.dispatch(d -> {}, w, device, true, pressed, key, 1);
    }

    static void check(String what, Object got, Object want) {
        checks++;
        if (!got.equals(want)) throw new AssertionError(what + ": got " + got + ", expected " + want);
        System.out.println("ok  " + what);
    }

    static Pad fresh(boolean keyboard, int... devices) {
        MotionEventGenerator.clearDevices();
        Pad pad = new Pad(keyboard);
        for (int d : devices) hand(pad, d, false, ' ');
        return pad;
    }

    public static void main(String[] args) {
        Pad k = fresh(true, 0, 1);
        for (char c : "cue".toCharArray()) { hand(k, 0, true, c); hand(k, 0, false, c); }
        check("one hand", k.typed.toString(), "cue");

        k = fresh(true, 0, 1);
        hand(k, 0, true, 'a'); hand(k, 1, true, 'b'); hand(k, 0, false, 'a'); hand(k, 1, false, 'b');
        check("the second hand presses before the first lets go", k.typed.toString(), "ab");

        k = fresh(true, 0, 1);
        hand(k, 0, true, 'a'); hand(k, 1, true, 'b'); hand(k, 1, false, 'b'); hand(k, 0, false, 'a');
        check("the first hand lets go last: typed once", k.typed.toString(), "ab");

        k = fresh(true, 0, 1);
        hand(k, 0, true, 'a'); hand(k, 1, true, 'b'); hand(k, 0, true, 'z'); hand(k, 0, false, 'z'); hand(k, 1, false, 'b');
        check("a finished press that drifts does not touch the other key", k.typed.toString(), "ab");

        k = fresh(true, 0, 1);
        hand(k, 0, true, 'a'); hand(k, 1, true, 'b'); hand(null, 0, false, 'a'); hand(k, 1, false, 'b');
        check("a finished press that leaves the keyboard does not cancel the other", k.typed + " " + k.cancels, "ab 0");

        k = fresh(true, 0, 1);
        String want = "";
        for (int i = 0; i < 26; i++) {
            char c = (char) ('a' + i), next = (char) (c + 1);
            if (i == 0) hand(k, 0, true, c);
            if (i < 25) hand(k, (i + 1) % 2, true, next);
            hand(k, i % 2, false, c);
            want += c;
        }
        check("the alphabet in rolling presses", k.typed.toString(), want);

        // The ids are 1 and 3, so a device's place in the list is not its id.
        k = fresh(true, 1, 3);
        hand(k, 3, true, 'x'); hand(k, 3, false, 'x'); hand(k, 1, true, 'y'); hand(k, 1, false, 'y');
        check("a hand never counts as its own other hand", k.typed.toString(), "xy");

        Pad page = fresh(false, 0, 1);
        hand(page, 0, true, 'p'); hand(page, 1, true, 'q'); hand(page, 1, false, 'q'); hand(page, 0, false, 'p');
        check("on a page nothing changed: the second hand is ignored during a drag", page.typed.toString(), "p");
        System.out.println(checks + " two-hand typing checks passed");
    }
}
