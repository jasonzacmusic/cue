package com.igalia.wolvic.ui.widgets;

public interface Widget {
    void handleTouchEvent(android.view.MotionEvent event);
    void handleHoverEvent(android.view.MotionEvent event);
    default boolean supportsMultipleInputDevices() { return false; }
}
