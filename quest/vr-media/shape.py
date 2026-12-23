#!/usr/bin/env python3
"""What shape a film is, from its name, its folder and its size. The same rules as VrShape.java in the app
(quest/patches); quest/test/vr_shape_test.py checks that the two give the same answer.

  shape.py < lines of: name <tab> folder <tab> width <tab> height
  prints:             shape number, eyes (0 one, 1 side by side, 2 top and bottom), swapped, folder on the headset
"""
import re
import sys

FLAT, FLAT_SBS, FLAT_TB, HALF, HALF_3D, SPHERE, SPHERE_3D, FISHEYE, FISHEYE_3D = range(9)
MONO, SBS, TB = range(3)
STEREO = (FLAT_SBS, FLAT_TB, HALF_3D, SPHERE_3D, FISHEYE_3D)


def _word(words):
    return re.compile('(?<![a-z0-9])(' + words + ')(?![a-z0-9])')


_RUN_TOGETHER = re.compile(r'(180|360) ?(sbs|tb|lr|rl|ou|3dh|3dv|3d)\b', re.A)
_MONO = _word('mono|2d')
_TB = _word('h?tb|h?ou|3dv|over[- ]?under|top[- ]?(and[- ]?)?bottom')
_SBS = _word('h?sbs|lr|rl|3dh|left[- ]?right|side[- ]?by[- ]?side')
_3D = _word('3d')
_FISHEYE = _word(r'fisheye ?(180|190|200|220)?|f180|mkx ?200|vrca ?220|rf ?5\.?2|190 ?deg|200 ?deg')
_180 = _word('vr ?180|180x180|180 ?(\u00b0|deg|degrees?|vr)?')
_360 = _word('vr ?360|fb ?360|360x180|360 ?(\u00b0|deg|degrees?|vr|video)?')
_SWAPPED = _word('rl')


def words(name):
    return _RUN_TOGETHER.sub(r'\1 \2', re.sub(r'%20|[_+\[\](){},]', ' ', name.lower()))


def eyes(shape, ratio):
    if shape == FLAT_SBS:
        return SBS
    if shape == FLAT_TB:
        return TB
    if shape in (HALF_3D, FISHEYE_3D):
        return TB if 0 < ratio < 0.75 else SBS
    if shape == SPHERE_3D:
        return SBS if ratio > 3 else TB
    return MONO


def _from_words(text, ratio):
    mono = bool(_MONO.search(text))
    tb = not mono and bool(_TB.search(text))
    sbs = not mono and not tb and bool(_SBS.search(text))
    says_sbs = sbs or (not mono and bool(_3D.search(text)))
    fisheye, half, sphere = (bool(p.search(text)) for p in (_FISHEYE, _180, _360))
    if mono:
        shape = FISHEYE if fisheye else HALF if half else SPHERE if sphere else FLAT
    elif fisheye:
        shape = FISHEYE_3D if abs(ratio - 2) < 0.25 or says_sbs or tb else FISHEYE
    elif half:
        shape = HALF_3D if tb or says_sbs or abs(ratio - 2) < 0.12 else HALF
    elif sphere:
        shape = SPHERE_3D if says_sbs or tb or abs(ratio - 1) < 0.08 else SPHERE
    elif sbs or (says_sbs and ratio > 3.2):
        shape = FLAT_SBS
    else:
        shape = FLAT_TB if tb else FLAT
    packing = MONO if mono else TB if tb else SBS if sbs else eyes(shape, ratio)
    if shape not in STEREO:
        packing = MONO
    return shape, packing, int(packing != MONO and bool(_SWAPPED.search(text)))


def guess(name, folder='', width=0, height=0):
    """(shape, eyes, swapped)"""
    ratio = width / height if width > 0 and height > 0 else 0
    text = words(name)
    found = _from_words(text, ratio)
    if found[0] != FLAT or _MONO.search(text):
        return found
    if folder:
        text = words(folder)
        by_folder = _from_words(text, ratio)
        if by_folder[0] != FLAT:
            return by_folder
        if _3D.search(text):
            return (FLAT_TB, TB, 0) if 0 < ratio < 1.2 else (FLAT_SBS, SBS, 0)
    if width >= 5000 and abs(ratio - 2) < 0.01:
        return HALF_3D, SBS, 0
    if width >= 3840 and abs(ratio - 1) < 0.01:
        return SPHERE_3D, TB, 0
    return found


def folder(shape):
    if shape in (HALF, HALF_3D, FISHEYE, FISHEYE_3D):
        return '180 3D' if shape in STEREO else '180'
    if shape in (SPHERE, SPHERE_3D):
        return '360 3D' if shape in STEREO else '360'
    return '3D Films' if shape in STEREO else 'Films'


if __name__ == '__main__':
    for line in sys.stdin.buffer.read().decode('utf-8').splitlines():
        part = line.split('\t')
        size = int(part[2]), int(part[3])
        result = guess(part[0], part[1], *size)
        there = folder(result[0])
        # "same" when the library will see the film the same way once it is in that folder.
        print(*result, 'same' if guess(part[0], there, *size) == result else 'check', there)
