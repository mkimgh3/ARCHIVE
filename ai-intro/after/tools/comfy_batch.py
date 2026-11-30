"""Makes the wall's moving pictures with the local ComfyUI, one clip at a time.

    python tools/comfy_batch.py                       every job in media/clips/jobs.json
    python tools/comfy_batch.py --only hurricane,crowd
    python tools/comfy_batch.py --part 2/3            this machine's share when three PCs split the list

Reads media/clips/jobs.json:

    {"defaults": {"frames": 49, "width": 640, "height": 480, ...},
     "jobs": [{"id": "1969-launch", "mode": "t2v", "prompt": "...", "seed": 7}, ...]}

mode  t2v      text only (Wan 2.2 5B)
      i2v      from a picture (Wan 2.2 5B, the picture is the first frame)
      pinloop  from a picture held as both the first and the last frame, so the clip loops (Wan 2.2 5B: the
               picture's latent is put in at both ends and kept out of the sampling)
      bridge   a loop made from another clip ("from_clip"): it starts on that clip's frames k..k+4 ("from_frame",
               default 24) and ends on its frames k-4..k-1, so its last frame runs on into its first like real
               footage (Wan 2.2 5B, those frames' latents held, the rest made)
      loop     the same with Wan 2.2 5B Fun Inpaint; in the test it did not keep to the picture

A job's picture is "image" (a file, relative to the jobs file) or "from_clip": another clip's id, whose frame
"from_frame" (default 0) is taken as the picture. That makes a looping clip from a text-only one: a t2v job first,
then a pinloop job from its first frame.

Each job is sent to ComfyUI's POST /prompt as one of the workflows in tools/comfy/ (API format, so they also open
in ComfyUI) with its fields filled in. The result is saved as media/clips/raw/<id>.mp4, with <id>.json beside it
(the settings and how long the run took). A clip that is already there is skipped, so the batch can be stopped and
started again at any time; a job still in ComfyUI's queue from a run that was stopped is waited for, not sent again.
"""

import argparse
import json
import mimetypes
import subprocess
import sys
import time
import urllib.parse
import urllib.request
import uuid
from pathlib import Path

HERE = Path(__file__).resolve().parent            # ai-intro/after/tools
ROOT = HERE.parent                                # ai-intro/after
FLOWS = {
    't2v': HERE / 'comfy' / 'wan5b_ti2v.api.json',
    'i2v': HERE / 'comfy' / 'wan5b_ti2v.api.json',
    'loop': HERE / 'comfy' / 'wan5b_loop.api.json',
    'pinloop': HERE / 'comfy' / 'wan5b_pinloop.api.json',
    'bridge': HERE / 'comfy' / 'wan5b_bridge.api.json',
}
FAST_LORA = 'Wan2_2_5B_FastWanFullAttn_lora_rank_128_bf16.safetensors'

# Wan's own negative prompt (it was trained with it), without "many people in the background" (the wall is full of
# crowds), plus what the wall can't use
NEGATIVE = ('色调艳丽，过曝，静态，细节模糊不清，字幕，风格，作品，画作，画面，静止，整体发灰，最差质量，低质量，JPEG压缩残留，丑陋的，'
            '残缺的，多余的手指，画得不好的手部，画得不好的脸部，畸形的，毁容的，形态畸形的肢体，手指融合，静止不动的画面，杂乱的背景，'
            '三条腿，倒着走, on-screen text, captions, subtitles, logo, watermark, cartoon, CGI, 3D render')

DEFAULTS = {
    'frames': 49, 'width': 640, 'height': 480, 'fps': 24,
    'steps': 20, 'cfg': None, 'sampler': 'uni_pc', 'scheduler': 'simple', 'shift': 8,
    'fast': False, 'fast_strength': 1.0, 'negative': NEGATIVE, 'seed': 1,
}
FAST = {'steps': 4, 'cfg': 1.0, 'sampler': 'euler', 'scheduler': 'simple'}   # used when a job says "fast": true


class Comfy:
    def __init__(self, host):
        self.base = f'http://{host}'
        self.client = uuid.uuid4().hex

    def _req(self, path, data=None, headers=None, timeout=60):
        req = urllib.request.Request(self.base + path, data=data, headers=headers or {})
        with urllib.request.urlopen(req, timeout=timeout) as r:
            return r.read()

    def get(self, path):
        return json.loads(self._req(path))

    def post(self, path, body):
        return json.loads(self._req(path, json.dumps(body).encode(), {'Content-Type': 'application/json'}))

    def upload(self, path):
        """Puts a picture in ComfyUI's input/clips folder; returns the name LoadImage wants."""
        boundary = uuid.uuid4().hex
        ctype = mimetypes.guess_type(path.name)[0] or 'application/octet-stream'
        parts = []
        for name, value in (('subfolder', 'clips'), ('overwrite', 'true'), ('type', 'input')):
            parts.append(f'--{boundary}\r\nContent-Disposition: form-data; name="{name}"\r\n\r\n{value}\r\n'.encode())
        parts.append(f'--{boundary}\r\nContent-Disposition: form-data; name="image"; filename="{path.name}"\r\n'
                     f'Content-Type: {ctype}\r\n\r\n'.encode() + path.read_bytes() + b'\r\n')
        parts.append(f'--{boundary}--\r\n'.encode())
        res = json.loads(self._req('/upload/image', b''.join(parts),
                                   {'Content-Type': f'multipart/form-data; boundary={boundary}'}))
        return f"{res['subfolder']}/{res['name']}" if res.get('subfolder') else res['name']

    def queued(self, prefix):
        """The prompt id of a queued or running job that saves under prefix, if any."""
        q = self.get('/queue')
        for item in q.get('queue_running', []) + q.get('queue_pending', []):
            prompt = item[2]
            if any(n.get('class_type') == 'SaveVideo' and n['inputs'].get('filename_prefix') == prefix
                   for n in prompt.values()):
                return item[1]
        return None

    def wait(self, prompt_id, poll=2.0):
        while True:
            h = self.get(f'/history/{prompt_id}')
            if prompt_id in h:
                st = h[prompt_id].get('status', {})
                if st.get('completed') or st.get('status_str') in ('success', 'error'):
                    return h[prompt_id]
            time.sleep(poll)

    def download(self, info, dest):
        q = urllib.parse.urlencode({'filename': info['filename'], 'subfolder': info.get('subfolder', ''),
                                    'type': info.get('type', 'output')})
        dest.write_bytes(self._req(f'/view?{q}', timeout=300))


def build(job, image_name):
    """The job's workflow, API format, with its fields filled in."""
    flow = json.loads(FLOWS[job['mode']].read_text(encoding='utf-8'))
    for n in flow.values():
        n.pop('_meta', None)
    flow['6']['inputs']['text'] = job['prompt']
    flow['7']['inputs']['text'] = job['negative']
    size = flow['55' if '55' in flow else '73']['inputs']
    size.update(width=job['width'], height=job['height'], length=job['frames'])
    if '60' in flow:                                  # pinloop: the picture at clip size, and as a still clip
        flow['60']['inputs'].update(width=job['width'], height=job['height'])
        flow['61']['inputs']['amount'] = job['frames']
        flow['66']['inputs']['batch_size'] = (job['frames'] - 1) // 4 + 1 - 2    # latent frames between the two held
    if job['mode'] == 'bridge':                       # loops back into another clip at its frame k
        kf = int(job.get('from_frame', 24))
        flow['80']['inputs']['file'] = image_name
        flow['82']['inputs']['batch_index'] = kf
        flow['83']['inputs']['batch_index'] = kf - 5
        flow['66']['inputs']['batch_size'] = (job['frames'] - 1) // 4 + 1 - 3    # latent frames made
    elif job['mode'] == 't2v':
        del size['start_image']
        del flow['56']
    else:
        flow['56']['inputs']['image'] = image_name
    k = flow['3']['inputs']
    k.update(seed=job['seed'], steps=job['steps'], sampler_name=job['sampler'], scheduler=job['scheduler'])
    if job['cfg'] is not None:
        k['cfg'] = job['cfg']
    flow['48']['inputs']['shift'] = job['shift']
    if job['fast']:
        flow['90'] = {'class_type': 'LoraLoaderModelOnly',
                      'inputs': {'model': ['37', 0], 'lora_name': FAST_LORA, 'strength_model': job['fast_strength']}}
        flow['48']['inputs']['model'] = ['90', 0]
    flow['57']['inputs']['fps'] = job['fps']
    flow['58']['inputs']['filename_prefix'] = f"clips/{job['id']}"
    return flow


def run_seconds(entry):
    """How long ComfyUI spent on the job, from its own start and finish messages."""
    t0 = t1 = None
    for name, data in entry.get('status', {}).get('messages', []):
        if name == 'execution_start':
            t0 = data.get('timestamp')
        elif name in ('execution_success', 'execution_error', 'execution_interrupted'):
            t1 = data.get('timestamp')
    return round((t1 - t0) / 1000, 1) if t0 and t1 else None


def main():
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument('jobs', nargs='?', default=str(ROOT / 'media' / 'clips' / 'jobs.json'))
    ap.add_argument('--only', help='comma-separated job ids')
    ap.add_argument('--part', help='k/n: take every n-th job starting at the k-th (1-based), to split the list over PCs')
    ap.add_argument('--host', default='127.0.0.1:8188')
    ap.add_argument('--out', help='where the clips go (default media/clips/raw beside the jobs file)')
    ap.add_argument('--dry', action='store_true', help='print the filled-in workflows, send nothing')
    a = ap.parse_args()

    jobs_path = Path(a.jobs).resolve()
    spec = json.loads(jobs_path.read_text(encoding='utf-8'))
    out = Path(a.out).resolve() if a.out else jobs_path.parent / 'raw'
    out.mkdir(parents=True, exist_ok=True)

    jobs = []
    for j in spec['jobs']:
        job = {**DEFAULTS, **spec.get('defaults', {})}
        if j.get('fast', job['fast']):
            job.update(FAST)
        job.update(j)
        if job['mode'] not in FLOWS:
            sys.exit(f"{job['id']}: mode must be one of {', '.join(FLOWS)}, not {job['mode']!r}")
        if job['mode'] != 't2v' and not (job.get('image') or job.get('from_clip')):
            sys.exit(f"{job['id']}: {job['mode']} needs an image or from_clip")
        jobs.append(job)
    if a.only:
        want = set(a.only.split(','))
        jobs = [j for j in jobs if j['id'] in want]
    if a.part:
        k, n = (int(x) for x in a.part.split('/'))
        jobs = jobs[k - 1::n]

    comfy = Comfy(a.host)
    done = 0
    for i, job in enumerate(jobs, 1):
        dest = out / f"{job['id']}.mp4"
        tag = f"[{i}/{len(jobs)}] {job['id']}"
        if dest.exists():
            print(f'{tag}: already there')
            continue
        image_name = None
        if job['mode'] == 'bridge':                   # the clip itself goes to ComfyUI
            clip = out / f"{job['from_clip']}.mp4"
            if not clip.exists() and not a.dry:
                print(f"{tag}: needs {job['from_clip']}, which isn't made yet")
                continue
            image_name = '(clip)' if a.dry else comfy.upload(clip)
        elif job['mode'] != 't2v':
            if job.get('from_clip') and not a.dry:
                n = int(job.get('from_frame', 0))
                pic = jobs_path.parent / 'src' / f"{job['from_clip']}-f{n}.png"
                if not pic.exists():
                    clip = out / f"{job['from_clip']}.mp4"
                    if not clip.exists():
                        print(f"{tag}: needs {job['from_clip']}, which isn't made yet")
                        continue
                    pic.parent.mkdir(parents=True, exist_ok=True)
                    subprocess.run(['ffmpeg', '-v', 'error', '-y', '-i', str(clip), '-vf', f'select=eq(n\\,{n})',
                                    '-frames:v', '1', str(pic)], check=True)
                job['image'] = str(pic.relative_to(jobs_path.parent)).replace('\\', '/')
            image_name = '(image)' if a.dry else comfy.upload((jobs_path.parent / job['image']).resolve())
        flow = build(job, image_name)
        if a.dry:
            print(tag, json.dumps(flow, ensure_ascii=False, indent=1))
            continue

        prompt_id = comfy.queued(f"clips/{job['id']}")
        if prompt_id:
            print(f'{tag}: already in the queue, waiting for it')
        else:
            res = comfy.post('/prompt', {'prompt': flow, 'client_id': comfy.client})
            if res.get('node_errors'):
                print(f'{tag}: refused: {json.dumps(res["node_errors"])[:500]}')
                continue
            prompt_id = res['prompt_id']
            print(f'{tag}: sent ({job["mode"]}, {job["width"]}x{job["height"]}, {job["frames"]} frames, '
                  f'{job["steps"]} steps{", fast" if job["fast"] else ""})', flush=True)

        entry = comfy.wait(prompt_id)
        secs = run_seconds(entry)
        if entry.get('status', {}).get('status_str') != 'success':
            msgs = [m for m in entry.get('status', {}).get('messages', []) if m[0] == 'execution_error']
            err = msgs[0][1].get('exception_message', '').strip() if msgs else 'unknown error'
            print(f'{tag}: FAILED after {secs} s: {err[:300]}')
            continue
        files = [f for node in entry['outputs'].values() for f in node.get('images', [])          # not a loaded clip
                 if f.get('type') == 'output' and f.get('filename', '').endswith(('.mp4', '.webm', '.mkv'))]
        if not files:
            print(f'{tag}: finished but saved no video')
            continue
        comfy.download(files[0], dest)
        record = {k: job[k] for k in ('id', 'mode', 'prompt', 'image', 'from_clip', 'from_frame', 'seed', 'frames', 'width', 'height', 'fps',
                                      'steps', 'cfg', 'sampler', 'scheduler', 'shift', 'fast', 'trim', 'steady_box', 'look') if k in job}
        record.update(seconds=secs, prompt_id=prompt_id, made=time.strftime('%Y-%m-%d %H:%M'))
        (out / f"{job['id']}.json").write_text(json.dumps(record, ensure_ascii=False, indent=1), encoding='utf-8')
        done += 1
        print(f'{tag}: saved in {secs} s', flush=True)
    print(f'{done} made, {len(jobs) - done} skipped or failed')


if __name__ == '__main__':
    main()
