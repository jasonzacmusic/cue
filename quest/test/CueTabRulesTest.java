package com.igalia.wolvic.browser.engine;

import java.util.Arrays;
import com.igalia.wolvic.browser.CueStreamLimits;

/** Open tabs, privacy and adaptive streaming. Run by quest/test/run.sh, no Android needed. */
public class CueTabRulesTest {
    static int checks;

    static void check(String what, Object got, Object want) {
        checks++;
        if (!got.equals(want)) throw new AssertionError(what + ": got " + got + ", expected " + want);
        System.out.println("ok  " + what);
    }

    public static void main(String[] args) {
        check("open tabs have no age limit", CueTabRules.restore(true, false), true);
        check("discard unreadable", CueTabRules.restore(false, false), false);
        check("never restore Vanish", CueTabRules.restore(true, true), false);
        check("invalid cap", CueStreamLimits.initial(Integer.MAX_VALUE), 0);
        for (int cap : new int[]{0, 35, 15, 6}) {
            check("honour selection " + cap, CueStreamLimits.initial(cap), cap);
            check("fallback " + cap, CueStreamLimits.lower(cap), cap == 0 ? 35 : cap == 35 ? 15 : 6);
        }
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
