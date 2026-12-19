# Camera FX

A phone page that puts live effects on the camera: perforated panel, ripples, growing
patterns (reaction–diffusion), pencil sketch, ASCII, time slice, person cutout, tiles and thermal.

- Open over https (the camera needs a secure page), tap **Start camera**, allow the camera.
- Tap the picture to hide or show the controls. The round button saves a picture.
- Everything runs on the phone; the video is not uploaded.
- **Cutout** downloads Google's MediaPipe person model (from cdn.jsdelivr.net and
  storage.googleapis.com) the first time it is chosen. MediaPipe's own usage statistics
  upload is answered inside the page and never sent.
- Add `?fx=sketch` (or `perforated`, `ripples`, `pattern`, `ascii`, `slit`, `cutout`,
  `mosaic`, `thermal`, `camera`) to open on one effect.

Files: `index.html` (layout and styles), `app.js` (camera, WebGL2 effects, controls).
