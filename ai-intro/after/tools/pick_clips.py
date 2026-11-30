"""Keeps the livelier of each photo's two takes and says which screens play it.

    python tools/pick_clips.py media/clips/today.json media/clips/visibility/today-screens.json --wall media/clips/wall-today.json

A jobs file makes two takes of each photo (ids "<base>-1" and "<base>-2", the "-a" first pass aside). Both go
through clip_strips.py (camera held still, loops closed or restarts trimmed); the one whose picture moves more is
kept, unless its loop shows a jump ("hitch" over 4) and the other's doesn't. The screens file
(visibility/today-screens.json) says which screens show which photo ("src", the photo's file name in src/today/);
the result is a {"clip id": [[sharp, layer, slot], ...]} file for clip_strips.py --wall.
"""

import argparse
import json
import re
import subprocess
import sys
from pathlib import Path

HERE = Path(__file__).resolve().parent
LINE = re.compile(r'^(\S+): .*hitch ([\d.]+), moving ([\d.]+)%')


def main():
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument('jobs')
    ap.add_argument('screens')
    ap.add_argument('--wall', required=True)
    ap.add_argument('--extra', default='{}', help='JSON {"src": "clip id"} for photos made elsewhere')
    a = ap.parse_args()

    jobs = json.loads(Path(a.jobs).read_text(encoding='utf-8'))['jobs']
    raw = Path(a.jobs).resolve().parent / 'raw'
    takes = sorted({j['id'] for j in jobs if re.search(r'-\d$', j['id']) and (raw / f"{j['id']}.mp4").exists()})
    res = subprocess.run([sys.executable, '-X', 'utf8', str(HERE / 'clip_strips.py'), '--reuse', *takes],
                         capture_output=True, text=True, encoding='utf-8')
    score = {}
    for ln in res.stdout.splitlines():
        m = LINE.match(ln)
        if m:
            score[m.group(1)] = (float(m.group(2)), float(m.group(3)))
            print(ln)
    if res.returncode:
        print(res.stderr[-2000:])

    chosen = {}
    for base in sorted({t[:-2] for t in takes}):
        cands = [(t, *score[t]) for t in (f'{base}-1', f'{base}-2') if t in score]
        if not cands:
            print(f'{base}: no take made')
            continue
        clean = [c for c in cands if c[1] <= 4] or cands
        best = max(clean, key=lambda c: c[2])
        src = re.sub(r'^t', '', base)                              # "tn108" -> "n108"
        chosen[src] = best[0]
        flag = '   <- under 15%, look at it' if best[2] < 15 else ''
        print(f'{src}: keep {best[0]} (moving {best[2]}%, hitch {best[1]}){flag}')
    chosen.update(json.loads(a.extra))

    screens = json.loads(Path(a.screens).read_text(encoding='utf-8'))['screens']
    wall = {}
    for s in screens:
        cid = chosen.get(s['src'])
        if cid:
            # a screen named by its day ("1965-11-14"; cliptest.js gives it a sharp tile), or by what it shows
            wall.setdefault(cid, []).append(s['day'] if s.get('day') else [s['sharp'], s['layer'], s['slot']])
        else:
            print(f"{s['screen']} ({s['src']}): no clip")
    Path(a.wall).write_text(json.dumps(wall, indent=1), encoding='utf-8')
    print(f'{a.wall}: {len(wall)} clips on {sum(map(len, wall.values()))} screens')


if __name__ == '__main__':
    main()
