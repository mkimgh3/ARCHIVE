"""Puts a stop's photos on the screens around it: as many screens as there are photos, the nearest to the stop's own
screen first (screens a desktop view holds before the ones only a phone shows), then the photos in date order across
those screens, top row to bottom, left to right. Starred photos take the screens nearest the stop's screen.

    python tools/stop_photos.py --stop "ELIZA, Jan 1966" --photos media/clips/src/1966/photos.json --out media/clips/1966-screens.json

photos.json: [{"name": "h1966-07-0", "when": "1965-10", "fav": false, ...}, ...] (from the Wall of TVs page's highlights).
The stop's held screens come from media/clips/visibility/screens.json, and where every screen sits from
media/clips/visibility/sources.json (__opening.layout(), dumped by tools/record_wall.mjs --eval).
Writes [{"name", "day": "1965-10-15", "row", "col", "desktop", "dist"}, ...]: one screen per photo, while screens last.
"""

import argparse
import json
import math
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
STOP_KEY = {'ELIZA, Jan 1966': 'eliza', 'the cat network, Jun 2012': 'nn', 'the paper, Jun 2017': 'paper',
            'ChatGPT, Nov 2022': 'gpt', 'today': 'today', 'word2vec, Jan 2013': 'w2v'}


def main():
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument('--stop', required=True)
    ap.add_argument('--photos', required=True)
    ap.add_argument('--out', required=True)
    ap.add_argument('--taken', help='comma-separated earlier --out files: their screens are left as they are')
    a = ap.parse_args()

    vis = ROOT / 'media/clips/visibility'
    screens = json.loads((vis / 'screens.json').read_text(encoding='utf-8'))['screens']
    lay = json.loads((vis / 'sources.json').read_text(encoding='utf-8'))['lay']
    pos = {k: (x, y) for k, x, y in lay['days']}
    sx, sy = lay['stops'][STOP_KEY[a.stop]]
    taken = set()
    for t in (a.taken or '').split(','):
        if t:
            taken |= {'-'.join(str(int(x)) for x in r['day'].split('-')) for r in json.loads(Path(t).read_text(encoding='utf-8'))}
    held = [s for s in screens if a.stop in s['stops'] and s['group'].startswith('held') and s['day'] in pos and s['day'] not in taken]
    if not held:
        raise SystemExit(f'no held screens for {a.stop!r}')
    desk = lambda s: s['by_size'].get('1920x1080', '').startswith('held')
    dist = lambda s: math.hypot(pos[s['day']][0] - sx, pos[s['day']][1] - sy)
    photos = json.loads(Path(a.photos).read_text(encoding='utf-8'))
    ring = sorted(held, key=lambda s: (not desk(s), dist(s)))[:len(photos)]   # the screens to fill, nearest first

    out = []
    favs = [p for p in photos if p.get('fav')]
    rest = sorted((p for p in photos if not p.get('fav')), key=lambda p: p['when'])
    free = list(ring)
    for p in favs:                                        # starred: nearest the stop's screen
        s = min(free, key=dist); free.remove(s); out.append((p, s))
    free.sort(key=lambda s: (pos[s['day']][1], pos[s['day']][0]))   # reading order: top row first, left to right
    out += list(zip(rest, free))

    rows = []
    for p, s in out:
        yy, mm, dd = (int(x) for x in s['day'].split('-'))
        rows.append({'name': p['name'], 'day': f'{yy:04d}-{mm:02d}-{dd:02d}', 'row': s['row'], 'col': s['col'], 'desktop': desk(s),
                     'dist': round(dist(s), 2), 'fav': bool(p.get('fav')), 'when': p['when']})
        print(f"{p['name']:12s} {p['when']}  ->  {yy}-{mm:02d}-{dd:02d}  {dist(s):.2f} from the stop"
              f"{'' if desk(s) else '  (phone view only)'}{'  *' if p.get('fav') else ''}")
    Path(a.out).write_text(json.dumps(rows, indent=1), encoding='utf-8')
    print(f'{len(rows)} photos on the {len(rows)} screens nearest {a.stop}')


if __name__ == '__main__':
    main()
