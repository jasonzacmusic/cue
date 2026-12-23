#!/usr/bin/env python3
"""The app (VrShape.java) and the script that fills the headset (quest/vr-media/shape.py) agree on every film.
  vr_shape_test.py <java> <folder with the compiled classes>
Where a page's player (vrscreen.js) knows a name, cinema.test.js and VrLibraryTest.java hold the same cases."""
import itertools
import os
import subprocess
import sys

here = os.path.dirname(os.path.abspath(__file__))
marks = ['', '180', '360', 'VR180', 'vr 360', '180x180', '360x180', 'FB360', 'MKX200', 'FISHEYE190', 'fisheye', 'VRCA220', 'RF5.2',
         '360p', '180\u00b0', '360sbs', '180_3dh', 'F180', '2160p', '1180']
eyes = ['', 'LR', 'RL', 'SBS', 'HSBS', 'TB', 'OU', 'HOU', '3D', 'mono', '2D', '3dv', 'side-by-side', 'top-bottom', 'Over Under']
sizes = [(0, 0), (1920, 1080), (3840, 1080), (1920, 2160), (3840, 1920), (5760, 2880), (4096, 4096), (2048, 4096), (7680, 1920)]
folders = ['', '180 3D', '180', '360 3D', '360', '3D Films', 'Films', 'Holiday']
lines = []
for mark, eye, (w, h), folder in itertools.product(marks, eyes, sizes, folders):
    for name in ('Film_%s_%s.mp4' % (mark, eye), 'Film [%s] %s 8K.mkv' % (eye, mark), '%s.film-%s.webm' % (mark, eye)):
        lines.append('%s\t%s\t%d\t%d' % (name, folder, w, h))
text = ('\n'.join(lines) + '\n').encode('utf-8')
app = subprocess.run([sys.argv[1], '-cp', sys.argv[2], 'com.igalia.wolvic.vrlibrary.VrShape'], input=text, capture_output=True, check=True)
script = subprocess.run([sys.executable, os.path.join(here, '..', 'vr-media', 'shape.py')], input=text, capture_output=True, check=True)
a = app.stdout.decode().splitlines()
# The script also says whether the film's new folder keeps its shape.
b = [' '.join(part[:3] + part[4:]) for part in (line.split(' ') for line in script.stdout.decode().splitlines())]
assert len(a) == len(b) == len(lines), (len(a), len(b), len(lines))
wrong = [(l, x, y) for l, x, y in zip(lines, a, b) if x != y]
if wrong:
    for l, x, y in wrong[:10]:
        print('%r: the app says %s, the script says %s' % (l, x, y))
    sys.exit('%d of %d films differ' % (len(wrong), len(lines)))
assert len(set(a)) > 12, 'every kind of film came up'
print('Film shapes: the app and the script agree on %d names' % len(lines))
