package com.igalia.wolvic.browser.engine;

import java.util.Arrays;
import com.igalia.wolvic.browser.engine.CueTabRules.Verdict;

/** Which tabs clear, and when. Run by quest/test/run.sh, no Android needed. */
public class CueTabRulesTest {
    static final long NOW = 1798000000000L, HOUR = 3600000L;
    static int checks;

    static void check(String what, Object got, Object want) {
        checks++;
        if (!got.equals(want)) throw new AssertionError(what + ": got " + got + ", expected " + want);
        System.out.println("ok  " + what);
    }

    static Verdict just(boolean held, boolean inUse, long lastUse, long now) {
        return CueTabRules.judge(true, false, held, inUse, lastUse, now);
    }

    public static void main(String[] args) {
        check("just for now, 23 hours 59 minutes", just(false, false, NOW - 24 * HOUR + 60000, NOW), Verdict.LEAVE);
        check("just for now, 24 hours", just(false, false, NOW - 24 * HOUR, NOW), Verdict.CLEAR);
        check("just for now, a week", just(false, false, NOW - 168 * HOUR, NOW), Verdict.CLEAR);
        check("on show or playing: its 24 hours start again", just(true, true, NOW - 168 * HOUR, NOW), Verdict.STAMP);
        check("in a window that is hidden", just(true, false, NOW - 168 * HOUR, NOW), Verdict.LEAVE);
        check("no time was ever written down", just(false, false, 0, NOW), Verdict.STAMP);
        check("used in the future (the clock moved back)", just(false, false, NOW + HOUR, NOW), Verdict.LEAVE);
        check("the headset thinks it is 1970", just(false, false, NOW, 5 * HOUR), Verdict.LEAVE);
        check("kept, a year", CueTabRules.judge(false, false, false, false, NOW - 8760 * HOUR, NOW), Verdict.LEAVE);
        check("kept, no time (a tab saved by 0.7.0)", CueTabRules.judge(false, false, false, false, 0, NOW), Verdict.LEAVE);
        for (boolean justForNow : new boolean[]{true, false})
            check("Vanish is never judged, " + justForNow,
                    CueTabRules.judge(justForNow, true, false, false, NOW - 168 * HOUR, NOW), Verdict.LEAVE);

        check("places after clearing", Arrays.toString(CueTabRules.positionsAfterClearing(new boolean[]{false, true, false, true, false})),
                "[0, -1, 1, -1, 2]");
        check("nothing cleared", Arrays.toString(CueTabRules.positionsAfterClearing(new boolean[]{false, false})), "[0, 1]");
        check("no tabs", CueTabRules.positionsAfterClearing(new boolean[0]).length, 0);
        check("letter", CueTabRules.letterFor("youtube.com"), "Y");
        check("letter after a sign", CueTabRules.letterFor("[::1]"), "1");
        check("letter in another script", CueTabRules.letterFor("ना.भारत"), "ना".substring(0, 1));
        check("no name", CueTabRules.letterFor(null) + CueTabRules.letterFor(""), "??");
        System.out.println(checks + " tab rule checks passed");
    }
}
