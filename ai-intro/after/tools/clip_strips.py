"""Turns ComfyUI's clips into what the wall plays: seamless loops at 24 frames a second, as strips of 192×144 and
64×48 frames.

    python tools/clip_strips.py pin-crowd pin-1985-anchor ...      named clips in media/clips/raw/
    python tools/clip_strips.py --all                              every clip there
    python tools/clip_strips.py --wall wall-test.json              also write the ?clips test's media/clips/test/wall.json

Loops (docs/comfy-tv-clips-plan.md, section 3):
  held   for pinloop clips, which start and end on the same picture: the last frame (a copy of the first) is dropped,
         and the 6 frames either side of the join are remade by motion interpolation from the 7th frame before it to
         the 7th after, so the hand-over into the held picture is as smooth as the rest of the clip. Every frame is
         kept: 49 made → 48 played, 2 s at 24 a second.
  cut    for clips made without a held picture (i2v, t2v): played as made, then from the start again, the way a TV
         replays a clip. For one-way events (a lift-off, a wave breaking, a storm turning) that can't come back to
         where they began. The first --trim frames (default 6) are left out: a clip made from a photo spends them
         settling from the photo's colours into the model's.
  xfade  the last 8 frames blended into the first 8
  bounce forwards then backwards
Before that, the camera is held still: the model often drifts, zooms or shakes it a little. The shift and zoom that
most tracked points share (the background, the coast) is measured frame to frame and taken out, and the picture is
enlarged just enough (at most 12%) to hide the edges that uncovers. Turns of the subject itself (a storm) aren't
camera movement and are kept. Where most of the picture moves (clouds), a job can say where the still ground is:
"steady_box": [x0, y0, x1, y1] at 640×480. --steady 0 leaves the camera as made.
"hitch" in the output is the biggest frame-to-frame jump around the whole loop, against the steps near it.
Clips straight from the model score 1.5–3; above about 3 a jump shows (a cut clip shows its restart, as meant).
"moving" is the share of the picture that visibly changes over a quarter second, seen at 48×36 so film grain and
brightness flicker don't count. The 5 s chanting crowd scores about 35%; under about 15% a clip reads as a still.

Writes, in media/clips/test/ (or --out):
  <id>-near.jpg   the frames at 192×144 side by side
  <id>-far.jpg    the frames at 64×48 side by side
  <id>-loop.mp4   the loop at 640×480, played 4 times, to look at
"""

import argparse
import json
import subprocess
import tempfile
from pathlib import Path

import cv2
import numpy as np
from PIL import Image, ImageChops, ImageStat

ROOT = Path(__file__).resolve().parent.parent       # ai-intro/after
RAW = ROOT / 'media' / 'clips' / 'raw'
FPS = 24
NEAR, FAR = (192, 144), (64, 48)
JOIN = 6                                            # frames remade either side of a held loop's join


def read_frames(mp4):
    with tempfile.TemporaryDirectory() as tmp:
        subprocess.run(['ffmpeg', '-v', 'error', '-i', str(mp4), f'{tmp}/%04d.png'], check=True)
        return [Image.open(p).convert('RGB').copy() for p in sorted(Path(tmp).glob('*.png'))]


def fit43(im):
    """Crops to 4:3 around the centre."""
    w, h = im.size
    if abs(w / h - 4 / 3) < 0.01:
        return im
    if w / h > 4 / 3:
        nw = round(h * 4 / 3)
        return im.crop(((w - nw) // 2, 0, (w - nw) // 2 + nw, h))
    nh = round(w * 3 / 4)
    return im.crop((0, (h - nh) // 2, w, (h - nh) // 2 + nh))


def tween(a, b, n):
    """n frames from a to b, by motion-compensated interpolation (ffmpeg minterpolate)."""
    with tempfile.TemporaryDirectory() as t:
        a.save(f'{t}/1.png')
        b.save(f'{t}/2.png')
        b.save(f'{t}/3.png')
        subprocess.run(['ffmpeg', '-v', 'error', '-framerate', '1', '-i', f'{t}/%d.png', '-vf',
                        f'minterpolate=fps={n + 1}:mi_mode=mci:mc_mode=aobmc:me_mode=bidir:vsbmc=1:scd=none',
                        f'{t}/o%03d.png'], check=True)
        outs = sorted(Path(t).glob('o*.png'))
        return [Image.open(p).convert('RGB').copy() for p in outs[1:n + 1]]


def make_loop(frames, how):
    if how == 'held':
        f = list(frames[:-1])                       # the last is the first again
        k = JOIN
        tw = tween(f[-k - 1], f[k], 2 * k)          # from the 7th before the join to the 7th after
        f[-k:] = tw[:k]
        f[:k] = tw[k:]
        return f
    if how == 'cut':
        return list(frames)
    if how == 'bounce':
        return list(frames) + list(frames[-2:0:-1])
    x = 8                                           # xfade
    body = list(frames[:-x])
    for i in range(x):
        body[i] = Image.blend(frames[-x + i], frames[i], (i + 1) / (x + 1))
    return body


def strip(frames, size):
    w, h = size
    im = Image.new('RGB', (w * len(frames), h))
    for i, f in enumerate(frames):
        im.paste(f.resize(size, Image.LANCZOS), (i * w, 0))
    return im


def preview(frames, dest, repeat=4):
    with tempfile.TemporaryDirectory() as tmp:
        k = 0
        for _ in range(repeat):
            for f in frames:
                f.save(f'{tmp}/{k:04d}.png')
                k += 1
        subprocess.run(['ffmpeg', '-v', 'error', '-y', '-framerate', str(FPS), '-i', f'{tmp}/%04d.png',
                        '-vf', 'scale=640:480:flags=lanczos', '-c:v', 'libx264', '-pix_fmt', 'yuv420p', '-crf', '18',
                        str(dest)], check=True)


def hitch(frames):
    """The biggest jump around the loop (the join included), against the steps 2 and 3 frames either side."""
    def d(a, b):
        return ImageStat.Stat(ImageChops.difference(a, b)).mean[0]
    f = [x.resize((64, 48)) for x in frames]
    n = len(f)
    st = [d(f[i], f[(i + 1) % n]) for i in range(n)]
    worst = max(st[i] / (sum(st[(i + k) % n] for k in (-3, -2, 2, 3)) / 4 + 0.3) for i in range(n))
    return round(worst, 1)


def camera_path(frames, box=None):
    """Per frame, the zoom s and shift t (x' = s x + t, at 640×480) from the first frame: what most tracked points
    share, so the background rather than what moves in front of it. Only shift and zoom: a turn is the subject's."""
    g = [cv2.cvtColor(np.asarray(f.resize((640, 480), Image.BILINEAR)), cv2.COLOR_RGB2GRAY) for f in frames]
    rng = np.random.default_rng(1)
    mask = None
    if box:
        mask = np.zeros((480, 640), np.uint8)
        mask[box[1]:box[3], box[0]:box[2]] = 255
    S, T, path = 1.0, np.zeros(2), [(1.0, np.zeros(2))]
    for a, b in zip(g, g[1:]):
        s, t = 1.0, np.zeros(2)
        pts = cv2.goodFeaturesToTrack(a, 600, 0.01, 7, mask=mask)
        if pts is not None and len(pts) >= 20:
            nxt, st, _ = cv2.calcOpticalFlowPyrLK(a, b, pts, None)
            back, st2, _ = cv2.calcOpticalFlowPyrLK(b, a, nxt, None)
            ok = (st.ravel() == 1) & (st2.ravel() == 1) & (np.linalg.norm(back - pts, axis=2).ravel() < 0.5)
            P, Q = pts[ok, 0].astype(np.float64), nxt[ok, 0].astype(np.float64)
            best = None
            for _ in range(300 if len(P) >= 20 else 0):          # RANSAC for x' = s x + t
                i, j = rng.choice(len(P), 2, replace=False)
                d = np.linalg.norm(P[i] - P[j])
                if d < 20:
                    continue
                si = np.linalg.norm(Q[i] - Q[j]) / d
                ti = Q[i] - si * P[i]
                inl = np.linalg.norm(Q - (si * P + ti), axis=1) < 0.75
                if best is None or inl.sum() > best.sum():
                    best = inl
            if best is not None and best.sum() >= max(20, 0.3 * len(P)):
                Pm, Qm = P[best], Q[best]                        # least squares on the inliers
                pc, qc = Pm.mean(0), Qm.mean(0)
                s = float(((Pm - pc) * (Qm - qc)).sum() / ((Pm - pc) ** 2).sum())
                t = qc - s * pc
        S, T = s * S, s * T + t
        path.append((S, T.copy()))
    return path


def steady(frames, closed, cap=0.12, box=None):
    """The frames with the camera held where it was on the first. closed: the clip ends on its first frame (a held
    loop), so what is left of the path at the end is spread over the clip and the loop still closes."""
    path = camera_path(frames, box)
    n = len(frames) - 1
    if closed and n > 0:
        Sn, Tn = path[-1]
        path = [(S * Sn ** (-i / n), T - (i / n) * Tn) for i, (S, T) in enumerate(path)]
    w, h = frames[0].size
    c = np.array([w / 2, h / 2])
    k = np.array([w / 640, h / 480])
    corners = np.array([[0, 0], [w, 0], [0, h], [w, h]], np.float64)
    zoom = 1.0                                                   # enough to keep every frame's edges out of sight
    for S, T in path:
        for zz in np.arange(1.0, 1 + cap + 1e-9, 0.005):
            src = S * (c + (corners - c) / zz) + T * k
            if (src >= -0.5).all() and (src[:, 0] <= w + 0.5).all() and (src[:, 1] <= h + 0.5).all():
                break
        zoom = max(zoom, zz)
    yy, xx = np.mgrid[0:h, 0:w].astype(np.float64)
    out = []
    for f, (S, T) in zip(frames, path):
        mx = S * (c[0] + (xx - c[0]) / zoom) + T[0] * k[0]
        my = S * (c[1] + (yy - c[1]) / zoom) + T[1] * k[1]
        im = cv2.remap(np.asarray(f), mx.astype(np.float32), my.astype(np.float32), cv2.INTER_CUBIC, borderMode=cv2.BORDER_REFLECT)
        out.append(Image.fromarray(im))
    drift = max(np.abs(T).max() for _, T in path)
    return out, zoom, drift


def look_1960s(frames, seed=0):
    """A 1960s TV broadcast, as a set of the time showed it: black and white, soft (about 160 lines of detail at this
    size), a faint ghost to the right from a reflected signal, bright parts blooming, greys instead of black and white
    (lifted blacks, rolled-off whites), a little flicker and coarse grain that changes every frame. The wall's shader
    adds the tube, scan lines and the old sets' tint on top."""
    rng = np.random.default_rng(seed)
    out = []
    for f in frames:
        a = np.asarray(f.convert('L').resize((640, 480), Image.BILINEAR), np.float32) / 255
        a = cv2.resize(cv2.resize(a, (200, 150), interpolation=cv2.INTER_AREA), (640, 480), interpolation=cv2.INTER_CUBIC)
        a = cv2.GaussianBlur(a, (0, 0), 1.3)
        a = 0.86 * a + 0.14 * np.roll(a, 10, axis=1)                    # ghost
        a = a + 0.45 * cv2.GaussianBlur(np.clip(a - 0.72, 0, 1), (0, 0), 9)   # bloom
        a = 0.12 + 0.74 * np.clip(a, 0, 1) ** 0.92                      # lifted blacks, soft whites
        grain = cv2.resize(rng.normal(0, 0.03, (120, 160)).astype(np.float32), (640, 480), interpolation=cv2.INTER_LINEAR)
        a = a * (1 + rng.normal(0, 0.02)) + grain                       # flicker and grain
        out.append(Image.fromarray((np.clip(a, 0, 1) * 255).astype(np.uint8)).convert('RGB'))
    return out


LOOKS = {'1960s': look_1960s}


def moving(frames, lag=6):
    """Share of the picture (%) that changes by more than 8/255 over lag frames, at 48×36, brightness shifts removed."""
    a = np.stack([np.asarray(f.convert('L').resize((48, 36), Image.BOX), np.float32) for f in frames])
    a -= a.mean(axis=(1, 2), keepdims=True)
    return round(100 * float((np.abs(a - np.roll(a, -lag, axis=0)) > 8).mean()), 1)


def main():
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument('ids', nargs='*')
    ap.add_argument('--all', action='store_true')
    ap.add_argument('--how', choices=['auto', 'held', 'cut', 'xfade', 'bounce'], default='auto',
                    help='auto: held for pinloop clips, cut for the rest')
    ap.add_argument('--steady', type=int, default=1, help='1: hold the camera still (default), 0: as made')
    ap.add_argument('--look', choices=sorted(LOOKS) + [''], help='an era\'s broadcast look (default: the job\'s "look", else none)')
    ap.add_argument('--reuse', action='store_true', help='skip clips already made from the same raw clip (their <id>-score.json)')
    ap.add_argument('--trim', type=int, help='cut clips: frames left out at the start (default: the job trim, else 6)')
    ap.add_argument('--out', default=str(ROOT / 'media' / 'clips' / 'test'))
    ap.add_argument('--wall', help='a {"clip id": ["day" or [sharp, layer, slot], ...]} file: write wall.json for the ?clips test')
    a = ap.parse_args()

    out = Path(a.out)
    out.mkdir(parents=True, exist_ok=True)
    ids = [p.stem for p in sorted(RAW.glob('*.mp4'))] if a.all else a.ids
    counts = {}
    for cid in ids:
        meta_path = RAW / f'{cid}.json'
        meta = json.loads(meta_path.read_text(encoding='utf-8')) if meta_path.exists() else {}
        score_path = out / f'{cid}-score.json'
        want_look = a.look if a.look is not None else meta.get('look', '')
        if a.reuse and score_path.exists() and (out / f'{cid}-near.jpg').exists() \
                and score_path.stat().st_mtime >= (RAW / f'{cid}.mp4').stat().st_mtime:
            sc = json.loads(score_path.read_text(encoding='utf-8'))   # made already, from this same clip
            if sc.get('look', '') == want_look:
                counts[cid] = sc['frames']
                print(sc['line'])
                continue
        how = a.how if a.how != 'auto' else ('held' if meta.get('mode') == 'pinloop' else 'cut')
        frames = [fit43(f) for f in read_frames(RAW / f'{cid}.mp4')]
        if how == 'cut':
            trim = a.trim if a.trim is not None else int(meta.get('trim', 0 if meta.get('mode') == 'spin' else 6))
            frames = frames[trim:]
        note = ''
        if a.steady and meta.get('mode') != 'spin':
            frames, zoom, drift = steady(frames, closed=(how == 'held'), box=meta.get('steady_box'))
            note = f', camera held (drift {drift:.0f} px, zoom {100 * (zoom - 1):.0f}%)'
        loop = make_loop(frames, how)
        line = f'{cid}: {len(frames)} frames -> {len(loop)} ({how}), hitch {hitch(loop)}, moving {moving(loop)}%{note}'
        look = a.look if a.look is not None else meta.get('look', '')
        if look:                                        # scored before the look: its grain would count as movement
            loop = LOOKS[look](loop, seed=sum(map(ord, cid)))
            line += f', {look} look'
        strip(loop, NEAR).save(out / f'{cid}-near.jpg', quality=90)
        strip(loop, FAR).save(out / f'{cid}-far.jpg', quality=92)
        preview(loop, out / f'{cid}-loop.mp4')
        counts[cid] = len(loop)
        score_path.write_text(json.dumps({'frames': len(loop), 'line': line, 'look': look}), encoding='utf-8')
        print(line)

    if a.wall:
        spec = {}                                       # several stops' files (comma-separated) make one wall.json
        for w in a.wall.split(','):
            for cid, where in json.loads(Path(w).read_text(encoding='utf-8')).items():
                spec.setdefault(cid, []).extend(where)
        def frames_of(cid):
            if cid in counts:
                return counts[cid]
            with Image.open(out / f'{cid}-far.jpg') as im:            # made in an earlier run
                return im.width // FAR[0]
        wall = {'fps': FPS, 'clips': [{'id': cid, 'near': f'{cid}-near.jpg', 'far': f'{cid}-far.jpg', 'frames': frames_of(cid),
                                       'days': [x for x in where if isinstance(x, str)],
                                       'screens': [x for x in where if not isinstance(x, str)]} for cid, where in spec.items()]}
        (out / 'wall.json').write_text(json.dumps(wall, indent=1), encoding='utf-8')
        print(f'wall.json: {len(wall["clips"])} clips on {sum(len(c["days"]) + len(c["screens"]) for c in wall["clips"])} screens, {FPS} fps')


if __name__ == '__main__':
    main()
