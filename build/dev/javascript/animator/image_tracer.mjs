
 // Phase 3: browser-only image -> edge strokes -> sequential sketch animation.
// Separate from Lustre's canvas and editor so the existing app is unaffected.

const MAX_IMAGES = 8;
const MAX_BYTES = 10 * 1024 * 1024;
const MAX_PATHS = 2400;
const TRANSITION_SECONDS = 1.5; // Line morph and crossfade duration.
const TRANSITION_HEAD_START = 0.20; // Crossfade: fraction of next sketch pre-drawn.
const MORPH_HOLD_SECONDS = 1.0; // Keep a completed morphed sketch visible.
const CLEAR_PAUSE_SECONDS = 0.35;
const MORPH_SAMPLES = 16; // Equally spaced sample points per stroke.
const MATCH_CELL_SIZE = 110; // Grid cell for efficient nearby-stroke matching.
const NEIGHBORS = [[-1,-1],[0,-1],[1,-1],[-1,0],[1,0],[-1,1],[0,1],[1,1]];

let queue = [];
let playing = false;
let imageIndex = 0;
let elapsed = 0;
let lastFrame = 0;
let loadingVersion = 0;
let enteredByMorph = false;
let transitionMode = 'morph';
let morphCache = new Map();
let panel, overlay, context, status, fileInput, pauseButton, detailInput, edgeInput, durationInput, transitionSelect;

const clamp = (value, min, max) => Math.max(min, Math.min(max, value));

function createUI() {
  panel = document.createElement('section');
  panel.className = 'image-tracer-panel';
  panel.setAttribute('aria-label', 'Sequential image sketch animator');
  panel.innerHTML = `
    <button id="tracer-toggle" class="tracer-toggle" type="button" aria-expanded="false" aria-controls="tracer-settings">✎ Sketch Studio <span aria-hidden="true">▾</span></button>
    <div id="tracer-settings" class="tracer-settings" hidden>
    <div class="image-tracer-header">Image Sketch Studio</div>
    <p class="image-tracer-hint">Upload pictures to trace and draw one at a time.</p>
    <input id="tracer-files" type="file" accept="image/png,image/jpeg,image/webp" multiple hidden>
    <button id="tracer-upload" class="tracer-primary" type="button">Upload images</button>
    <div class="tracer-line"><label for="tracer-detail">Detail</label><input id="tracer-detail" type="range" min="96" max="224" value="160" step="16"></div>
    <div class="tracer-line"><label for="tracer-edge">Edge sensitivity</label><input id="tracer-edge" type="range" min="35" max="185" value="90" step="5"></div>
    <div class="tracer-line tracer-mode-line"><label for="tracer-transition">Transition</label><select id="tracer-transition" aria-label="Transition style"><option value="morph" selected>Line Morph</option><option value="crossfade">Crossfade</option><option value="clear">Clear &amp; Draw</option></select></div>
    <div class="tracer-line"><label for="tracer-duration">Seconds / image</label><input id="tracer-duration" type="range" min="2" max="14" value="6" step="1"><output id="tracer-seconds">6s</output></div>
    <div class="tracer-actions"><button id="tracer-replay" type="button">↺ Replay</button><button id="tracer-pause" type="button">⏸ Pause</button><button id="tracer-clear" type="button">✕ Clear</button></div>
    <div id="tracer-status" class="tracer-status" role="status" aria-live="polite">Choose up to 8 images (PNG, JPG, WebP).</div>
    </div>
  `;
  document.body.append(panel);
  overlay = document.createElement('canvas');
  overlay.id = 'image-tracer-canvas';
  overlay.setAttribute('aria-label', 'Animated traced image');
  overlay.className = 'image-tracer-overlay';
  overlay.hidden = true;
  document.body.append(overlay);
  context = overlay.getContext('2d');
  const toggle = panel.querySelector('#tracer-toggle');
  const settings = panel.querySelector('#tracer-settings');
  toggle.addEventListener('click', () => {
    const expanded = toggle.getAttribute('aria-expanded') === 'true';
    toggle.setAttribute('aria-expanded', String(!expanded));
    toggle.querySelector('span').textContent = expanded ? '▾' : '▴';
    settings.hidden = expanded;
  });
  status = panel.querySelector('#tracer-status');
  fileInput = panel.querySelector('#tracer-files');
  pauseButton = panel.querySelector('#tracer-pause');
  detailInput = panel.querySelector('#tracer-detail');
  edgeInput = panel.querySelector('#tracer-edge');
  durationInput = panel.querySelector('#tracer-duration');
  transitionSelect = panel.querySelector('#tracer-transition');
  transitionSelect.addEventListener('change', () => {
    transitionMode = transitionSelect.value;
    restart();
  });

  panel.querySelector('#tracer-upload').addEventListener('click', () => fileInput.click());
  fileInput.addEventListener('change', async () => {
    const files = Array.from(fileInput.files || []);
    fileInput.value = '';
    await loadFiles(files);
  });
  panel.querySelector('#tracer-replay').addEventListener('click', restart);
  pauseButton.addEventListener('click', () => {
    if (!queue.length) return;
    if (!playing && imageIndex === queue.length - 1 &&
        elapsed >= drawingDuration() && !isTransitionPending()) {
      restart();
      return;
    }
    playing = !playing;
    pauseButton.textContent = playing ? '⏸ Pause' : '▶ Resume';
    setStatus();
  });
  panel.querySelector('#tracer-clear').addEventListener('click', clear);
  durationInput.addEventListener('input', () => {
    panel.querySelector('#tracer-seconds').textContent = `${durationInput.value}s`;
  });
  for (const input of [detailInput, edgeInput]) {
    input.addEventListener('change', () => {
      // Reprocess original File objects using the new sampling settings.
      if (queue.length) loadFiles(queue.map(item => item.file));
    });
  }
  requestAnimationFrame(frame);
}

function drawingDuration() { return Number(durationInput.value); }
function transitionStart() {
  return transitionMode === 'morph' && enteredByMorph
    ? MORPH_HOLD_SECONDS
    : drawingDuration();
}
function transitionDuration() {
  if (transitionMode === 'clear') return CLEAR_PAUSE_SECONDS;
  return TRANSITION_SECONDS;
}
function isTransitionPending() { return imageIndex < queue.length - 1; }

function setStatus(message) {
  if (message) { status.textContent = message; return; }
  if (!queue.length) {
    status.textContent = 'Choose up to 8 images (PNG, JPG, WebP).';
    return;
  }
  const current = queue[Math.min(imageIndex, queue.length - 1)];
  const transitioning = isTransitionPending() && elapsed >= transitionStart();
  const finished = !playing && imageIndex === queue.length - 1 &&
    (enteredByMorph || elapsed >= drawingDuration());
  const mode = finished ? 'Finished' : !playing ? 'Paused' :
    transitioning ? 'Transitioning' : 'Drawing';
  status.textContent = `${mode} ${imageIndex + 1}/${queue.length}: ` +
    `${current.name} · ${current.paths.length} strokes · ${transitionSelect.selectedOptions[0].text}`;
}

function clear() {
  loadingVersion++;
  queue = [];
  morphCache.clear();
  imageIndex = 0;
  elapsed = 0;
  enteredByMorph = false;
  playing = false;
  overlay.hidden = true;
  document.querySelector('#animation-canvas')?.classList.remove('tracer-original-hidden');
  pauseButton.textContent = '⏸ Pause';
  setStatus();
}
function restart() {
  if (!queue.length) return;
  imageIndex = 0;
  elapsed = 0;
  enteredByMorph = false;
  playing = true;
  pauseButton.textContent = '⏸ Pause';
  setStatus();
}

async function loadFiles(files) {
  const chosen = files.filter(f => f.type.startsWith('image/')).slice(0, MAX_IMAGES);
  if (!chosen.length) { setStatus('Please choose PNG, JPG, or WebP images.'); return; }
  if (chosen.some(f => f.size > MAX_BYTES)) { setStatus('Each image must be smaller than 10 MB.'); return; }
  const version = ++loadingVersion;
  setStatus(`Tracing ${chosen.length} image(s)…`);
  const entries = [];
  for (const file of chosen) {
    try {
      const paths = await traceImage(file, Number(detailInput.value), Number(edgeInput.value));
      if (version !== loadingVersion) return;
      if (paths.length) entries.push({ file, name: file.name, paths });
    } catch (error) {
      console.error('Could not trace image:', file.name, error);
    }
  }
  if (version !== loadingVersion) return;
  if (!entries.length) { setStatus('No usable outlines found. Try a higher sensitivity or simpler image.'); return; }
  queue = entries;
  morphCache.clear();
  imageIndex = 0;
  elapsed = 0;
  enteredByMorph = false;
  playing = true;
  pauseButton.textContent = '⏸ Pause';
  overlay.hidden = false;
  setStatus();
}

async function traceImage(file, maximumDimension, threshold) {
  const image = await decodeImage(file);
  try {
    const ratio = Math.min(1, maximumDimension / Math.max(image.width, image.height));
    const width = Math.max(8, Math.round(image.width * ratio));
    const height = Math.max(8, Math.round(image.height * ratio));
    const tmp = document.createElement('canvas');
    tmp.width = width; tmp.height = height;
    const ctx = tmp.getContext('2d', { willReadFrequently: true });
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(0, 0, width, height);
    ctx.drawImage(image, 0, 0, width, height);
    const pixels = ctx.getImageData(0, 0, width, height).data;
    const gray = new Float32Array(width * height);
    for (let i = 0; i < gray.length; i++) {
      const j = i * 4;
      gray[i] = 0.2126 * pixels[j] + 0.7152 * pixels[j+1] + 0.0722 * pixels[j+2];
    }
    const magnitude = new Float32Array(width * height);
    const gxMap = new Float32Array(width * height);
    const gyMap = new Float32Array(width * height);
    for (let y = 1; y < height - 1; y++) {
      for (let x = 1; x < width - 1; x++) {
        const i = y * width + x;
        const a = gray[i-width-1], b = gray[i-width], c = gray[i-width+1];
        const d = gray[i-1], f = gray[i+1];
        const g = gray[i+width-1], h = gray[i+width], k = gray[i+width+1];
        const gx = (c + 2*f + k) - (a + 2*d + g);
        const gy = (g + 2*h + k) - (a + 2*b + c);
        gxMap[i] = gx; gyMap[i] = gy;
        magnitude[i] = Math.hypot(gx, gy);
      }
    }
    // Non-maximum suppression along gradient direction produces thinner edges.
    const edge = new Uint8Array(width * height);
    for (let y = 2; y < height - 2; y++) {
      for (let x = 2; x < width - 2; x++) {
        const i = y * width + x, m = magnitude[i];
        if (m < threshold * 2.8) continue;
        const angle = Math.atan2(gyMap[i], gxMap[i]) * 180 / Math.PI;
        const a = ((angle + 180) % 180);
        let first, second;
        if (a < 22.5 || a >= 157.5) { first = i-1; second = i+1; }
        else if (a < 67.5) { first = i-width-1; second = i+width+1; }
        else if (a < 112.5) { first = i-width; second = i+width; }
        else { first = i-width+1; second = i+width-1; }
        if (m >= magnitude[first] && m >= magnitude[second]) edge[i] = 1;
      }
    }
    return connectEdges(edge, width, height);
  } finally {
    if ('close' in image) image.close();
  }
}

async function decodeImage(file) {
  if ('createImageBitmap' in window) return createImageBitmap(file);
  const url = URL.createObjectURL(file);
  try {
    const img = new Image();
    img.src = url;
    await img.decode();
    return img;
  } finally { URL.revokeObjectURL(url); }
}

function connectEdges(edge, w, h) {
  const n = w * h, links = Array.from({ length: n }, () => []);
  const index = (x, y) => y*w+x;
  for (let y=1; y<h-1; y++) for (let x=1; x<w-1; x++) {
    const i=index(x,y);
    if (!edge[i]) continue;
    for (const [dx,dy] of NEIGHBORS) {
      const j=index(x+dx,y+dy);
      if (edge[j]) links[i].push(j);
    }
  }
  // Undirected edges are marked individually, preventing duplicate strokes.
  const used = new Set();
  const edgeKey = (a,b) => a < b ? `${a}:${b}` : `${b}:${a}`;
  const worldPoint = i => [((i % w) + .5 - w/2) * (900 / Math.max(w,h)),
                            (Math.floor(i/w) + .5 - h/2) * (900 / Math.max(w,h))];
  const paths=[];
  function walk(start, next) {
    const ids=[start];
    let prev=start, at=next;
    used.add(edgeKey(prev,at));
    ids.push(at);
    while (ids.length < 1600) {
      const candidates=links[at].filter(j => j !== prev && !used.has(edgeKey(at,j)));
      if (!candidates.length) break;
      // Favor a forward direction at crossings to avoid jagged scribbles.
      const px=prev%w, py=Math.floor(prev/w), ax=at%w, ay=Math.floor(at/w);
      const vx=ax-px, vy=ay-py;
      candidates.sort((a,b) => {
        const da=vx*((a%w)-ax) + vy*(Math.floor(a/w)-ay);
        const db=vx*((b%w)-ax) + vy*(Math.floor(b/w)-ay);
        return db-da;
      });
      const after=candidates[0];
      used.add(edgeKey(at,after));
      prev=at; at=after; ids.push(at);
      if (at===start) break;
    }
    if (ids.length < 3) return;
    const points=[];
    // Keep turning points, discard pixels along straight runs.
    for (let k=0;k<ids.length;k++) {
      if (k>0 && k<ids.length-1) {
        const ax=ids[k-1]%w, ay=Math.floor(ids[k-1]/w);
        const bx=ids[k]%w, by=Math.floor(ids[k]/w);
        const cx=ids[k+1]%w, cy=Math.floor(ids[k+1]/w);
        if ((bx-ax)*(cy-by)===(by-ay)*(cx-bx)) continue;
      }
      points.push(worldPoint(ids[k]));
    }
    if (points.length>=2) {
      let length=0;
      const cumulative=[0];
      for(let i=1;i<points.length;i++) {
        length += Math.hypot(points[i][0]-points[i-1][0], points[i][1]-points[i-1][1]);
        cumulative.push(length);
      }
      if(length>=8) paths.push({points,cumulative,length});
    }
  }
  // Start at endpoints to get mostly open strokes, then extract closed loops.
  for (let pass=0;pass<2 && paths.length<MAX_PATHS;pass++) {
    for(let i=0;i<n && paths.length<MAX_PATHS;i++) {
      if(!edge[i] || (pass===0 && links[i].length!==1)) continue;
      for (const j of links[i]) {
        if (paths.length>=MAX_PATHS) break;
        if(!used.has(edgeKey(i,j))) walk(i,j);
      }
    }
  }
  // Longer contours first look more natural and show the subject quickly.
  paths.sort((a,b)=>b.length-a.length);
  let total=0;
  for(const path of paths) {path.start=total; total+=path.length; path.end=total;}
  return paths;
}

function fitOverlay() {
  const underlying=document.getElementById('animation-canvas');
  if(!underlying) return false;
  if(!queue.length) return true;
  underlying.classList.add('tracer-original-hidden');
  const r=underlying.getBoundingClientRect();
  overlay.style.left=`${r.left}px`; overlay.style.top=`${r.top}px`;
  overlay.style.width=`${r.width}px`; overlay.style.height=`${r.height}px`;
  const dpr=window.devicePixelRatio || 1;
  const width=Math.max(1,Math.round(r.width*dpr)), height=Math.max(1,Math.round(r.height*dpr));
  if(overlay.width!==width || overlay.height!==height) {overlay.width=width; overlay.height=height;}
  return true;
}

function drawPath(path, amount) {
  if(amount<=0) return;
  const pts=path.points;
  context.beginPath();
  context.moveTo(pts[0][0],pts[0][1]);
  for(let j=1;j<pts.length;j++) {
    if(path.cumulative[j]<=amount) context.lineTo(pts[j][0],pts[j][1]);
    else {
      const portion=clamp((amount-path.cumulative[j-1])/(path.cumulative[j]-path.cumulative[j-1]),0,1);
      context.lineTo(pts[j-1][0]+portion*(pts[j][0]-pts[j-1][0]),pts[j-1][1]+portion*(pts[j][1]-pts[j-1][1]));
      break;
    }
  }
  context.stroke();
}

// Draw a given fraction of one image's strokes. Multiple sketches can now be
// drawn onto the SAME frame with independent alpha, making a real crossfade.
function drawSketch(sketch, progress, alpha) {
  if (alpha <= 0 || progress <= 0) return;
  const paths = sketch.paths;
  const total = paths.length ? paths[paths.length - 1].end : 0;
  let remaining = total * clamp(progress, 0, 1);
  context.save();
  context.globalAlpha = clamp(alpha, 0, 1);
  for (const path of paths) {
    if (remaining <= 0) break;
    drawPath(path, Math.min(remaining, path.length));
    remaining -= path.length;
  }
  context.restore();
}

// ── Smart line morphing ──────────────────────────────────────────────────────
// This extension is isolated from Gleam's interpreter and canvas renderer.
// Each traced contour is resampled to the same number of points. We pair
// nearby contours using a spatial grid and a position/length/direction score.
// Unmatched outgoing contours contract; unmatched incoming contours emerge.

function sampleStroke(path) {
  const samples = [];
  const pts = path.points;
  let index = 1;
  for (let k = 0; k < MORPH_SAMPLES; k++) {
    const distance = path.length * k / (MORPH_SAMPLES - 1);
    while (index < pts.length - 1 && path.cumulative[index] < distance) index++;
    const start = index - 1;
    const span = path.cumulative[index] - path.cumulative[start];
    const t = span > 0 ? clamp((distance - path.cumulative[start]) / span, 0, 1) : 0;
    samples.push([
      pts[start][0] + (pts[index][0] - pts[start][0]) * t,
      pts[start][1] + (pts[index][1] - pts[start][1]) * t,
    ]);
  }
  let x = 0, y = 0;
  for (const point of samples) { x += point[0]; y += point[1]; }
  const center = [x / samples.length, y / samples.length];
  const first = samples[0], last = samples[samples.length - 1];
  const angle = Math.atan2(last[1] - first[1], last[0] - first[0]);
  return { samples, center, length: path.length, angle };
}

const cellKey = (x, y) => `${x}:${y}`;
function gridPosition(point) {
  return [Math.floor(point[0] / MATCH_CELL_SIZE),
          Math.floor(point[1] / MATCH_CELL_SIZE)];
}
function makeGrid(strokes) {
  const grid = new Map();
  strokes.forEach((stroke, index) => {
    const [x, y] = gridPosition(stroke.center);
    const key = cellKey(x, y);
    if (!grid.has(key)) grid.set(key, []);
    grid.get(key).push(index);
  });
  return grid;
}
function nearbyIndices(grid, point, radius = 2) {
  const [x, y] = gridPosition(point);
  const result = [];
  for (let dx = -radius; dx <= radius; dx++) {
    for (let dy = -radius; dy <= radius; dy++) {
      const bucket = grid.get(cellKey(x + dx, y + dy));
      if (bucket) result.push(...bucket);
    }
  }
  return result;
}
function nearestAnchor(stroke, candidates, grid) {
  const indices = nearbyIndices(grid, stroke.center, 3);
  let best = stroke.center;
  let bestDist = Infinity;
  for (const i of indices) {
    const other = candidates[i];
    const dx = other.center[0] - stroke.center[0];
    const dy = other.center[1] - stroke.center[1];
    const dist = dx * dx + dy * dy;
    if (dist < bestDist) { best = other.center; bestDist = dist; }
  }
  return best;
}
function strokeMatchScore(a, b) {
  const dx = a.center[0] - b.center[0];
  const dy = a.center[1] - b.center[1];
  const distance = dx * dx + dy * dy;
  const ratio = Math.abs(Math.log((a.length + 1) / (b.length + 1)));
  const alignment = 1 - Math.abs(Math.cos(a.angle - b.angle));
  return distance + 3400 * ratio * ratio + 2200 * alignment;
}
function getMorphPlan(index) {
  if (morphCache.has(index)) return morphCache.get(index);
  const from = queue[index].paths.map(sampleStroke);
  const to = queue[index + 1].paths.map(sampleStroke);
  const toGrid = makeGrid(to);
  const fromGrid = makeGrid(from);
  const unused = new Set(to.map((_, i) => i));
  const pairs = [];
  const outgoing = [];

  // Match longer, visually important contours first. Each target is used once.
  for (const a of from) {
    let bestIndex = -1;
    let bestScore = Infinity;
    const candidates = nearbyIndices(toGrid, a.center, 2);
    for (const j of candidates) {
      if (!unused.has(j)) continue;
      const score = strokeMatchScore(a, to[j]);
      if (score < bestScore) { bestScore = score; bestIndex = j; }
    }
    // Remote shapes should dissolve/reappear, not sweep across the canvas.
    if (bestIndex >= 0 && bestScore < 52000) {
      const b = to[bestIndex];
      unused.delete(bestIndex);
      const direct =
        pointDistanceSq(a.samples[0], b.samples[0]) +
        pointDistanceSq(a.samples.at(-1), b.samples.at(-1));
      const reversed =
        pointDistanceSq(a.samples[0], b.samples.at(-1)) +
        pointDistanceSq(a.samples.at(-1), b.samples[0]);
      pairs.push({ from: a.samples,
        to: reversed < direct ? [...b.samples].reverse() : b.samples });
    } else {
      outgoing.push({ from: a.samples, anchor: nearestAnchor(a, to, toGrid) });
    }
  }

  const incoming = [];
  for (const j of unused) {
    const b = to[j];
    incoming.push({ to: b.samples, anchor: nearestAnchor(b, from, fromGrid) });
  }
  const plan = { pairs, outgoing, incoming };
  morphCache.set(index, plan);
  return plan;
}
function pointDistanceSq(a, b) {
  return (a[0] - b[0]) ** 2 + (a[1] - b[1]) ** 2;
}
function mix(a, b, t) { return a + (b - a) * t; }
function traceInterpolated(from, to, t) {
  context.beginPath();
  for (let i = 0; i < MORPH_SAMPLES; i++) {
    const x = mix(from[i][0], to[i][0], t);
    const y = mix(from[i][1], to[i][1], t);
    if (i === 0) context.moveTo(x, y);
    else context.lineTo(x, y);
  }
  context.stroke();
}
function traceContracted(samples, anchor, factor) {
  if (factor <= 0.001) return;
  context.beginPath();
  for (let i = 0; i < MORPH_SAMPLES; i++) {
    const x = mix(anchor[0], samples[i][0], factor);
    const y = mix(anchor[1], samples[i][1], factor);
    if (i === 0) context.moveTo(x, y);
    else context.lineTo(x, y);
  }
  context.stroke();
}
function drawMorph(plan, t) {
  const eased = t * t * (3 - 2 * t);
  // Matched contours physically bend/translate into new contours.
  for (const pair of plan.pairs) traceInterpolated(pair.from, pair.to, eased);
  // Old extra strokes contract toward nearby target contours.
  for (const stroke of plan.outgoing) {
    traceContracted(stroke.from, stroke.anchor, 1 - eased);
  }
  // New extra strokes emerge from nearby existing contours.
  const emerge = clamp((eased - 0.12) / 0.88, 0, 1);
  for (const stroke of plan.incoming) {
    traceContracted(stroke.to, stroke.anchor, emerge);
  }
}

function renderCurrent() {
  if (!queue.length || !fitOverlay()) return;
  const w = overlay.width, h = overlay.height;
  context.setTransform(1, 0, 0, 1, 0, 0);
  context.clearRect(0, 0, w, h);
  context.setTransform(w / 1000, 0, 0, h / 1000, w / 2, h / 2);
  context.strokeStyle = '#89ddff';
  context.lineWidth = 3;
  context.lineJoin = 'round';
  context.lineCap = 'round';

  const duration = drawingDuration();
  const current = queue[imageIndex];
  const next = queue[imageIndex + 1];
  const start = transitionStart();
  if (next && elapsed >= start) {
    const t = clamp((elapsed - start) / transitionDuration(), 0, 1);
    const eased = t * t * (3 - 2 * t);
    if (transitionMode === 'morph') {
      drawMorph(getMorphPlan(imageIndex), t);
    } else if (transitionMode === 'crossfade') {
      drawSketch(current, 1, 1 - eased);
      drawSketch(next, eased * TRANSITION_HEAD_START, eased);
    } else if (transitionMode === 'clear') {
      // Show a short empty break before the next sketch starts.
    }
  } else if (transitionMode === 'morph' && enteredByMorph) {
    // Morph already produced the complete sketch; hold it instead of redrawing.
    drawSketch(current, 1, 1);
  } else {
    drawSketch(current, elapsed / duration, 1);
  }
}

function frame(time) {
  const delta = lastFrame ? Math.min((time - lastFrame) / 1000, 0.1) : 0;
  lastFrame = time;
  if (queue.length) {
    if (playing) {
      elapsed += delta;
      const duration = drawingDuration();
      if (isTransitionPending() &&
          elapsed >= transitionStart() + transitionDuration()) {
        imageIndex++;
        if (transitionMode === 'morph') {
          enteredByMorph = true;
          elapsed = 0;
          // Arrival image is already fully drawn by the morph.
          if (!isTransitionPending()) {
            elapsed = duration;
            playing = false;
            pauseButton.textContent = '▶ Replay';
            setStatus(`Finished ${queue.length} image(s). Press Replay to draw again.`);
          } else setStatus();
        } else {
          enteredByMorph = false;
          elapsed = transitionMode === 'crossfade'
            ? duration * TRANSITION_HEAD_START : 0;
          setStatus();
        }
      } else if (!isTransitionPending() && !enteredByMorph && elapsed >= duration) {
        elapsed = duration;
        playing = false;
        pauseButton.textContent = '▶ Replay';
        setStatus(`Finished ${queue.length} image(s). Press Replay to draw again.`);
      }
    }
    renderCurrent();
  }
  requestAnimationFrame(frame);
}

if(document.readyState==='loading') document.addEventListener('DOMContentLoaded',createUI,{once:true});
else createUI();
