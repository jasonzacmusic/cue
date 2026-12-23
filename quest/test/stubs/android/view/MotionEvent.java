package android.view;

/** Only what MotionEventGenerator uses. */
public class MotionEvent {
    public static final int ACTION_DOWN = 0, ACTION_UP = 1, ACTION_MOVE = 2, ACTION_CANCEL = 3, ACTION_HOVER_MOVE = 7,
            ACTION_SCROLL = 8, ACTION_HOVER_ENTER = 9, ACTION_HOVER_EXIT = 10;
    public static final int TOOL_TYPE_FINGER = 1, AXIS_VSCROLL = 9, AXIS_HSCROLL = 10;

    public static class PointerProperties { public int id, toolType; }
    public static class PointerCoords {
        public float x, y, pressure, toolMajor, toolMinor, touchMajor, touchMinor;
        public void setAxisValue(int axis, float value) {}
    }

    public int action, device;
    public float x, y;

    public static MotionEvent obtain(long down, long time, int action, int count, PointerProperties[] p, PointerCoords[] c,
                                     int meta, int buttons, float xp, float yp, int device, int edge, int source, int flags) {
        MotionEvent e = new MotionEvent();
        e.action = action;
        e.device = device;
        e.x = c[0].x;
        e.y = c[0].y;
        return e;
    }
    public void recycle() {}
}
