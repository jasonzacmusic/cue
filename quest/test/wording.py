#!/usr/bin/env python3
"""Whose app it is, in every language and flavour the headset app is built from.

    python3 quest/test/wording.py <folder with the patched Wolvic source>

Cue is by Nathaniel School of Music. It is built on Wolvic by Igalia, and says so, with the licence.
"""
import re
import sys
from pathlib import Path

app = Path(sys.argv[1]) / "app/src"
# Where naming Wolvic or Igalia is right: the credit, and the places the experiences list comes from.
CREDIT = {"privacy_policy_section_1", "privacy_policy_section_2", "terms_service_section_1", "terms_service_section_2"}
NAMES = re.compile(r"wolvic|igalia|வோல்விக்|울빅", re.I)
found, strings = [], {}
files = [f for part in ("main", "gecko", "oculusvr") for f in sorted((app / part).glob("res/values*/*.xml"))]
assert len(files) > 25, "the app's words were not found"
for f in files:
    text = re.sub(r"<!--.*?-->", "", f.read_text(encoding="utf-8"), flags=re.S)
    for name, words in re.findall(r'<string name="([^"]+)"[^>]*>(.*?)</string>', text, re.S):
        if f.parent.name == "values":
            strings[name] = words
        if name not in CREDIT and NAMES.search(re.sub(r"https?://\S+", "", words)):
            found.append(f"{f.parent.name}/{name}: {words[:90]}")
        if re.search(r"Cue(,[^.]*)? (by|is a trademark of) Igalia|from Cue[ ,]|help Igalia", words):
            found.append(f"{f.parent.name}/{name} says Cue is Igalia's")
for f in sorted((app / "main/res/raw").glob("*.html")):
    if NAMES.search(f.read_text(encoding="utf-8")):
        found.append(f"{f.name} names Wolvic")

licence, privacy = strings["terms_service_section_1"], strings["privacy_policy_section_1"]
for where, words, needed in (
    ("licence", licence, ("made by Nathaniel School of Music", "built on Wolvic by Igalia", "Mozilla Public License 2.0",
                          "MPL-2.0", "mozilla.org/MPL/2.0", "github.com/jasonzacmusic/cue", "Wolvic is a trademark of Igalia",
                          "not made or endorsed by Igalia, Mozilla or Meta")),
    ("privacy", privacy, ("made by Nathaniel School of Music", "built on Wolvic by Igalia", "Mozilla Public License 2.0")),
):
    found += [f"the {where} page does not say: {n}" for n in needed if n not in words]
if found:
    sys.exit("FAIL\n" + "\n".join(found))
print(f"wording checks passed: {len(files)} files")
