"""Puts the audit receiver into the audit copy or the flat copy. Called by quest/build.sh, never for the real app."""
import sys
from pathlib import Path
here = Path(__file__).parent
page = Path('app/src/common/shared/com/igalia/wolvic/VRBrowserActivity.java')
s = page.read_text()
end = s.rstrip()
assert end.endswith('}')
s = end[:-1].rstrip() + '\n' + (here / 'CueAudit.java.txt').read_text()
for old, new in (
        ('        registerReceiver(mCueScreenOffReceiver, new IntentFilter(Intent.ACTION_SCREEN_OFF));\n', '        cueAuditStart();\n'),
        ('    protected void onDestroy() {\n', '        cueAuditStop();\n')):
    assert s.count(old) == 1, old
    s = s.replace(old, old + new)
page.write_text(s)
windows = Path('app/src/common/shared/com/igalia/wolvic/ui/widgets/Windows.java')
s = windows.read_text()
old = '    private void closeTabs('
assert s.count(old) == 1
windows.write_text(s.replace(old, '    public void closeTabs('))


# The renderer's word on whether the headset can see where it is and whether Cue is in front of its own menus.
def put(path, *changes):
    page = Path(path)
    s = page.read_text()
    for old, new in changes:
        assert s.count(old) == 1, (path, old)
        s = s.replace(old, new)
    page.write_text(s)


put('app/src/main/cpp/BrowserWorld.cpp',
    ('JNI_METHOD(void, runCallbackNative)\n',
     'JNI_METHOD(jint, cueAuditHeadsetNative)\n(JNIEnv*, jobject) {\n  return sCueAuditHeadset.load();\n}\n\nJNI_METHOD(void, runCallbackNative)\n'),
    ('#include <functional>\n', '#include <atomic>\n#include <functional>\n\nstd::atomic<int> sCueAuditHeadset{-1};\n'))
put('app/src/openxr/cpp/DeviceDelegateOpenXR.cpp',
    ('#include <vector>\n', '#include <atomic>\n#include <vector>\n\nextern std::atomic<int> sCueAuditHeadset;\n'),
    ('    auto previousSessionState = std::exchange(sessionState, event.state);\n',
     '    auto previousSessionState = std::exchange(sessionState, event.state);\n'
     '    sCueAuditHeadset = (int) event.state; // Until a frame says where the head is.\n'),
    ('  CHECK_XRCMD(xrLocateSpace(m.viewSpace, m.localSpace, m.predictedDisplayTime, &location));\n',
     '  CHECK_XRCMD(xrLocateSpace(m.viewSpace, m.localSpace, m.predictedDisplayTime, &location));\n'
     '  sCueAuditHeadset = (int) m.sessionState\n'
     '      | (location.locationFlags & XR_SPACE_LOCATION_ORIENTATION_VALID_BIT ? 256 : 0)\n'
     '      | (location.locationFlags & XR_SPACE_LOCATION_POSITION_VALID_BIT ? 512 : 0)\n'
     '      | (location.locationFlags & XR_SPACE_LOCATION_POSITION_TRACKED_BIT ? 1024 : 0);\n'))

# The shield's connection. "adb shell setprop debug.cue.late 3000" has each one told closed so many milliseconds late,
# after the shield, which starts again whenever Cue opens, has opened its next one. That order is rare by itself.
put('app/src/common/gecko/com/igalia/wolvic/browser/api/impl/GeckoWebExtension.kt',
    ('        val portDelegate = object : GeckoNativeWebExtension.PortDelegate {\n\n            override fun onPortMessage(message: Any, port: GeckoNativeWebExtension.Port) {\n'
     '                messageHandler.onPortMessage(message, GeckoPort(port))\n            }\n\n            override fun onDisconnect(port: GeckoNativeWebExtension.Port) {\n',
     '        val portDelegate = object : GeckoNativeWebExtension.PortDelegate {\n\n            override fun onPortMessage(message: Any, port: GeckoNativeWebExtension.Port) {\n'
     '                messageHandler.onPortMessage(message, GeckoPort(port))\n            }\n\n            override fun onDisconnect(port: GeckoNativeWebExtension.Port) {\n'
     '                if (CueAuditLink.late(port, name) { onDisconnect(port) }) return\n                CueAuditLink.say("$name closed")\n'),
    ('                connectedPorts.opened(PortId(name), port, geckoPort)\n', '                connectedPorts.opened(PortId(name), port, geckoPort)\n                CueAuditLink.say("$name opened")\n'))
Path('app/src/common/gecko/com/igalia/wolvic/browser/api/impl/CueAuditLink.kt').write_text((here / 'CueAuditLink.kt.txt').read_text())
