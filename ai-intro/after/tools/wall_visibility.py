"""Which screens of the wall the audience actually sees, and how: from logs of the camera through the whole talk
(tools/wall_visibility.mjs), one per view size.

    python tools/wall_visibility.py media/clips/visibility/run-1920x1080.json run-1440x900.json run-390x844.json

For every screen (each day, and the screens that are no day at the wall's ends) and every frame, the screen's place
and height on the view follow from the camera (a centre and the world height on view). A screen counts as seen when
it is on the view, at least MIN_PX tall, and the wall isn't dimmed. Its speed is how far it moves on the view; the
page draws extra exposures (motion blur) once a screen moves more than BLUR_PX per 60th of a second. Heights are in
the pixels the page draws: CSS pixels × 1.5 on a phone (the page caps its resolution there).

Groups, the best one over all the view sizes:
  held_large   on view at a stop (the camera at rest, for as long as the talk stays there) and at least NEAR_PX
               tall: needs a sharp clip (192×144)
  held_small   on view at a stop, smaller: a 64×48 clip is enough
  passing      never at a stop, but on view sharp (not blurred) for at least PASS_S
  blurred      only seen blurred, or too briefly or too small
  never        never on view

Writes media/clips/visibility/screens.json (every screen: group, stops, tallest at a stop, seconds sharp and seen,
slowest speed, and the group at each view size) and path.json (the camera's route, for the map).
"""

import json
import sys
from pathlib import Path

import numpy as np

MIN_PX = 12          # smaller than this on the view is a speck
NEAR_PX = 96         # from this tall the 64×48 copy looks soft: a 192×144 clip
BLUR_PX = 5          # the page's motion blur starts past 5 px per 60th of a second (index.html, "motion blur")
PASS_S = 0.75        # seen sharp this long while the camera moves: long enough to notice movement in it
DIM_MAX = 0.5        # the wall dims while the camera is inside a screen
GROUPS = ['never', 'blurred', 'passing', 'held_small', 'held_large']
STOP_NAMES = {'up': 'today', 'in2': 'ELIZA, Jan 1966', 'inN': 'the cat network, Jun 2012', 'w2v': 'word2vec, Jan 2013',
              'in': 'the paper, Jun 2017', 'in4': 'ChatGPT, Nov 2022'}


def analyse(run):
    W, H = run['size']
    fps = run['fps']
    scale = 1.5 if W < 800 else 1.0              # drawn pixels per CSS pixel
    lay = run['layout']
    SW, SH = lay['SW'], lay['SH']
    X = np.array([d[1] for d in lay['days']] + [f[0] for f in lay['fillers']], dtype=np.float64)
    Y = np.array([d[2] for d in lay['days']] + [f[1] for f in lay['fillers']], dtype=np.float64)
    n = len(X)
    held_px = np.zeros(n)
    held_at = [set() for _ in range(n)]
    sharp_s = np.zeros(n)
    seen_s = np.zeros(n)
    vmin = np.full(n, np.inf)
    stop = None
    prev = None
    for t, cx, cy, span, ex, dim, resting, beat in run['frames']:
        k = H / span
        px = (X - cx) * k + W / 2
        py = (Y - cy) * k + H / 2
        hh, hw = SH * k, SW * k
        on = (px + hw / 2 > 0) & (px - hw / 2 < W) & (py + hh / 2 > 0) & (py - hh / 2 < H) \
            & (hh * scale >= MIN_PX) & (dim < DIM_MAX)
        if prev is not None:
            step = np.hypot(px - prev[0], py - prev[1]) * scale
            sharp_s += (on & (step * fps / 60.0 <= BLUR_PX)) / fps
            seen_s += on / fps
            vmin = np.where(on, np.minimum(vmin, step * fps), vmin)
        if resting:
            stop = stop or beat
            idx = np.nonzero(on)[0]
            held_px[idx] = np.maximum(held_px[idx], hh * scale)
            for j in idx:
                held_at[j].add(STOP_NAMES.get(stop, stop))
        else:
            stop = None
        prev = (px, py)
    g = np.zeros(n, dtype=int)
    g[seen_s > 0] = 1
    g[(seen_s > 0) & (sharp_s >= PASS_S)] = 2
    g[held_px > 0] = 3
    g[held_px >= NEAR_PX] = 4
    return {'size': f'{W}x{H}', 'group': g, 'held_px': held_px, 'held_at': held_at, 'sharp_s': sharp_s,
            'seen_s': seen_s, 'vmin': vmin, 'path': [[round(f[1], 3), round(f[2], 3), round(f[3], 3), f[6]] for f in run['frames']]}


def main():
    files = [Path(a) for a in sys.argv[1:]] or [Path('media/clips/visibility/run-1920x1080.json')]
    runs = [json.loads(f.read_text(encoding='utf-8')) for f in files]
    lay = runs[0]['layout']
    keys = [d[0] for d in lay['days']] + [None] * len(lay['fillers'])
    PX, PY = lay['SW'] + 0.22, lay['SH'] + 0.22
    cols = [round(d[1] / PX) for d in lay['days']] + [round(f[0] / PX) for f in lay['fillers']]
    rows = [round(d[2] / PY) for d in lay['days']] + [round(f[1] / PY) for f in lay['fillers']]
    res = [analyse(r) for r in runs]
    n = len(keys)
    best = np.max([r['group'] for r in res], axis=0)

    screens = []
    for j in range(n):
        stops = sorted(set().union(*[r['held_at'][j] for r in res]))
        vm = min(float(r['vmin'][j]) for r in res)
        screens.append({
            'day': keys[j], 'col': cols[j], 'row': rows[j], 'group': GROUPS[best[j]], 'stops': stops,
            'held_px': round(max(float(r['held_px'][j]) for r in res)),
            'sharp_s': round(max(float(r['sharp_s'][j]) for r in res), 2),
            'seen_s': round(max(float(r['seen_s'][j]) for r in res), 2),
            'v_min': None if not np.isfinite(vm) else round(vm),
            'by_size': {r['size']: GROUPS[r['group'][j]] for r in res},
        })
    out = files[0].parent
    (out / 'screens.json').write_text(json.dumps({'thresholds': {'MIN_PX': MIN_PX, 'NEAR_PX': NEAR_PX, 'BLUR_PX': BLUR_PX,
                                     'PASS_S': PASS_S}, 'sizes': [r['size'] for r in res], 'screens': screens},
                                     separators=(',', ':')), encoding='utf-8')
    (out / 'path.json').write_text(json.dumps({r['size']: r['path'] for r in res}, separators=(',', ':')), encoding='utf-8')

    isday = np.array([k is not None for k in keys])
    print(f'{n} screens ({isday.sum()} days, {(~isday).sum()} no-day); sizes: {", ".join(r["size"] for r in res)}')
    for gi in range(len(GROUPS) - 1, -1, -1):
        m = best == gi
        per = '  '.join(f"{r['size']} {(r['group'] == gi).sum()}" for r in res)
        print(f'  {GROUPS[gi]:11} {m.sum():6}  (days {(m & isday).sum():6})   per size: {per}')
    seen_only = np.array([s['v_min'] for s in screens if s['group'] == 'blurred'])
    if len(seen_only):
        print(f'  slowest a blurred screen ever moves: {seen_only.min():.0f} px/s')
    by_stop = {}
    for s in screens:
        for st in s['stops']:
            by_stop.setdefault(st, []).append(s)
    for st, ss in by_stop.items():
        ds = sorted(s['day'] for s in ss if s['day'])
        print(f'  {st:28} {len(ss):3} screens ({len(ds)} days, {sum(s["held_px"] >= NEAR_PX for s in ss)} large)')
    print(f'saved {out / "screens.json"}')


if __name__ == '__main__':
    main()
