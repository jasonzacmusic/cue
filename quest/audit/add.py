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
