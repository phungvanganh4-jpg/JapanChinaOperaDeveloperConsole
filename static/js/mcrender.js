// Column-major transforms; geometry stays in Minecraft pixel coordinates.
const rad = Math.PI / 180;
const identity = () => [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1];
function multiply(a, b) {
  const m = [];
  for (let i = 0; i < 16; i++) {
    const row = i % 4, col = i - row;
    m[i] = a[row] * b[col] + a[row+4] * b[col+1] + a[row+8] * b[col+2] + a[row+12] * b[col+3];
  }
  return m;
}
function translate(x, y, z) {
  const m = identity();
  m.splice(12, 3, x, y, z);
  return m;
}
function scale(x, y, z) {
  const m = identity();
  m[0] = x; m[5] = y; m[10] = z;
  return m;
}
function rotate(axis, degrees) {
  const m = identity(), c = Math.cos(degrees * rad), s = Math.sin(degrees * rad);
  const i = (axis + 1) % 3, j = (axis + 2) % 3;
  m[i*4+i] = m[j*4+j] = c;
  m[i*4+j] = s;
  m[j*4+i] = -s;
  return m;
}
function transform(m, [x, y, z]) {
  return [0, 1, 2].map(i => m[i]*x + m[i+4]*y + m[i+8]*z + m[i+12]);
}
function around(origin, matrix) {
  return [translate(...origin), matrix, translate(...origin.map(x => -x))].reduce(multiply);
}
function guiTransform(model) {
  const gui = model.display?.gui || {};
  const defaultBlock = model.kind === 'elements' && !model.display?.gui;
  const [x, y, z] = gui.rotation || (defaultBlock ? [30, 225, 0] : [0, 0, 0]);
  return around([8, 8, 8], [
    translate(...(gui.translation || [0, 0, 0])), rotate(0, x), rotate(1, y), rotate(2, z),
    scale(...(gui.scale || [1, 1, 1]))
  ].reduce(multiply));
}
function elementTransform({axis, angle, rescale, origin}) {
  const i = 'xyz'.indexOf(axis), factor = rescale ? 1 / Math.cos(angle * rad) : 1;
  const factors = [factor, factor, factor];
  factors[i] = 1;
  return around(origin, multiply(rotate(i, angle), scale(...factors)));
}

// Vertex order is top-left, bottom-left, bottom-right, top-right in each face's UV space.
const corners = {
  down: [1, 0, 4, 5], up: [2, 3, 7, 6],
  north: [6, 4, 0, 2], south: [3, 1, 5, 7],
  west: [2, 0, 1, 3], east: [7, 5, 4, 6]
};
const brightness = {down: 0.5, up: 1, north: 0.8, south: 0.8, west: 0.6, east: 0.6};
function facePoints(side, lo, hi) {
  return corners[side].map(i => [(i & 4 ? hi : lo)[0], (i & 2 ? hi : lo)[1], (i & 1 ? hi : lo)[2]]);
}
function defaultUV(side, [x1, y1, z1], [x2, y2, z2]) {
  switch (side) {
    case 'down': return [x1, 16-z2, x2, 16-z1];
    case 'up': return [x1, z1, x2, z2];
    case 'north': return [16-x2, 16-y2, 16-x1, 16-y1];
    case 'south': return [x1, 16-y2, x2, 16-y1];
    case 'west': return [z1, 16-y2, z2, 16-y1];
    case 'east': return [16-z2, 16-y2, 16-z1, 16-y1];
  }
}
function quad(part, texture, points, [u, v, U, V], light, rotation = 0, frame = -1, layer = 0) {
  const first = part.vertices.length / 6;
  const uv = [[u,v], [u,V], [U,V], [U,v]];
  const turns = ((Math.round(rotation / 90) % 4) + 4) % 4;
  for (const i of [0, 1, 2, 0, 2, 3]) {
    part.vertices.push(...points[i], ...uv[(i + turns) % 4], light);
  }
  const center = points[0].map((x, i) => (x + points[2][i]) / 2);
  part.faces.push({first, texture, center, frame, layer, part});
}
function elements(part, model, get) {
  for (const el of model.elements) {
    const matrix = el.rotation && elementTransform(el.rotation);
    for (const [side, face] of Object.entries(el.faces || {})) {
      if (!face) continue;
      const pts = facePoints(side, el.from, el.to);
      const uv = face.uv || defaultUV(side, el.from, el.to);
      quad(part, get(face.texture), matrix ? pts.map(p => transform(matrix, p)) : pts,
        uv.map(x => x/16), el.shade === false ? 1 : brightness[side], face.rotation);
    }
  }
}
function generated(part, model, get) {
  model.layers.forEach((id, layer) => {
    const tex = get(id), w = tex.frameWidth, h = tex.frameHeight;
    const lo = [0, 0, 7.5], hi = [16, 16, 8.5];
    quad(part, tex, facePoints('south', lo, hi), [0,0,1,1], 1, 0, -1, layer);
    quad(part, tex, facePoints('north', lo, hi), [1,0,0,1], 1, 0, -1, layer);
    const frames = new Set(tex.order);
    const edges = [[-1,0,'west'], [1,0,'east'], [0,-1,'up'], [0,1,'down']];
    function sides(countOnly) {
      let count = 0;
      for (const frame of frames) {
        const start = (frame % tex.cols)*w + Math.floor(frame/tex.cols)*h*tex.width;
        const solid = (x, y) => x >= 0 && x < w && y >= 0 && y < h &&
          tex.pixels[(start + y*tex.width + x)*4 + 3] >= 26;
        for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
          if (!solid(x, y)) continue;
          for (const [dx, dy, side] of edges) {
            if (solid(x+dx, y+dy)) continue;
            if (++count > 200000) return false;
            if (countOnly) continue;
            const low = [16*x/w, 16*(h-y-1)/h, 7.5], high = [16*(x+1)/w, 16*(h-y)/h, 8.5];
            const u = (x+0.5)/w, v = (y+0.5)/h;
            quad(part, tex, facePoints(side, low, high), [u,v,u,v], brightness[side], 0, frame, layer);
          }
        }
      }
      return true;
    }
    if (w*h > 256*256 || (w*h*frames.size*4 > 200000 && !sides(true))) {
      console.warn('Generated sprite exceeds geometry budget; using outer edges', id);
      const u = 0.5/w, v = 0.5/h;
      const rim = {west: [u,0,u,1], east: [1-u,0,1-u,1], up: [0,v,1,v], down: [0,1-v,1,1-v]};
      for (const [side, uv] of Object.entries(rim)) {
        quad(part, tex, facePoints(side, lo, hi), uv, brightness[side], 0, -1, layer);
      }
    } else {
      sides(false);
    }
  });
}

function humanoid(part, tex, {slim = false, overlay = true, armorLayer = false} = {}) {
  const legacy = armorLayer || tex.width === 2 * tex.frameHeight;
  const atlasHeight = legacy ? 32 : 64;
  // Unfold each skin box around its north (front) face.
  function box(x, y, w, h, d, [u,v], inflate = 0, mirror = false) {
    const lo = [x-inflate, y-inflate, 8-d/2-inflate], hi = [x+w+inflate, y+h+inflate, 8+d/2+inflate];
    const sideUV = (start, width) => [start, v+d, start+width, v+d+h];
    const rects = {
      east: sideUV(u, d), north: sideUV(u+d, w),
      west: sideUV(u+d+w, d), south: sideUV(u+2*d+w, w),
      up: [u+d+w, v+d, u+d, v], down: [u+d+2*w, v, u+d+w, v+d]
    };
    for (const side of Object.keys(rects)) {
      let source = side;
      if (mirror && side === 'east') source = 'west';
      if (mirror && side === 'west') source = 'east';
      let [a,b,c,e] = rects[source];
      if (mirror) [a,c] = [c,a];
      quad(part, tex, facePoints(side, lo, hi), [a/64, b/atlasHeight, c/64, e/atlasHeight], brightness[side]);
    }
  }
  function limb(x, y, w, h, d, base, outer, mirror = false) {
    box(x, y, w, h, d, base, armorLayer ? 1 : 0, mirror);
    if (overlay && !armorLayer && (!legacy || y === 24)) box(x, y, w, h, d, outer, y === 24 ? 0.5 : 0.25);
  }
  limb(4, 24, 8, 8, 8, [0,0], [32,0]);
  limb(4, 12, 8, 12, 4, [16,16], [16,32]);
  const arm = slim && !armorLayer ? 3 : 4;
  limb(12, 12, arm, 12, 4, [40,16], [40,32]);
  limb(4-arm, 12, arm, 12, 4, legacy ? [40,16] : [32,48], [48,48], legacy);
  limb(8, 0, 4, 12, 4, [0,16], [0,32]);
  limb(4, 0, 4, 12, 4, legacy ? [0,16] : [16,48], [0,48], legacy);
}

function entityGeometry(part, tree, texture, missing) {
  const texWidth = tree.texWidth || texture.width, texHeight = tree.texHeight || texture.height;
  // Vertex numbers follow ModelPart.Cube: four around -Z, then four around +Z.
  const corners = [[0,0,0], [1,0,0], [1,1,0], [0,1,0], [0,0,1], [1,0,1], [1,1,1], [0,1,1]];
  // Indices start at (u,v) and wind outward in the order expected by quad().
  const faces = [
    [[4,0,1,5], [0,-1,0]], [[3,7,6,2], [0,1,0]],
    [[4,7,3,0], [-1,0,0]], [[0,3,2,1], [0,0,-1]],
    [[1,2,6,5], [1,0,0]], [[5,6,7,4], [0,0,1]]
  ];
  function drawCube(matrix, {origin, size, uv, inflate = 0, mirror = false, faces: visible, texScale = [1,1]}) {
    const points = corners.map(bits => transform(matrix, bits.map((bit, axis) => {
      const high = mirror && axis === 0 ? !bit : bit;
      return origin[axis] + (high ? size[axis] + inflate : -inflate);
    })));
    const [u,v] = uv, [w,h,d] = size;
    const a = u+d, b = a+w, c = b+d, mid = v+d, end = mid+h;
    const rects = [[a,v,b,mid], [b,mid,b+w,v], [u,mid,a,end], [a,mid,b,end],
                   [b,mid,c,end], [c,mid,c+w,end]];
    faces.forEach(([indices, normal], i) => {
      if (visible && !visible.includes(['down','up','west','north','east','south'][i])) return;
      let polygon = indices.map(index => points[index]);
      let [u0,v0,u1,v1] = texture === missing ? [0,0,1,1] :
        rects[i].map((n, j) => n / (j % 2 ? texHeight*texScale[1] : texWidth*texScale[0]));
      if (mirror) {
        polygon.reverse();
        [u0,u1] = [u1,u0];
      }
      const [x,y,z] = normal;
      const nx = mirror ? -x : x;
      const ny = matrix[1]*nx + matrix[5]*y + matrix[9]*z;
      const nz = matrix[2]*nx + matrix[6]*y + matrix[10]*z;
      const light = 0.6 + 0.2*nz*nz + (ny > 0 ? 0.4 : -0.1)*ny*ny;
      quad(part, texture, polygon, [u0,v0,u1,v1], light);
    });
  }
  function visit(node, parent) {
    const [x,y,z] = node.rotation;
    const matrix = [parent, translate(...node.pivot), rotate(2,z/rad), rotate(1,y/rad), rotate(0,x/rad)].reduce(multiply);
    for (const cube of node.cubes) drawCube(matrix, cube);
    for (const child of node.children) visit(child, matrix);
  }
  const root = multiply(translate(8,24,8), scale(-1,-1,1));
  for (const node of tree.parts) visit(node, root);
}

function guides(vertices) {
  function line(a, b, gray) { vertices.push(...a, 0, 0, gray, ...b, 0, 0, gray); }
  const grid = vertices.length / 6;
  for (let i = 0; i <= 16; i++) {
    const gray = i === 0 || i === 16 ? 0.48 : 0.25;
    line([i,0,0], [i,0,16], gray);
    line([0,0,i], [16,0,i], gray);
  }
  const bounds = vertices.length / 6;
  for (const x of [0,16]) for (const z of [0,16]) {
    line([x,0,z], [x,16,z], 0.8);
    line([0,x,z], [16,x,z], 0.8);
    line([x,z,0], [x,z,16], 0.8);
  }
  return {grid, bounds};
}

function checker() {
  const data = new ImageData(16, 16);
  for (let y = 0; y < 16; y++) for (let x = 0; x < 16; x++) {
    const i = (16*y+x)*4, magenta = (x<8) === (y<8);
    data.data.set([magenta ? 255 : 0, 0, magenta ? 255 : 0, 255], i);
  }
  return data;
}
// All previews share decoded images. Versioned texture URLs change on live edits.
const images = new Map();
async function decodeImage(url) {
  const image = new Image();
  image.crossOrigin = 'anonymous';
  image.src = url;
  await image.decode();
  return image;
}
function imageFor(url) {
  let entry = images.get(url);
  if (!entry || performance.now() >= entry.expires) {
    const live = /^\/api\/(?:sources\/)?texture\?/.test(url) && !url.includes('&v=');
    entry = {expires: live ? performance.now() + 1800 : Infinity};
    entry.ready = decodeImage(url).catch(() => {
      entry.expires = performance.now() + 1800;
      return null;
    });
  }
  images.delete(url);
  images.set(url, entry);
  if (images.size > 256) images.delete(images.keys().next().value);
  return entry.ready;
}
function pixelsOf(img) {
  if (img instanceof ImageData) return img;
  const canvas = document.createElement('canvas');
  canvas.width = img.naturalWidth || img.width;
  canvas.height = img.naturalHeight || img.height;
  const ctx = canvas.getContext('2d', {willReadFrequently: true});
  ctx.drawImage(img, 0, 0);
  return ctx.getImageData(0, 0, canvas.width, canvas.height);
}
function upload(gl, image) {
  const {width, height, data} = image;
  const handle = gl.createTexture();
  gl.bindTexture(gl.TEXTURE_2D, handle);
  gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, width, height, 0, gl.RGBA, gl.UNSIGNED_BYTE, data);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.NEAREST);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.NEAREST);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
  let translucent = false;
  for (let i = 3; i < data.length; i += 4) {
    if (data[i] >= 26 && data[i] < 255) { translucent = true; break; }
  }
  return {handle, width, height, translucent, pixels: data};
}
function frameInfo(width, height, anim) {
  const square = Math.min(width, height);
  let frameWidth = anim?.width ?? (anim && !anim.height ? square : width);
  let frameHeight = anim?.height ?? (anim && !anim.width ? square : height);
  if (![frameWidth, frameHeight].every(n => Number.isInteger(n) && n > 0) ||
      width % frameWidth || height % frameHeight) {
    frameWidth = width; frameHeight = height;
  }
  const cols = width/frameWidth, rows = height/frameHeight, count = cols*rows;
  const frames = anim?.frames?.length ? anim.frames : Array.from({length: count}, (_, i) => i);
  const order = [], ends = [];
  let period = 0;
  for (const entry of frames) {
    const index = entry?.index ?? entry;
    if (!Number.isInteger(index) || index < 0 || index >= count) continue;
    const ticks = entry?.time ?? anim?.frametime;
    period += (Number.isInteger(ticks) && ticks > 0 ? ticks : 1)*50;
    order.push(index);
    ends.push(period);
  }
  if (!order.length) order.push(0);
  // NOTE: Interpolated animations use discrete frames in the preview.
  if (new Set(order).size < 2) period = 0;
  return {frameWidth, frameHeight, cols, rows, order, ends, period, frame: order[0]};
}
function makeProgram(gl) {
  const program = gl.createProgram();
  function attach(type, source) {
    const shader = gl.createShader(type);
    gl.shaderSource(shader, source);
    gl.compileShader(shader);
    if (!gl.getShaderParameter(shader, gl.COMPILE_STATUS)) throw Error(gl.getShaderInfoLog(shader));
    gl.attachShader(program, shader);
    gl.deleteShader(shader);
  }
  attach(gl.VERTEX_SHADER, `
    attribute vec3 position;
    attribute vec2 uv;
    attribute float light;
    uniform mat4 matrix;
    varying mediump vec2 coord;
    varying lowp float shade;
    void main() {
      gl_Position = matrix * vec4(position, 1.);
      coord = uv;
      shade = light;
    }`);
  attach(gl.FRAGMENT_SHADER, `
    precision mediump float;
    uniform sampler2D atlas;
    uniform vec4 tile; // column, row, relative frame width and height
    uniform vec2 inset;
    uniform bool partial;
    varying mediump vec2 coord;
    varying lowp float shade;
    void main() {
      vec2 uv = clamp(coord, inset, 1. - inset);
      vec4 color = texture2D(atlas, (uv + tile.xy) * tile.zw);
      if (color.a < 0.1 || (partial != (color.a < 1.))) discard;
      gl_FragColor = vec4(color.rgb * shade, color.a);
    }`);
  gl.linkProgram(program);
  if (!gl.getProgramParameter(program, gl.LINK_STATUS)) throw Error(gl.getProgramInfoLog(program));
  return program;
}

const canvasViewers = new WeakMap();
export function createViewer(canvas, opts = {}) {
  const viewer = makeViewer(canvas, opts, false);
  canvasViewers.set(canvas, viewer);
  return viewer;
}

function makeViewer(canvas, opts, icon) {
  const gl = canvas.getContext('webgl', {alpha: icon, preserveDrawingBuffer: true});
  if (!gl) throw Error('WebGL is unavailable');
  const program = makeProgram(gl);
  gl.useProgram(program);
  const matrix = gl.getUniformLocation(program, 'matrix');
  const tile = gl.getUniformLocation(program, 'tile');
  const inset = gl.getUniformLocation(program, 'inset');
  const partial = gl.getUniformLocation(program, 'partial');
  const buffer = gl.createBuffer();
  gl.bindBuffer(gl.ARRAY_BUFFER, buffer);
  for (const [name, size, offset] of [['position',3,0], ['uv',2,12], ['light',1,20]]) {
    const location = gl.getAttribLocation(program, name);
    gl.enableVertexAttribArray(location);
    gl.vertexAttribPointer(location, size, gl.FLOAT, false, 24, offset);
  }
  gl.enable(gl.DEPTH_TEST);
  gl.depthFunc(gl.LEQUAL);
  gl.enable(gl.CULL_FACE);
  gl.blendFuncSeparate(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA, gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
  const still = image => ({...upload(gl, image), ...frameInfo(image.width, image.height, null)});
  const white = still(new ImageData(new Uint8ClampedArray([255,255,255,255]), 1, 1));
  const missing = still(checker());
  const uploaded = new Map();
  const options = {grid: true, bounds: false, animate: true, background: '#1e1e1e', ...opts};
  let parts = [], textures = [], lines, entity = false, sequence = 0, disposed = false;
  let entityFrame;
  let preset = icon ? 'gui' : 'iso', yaw, pitch, zoom, panX, panY, drag;
  let raf = 0, timer = 0, start = 0;
  const intrinsicStyles = new Map();

  function resetView() {
    // Yaw is measured from north. GUI faces the sprite's south quad.
    const angles = {iso: [-45,30], front: [0,0], side: [-90,0], top: [0,90], gui: [180,0]};
    [yaw, pitch] = angles[preset];
    zoom = 1; panX = panY = 0;
  }
  function camera() {
    const gui = preset === 'gui', aspect = canvas.width / canvas.height;
    const half = (entityFrame?.half ?? (entity ? 19 : gui ? 11 : 15)) / (zoom * Math.min(aspect, 1));
    const focal = 1 / Math.tan(17.5*rad);
    const near = 0.1, far = 4096;
    const projection = gui ? scale(1/(half*aspect), 1/half, -2/(far-near)) :
      [focal/aspect,0,0,0, 0,focal,0,0, 0,0,(far+near)/(near-far),-1, 0,0,2*far*near/(near-far),0];
    if (gui) projection[14] = -(far+near)/(far-near);
    const view = [translate(panX, panY, gui ? -128 : -half*focal), rotate(0, pitch),
      rotate(1, -yaw-180), translate(...(entityFrame?.center || [8, entity ? 16 : 8, 8]).map(n => -n))].reduce(multiply);
    return {view, projection, half};
  }
  function requestDraw() {
    if (!disposed && !raf) raf = requestAnimationFrame(draw);
  }
  function draw() {
    cancelAnimationFrame(raf);
    clearTimeout(timer);
    raf = timer = 0;
    const cssWidth = canvas.clientWidth, cssHeight = canvas.clientHeight;
    const w = Math.max(1, icon ? canvas.width : Math.round(cssWidth * devicePixelRatio));
    const h = Math.max(1, icon ? canvas.height : Math.round(cssHeight * devicePixelRatio));
    if (canvas.width !== w || canvas.height !== h) {
      canvas.width = w;
      canvas.height = h;
      // An intrinsically sized canvas would otherwise grow again on every observer callback.
      for (const [axis, before, after] of [['width', cssWidth, canvas.clientWidth],
                                          ['height', cssHeight, canvas.clientHeight]]) {
        if (before && Math.abs(after - before) > 1) {
          if (!intrinsicStyles.has(axis)) intrinsicStyles.set(axis, {style: canvas.style[axis], size: before});
          canvas.style[axis] = before + 'px';
        }
      }
    }
    gl.viewport(0, 0, w, h);
    const rgb = parseInt(options.background.slice(1), 16);
    gl.clearColor((rgb>>16)/255, ((rgb>>8)&255)/255, (rgb&255)/255, icon ? 0 : 1);
    gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
    const elapsed = options.animate ? performance.now() - start : 0;
    let delay = Infinity;
    for (const tex of textures) {
      if (!tex.period) continue;
      const time = elapsed % tex.period, i = tex.ends.findIndex(end => end > time);
      tex.frame = tex.order[i];
      if (options.animate) delay = Math.min(delay, tex.ends[i] - time);
    }
    const {view, projection} = camera();
    const transparent = [];
    let boundPart, boundTexture, offset = 0;
    function bindTexture(tex) {
      if (boundTexture === tex) return;
      gl.bindTexture(gl.TEXTURE_2D, tex.handle);
      gl.uniform4f(tile, tex.frame % tex.cols, Math.floor(tex.frame/tex.cols), 1/tex.cols, 1/tex.rows);
      gl.uniform2f(inset, 0.5/tex.frameWidth, 0.5/tex.frameHeight);
      boundTexture = tex;
    }
    function drawFace(face, count = 6) {
      const {part, texture, layer} = face;
      if (part !== boundPart) {
        gl.uniformMatrix4fv(matrix, false, part.matrix);
        gl.frontFace(part.flipped && preset === 'gui' ? gl.CW : gl.CCW);
        boundPart = part;
      }
      if (offset !== layer) {
        gl.polygonOffset(0, -layer);
        offset = layer;
      }
      bindTexture(texture);
      gl.drawArrays(gl.TRIANGLES, face.first, count);
    }
    gl.enable(gl.POLYGON_OFFSET_FILL);
    gl.polygonOffset(0, 0);
    gl.uniform1i(partial, 0);
    const guideView = preset === 'gui' && parts.length ? multiply(view, parts[0].gui) : view;
    const guideMatrix = multiply(projection, guideView);
    if (options.grid) {
      gl.uniformMatrix4fv(matrix, false, guideMatrix);
      bindTexture(white);
      gl.drawArrays(gl.LINES, lines.grid, 68);
    }
    for (const part of parts) {
      const eye = preset === 'gui' ? multiply(view, part.gui) : view;
      part.matrix = multiply(projection, eye);
      for (const run of part.runs) {
        const face = run.face;
        if (face.frame === -1 || face.frame === face.texture.frame) drawFace(face, run.count);
      }
      for (const face of part.translucent) {
        if (face.frame !== -1 && face.frame !== face.texture.frame) continue;
        face.depth = transform(eye, face.center)[2];
        transparent.push(face);
      }
    }
    if (options.bounds) {
      gl.uniformMatrix4fv(matrix, false, guideMatrix);
      boundPart = null;
      bindTexture(white);
      gl.drawArrays(gl.LINES, lines.bounds, 24);
    }
    if (transparent.length) {
      transparent.sort((a, b) => a.depth - b.depth || a.layer - b.layer);
      gl.enable(gl.BLEND);
      gl.depthMask(false);
      gl.uniform1i(partial, 1);
      for (const face of transparent) drawFace(face);
      gl.depthMask(true);
      gl.disable(gl.BLEND);
    }
    gl.disable(gl.POLYGON_OFFSET_FILL);
    if (delay < Infinity) timer = setTimeout(requestDraw, delay);
  }

  function commit(newParts, vertices, loaded, isEntity) {
    parts = newParts;
    textures = loaded;
    entity = isEntity;
    for (const part of parts) {
      part.runs = [];
      part.translucent = part.faces.filter(face => face.texture.translucent);
      let run;
      for (const face of part.faces) {
        if (run && run.face.texture === face.texture && run.face.layer === face.layer && run.face.frame === face.frame) {
          run.count += 6;
        } else {
          run = {face, count: 6};
          part.runs.push(run);
        }
      }
      delete part.faces;
      delete part.vertices;
    }
    lines = guides(vertices);
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(vertices), gl.STATIC_DRAW);
    start = performance.now();
    draw();
  }
  async function show(models, skin) {
    const ticket = ++sequence, inputs = new Set(), images = new Map();
    for (const model of models) {
      if (model.armor) inputs.add(model.armor);
      for (const texture of model.embedded || []) inputs.add(texture);
      if (skin) inputs.add(skin);
      else if (model.kind === 'generated') {
        for (const id of model.layers) inputs.add(model.textures?.[id]);
      } else if (model.kind === 'elements') {
        for (const el of model.elements) for (const face of Object.values(el.faces || {})) {
          if (face) inputs.add(model.textures?.[face.texture]);
        }
      }
    }
    for (const input of inputs) {
      if (input?.url && !images.has(input.url)) images.set(input.url, imageFor(input.url));
      if (input?.image) {
        const img = input.image;
        images.set(img, img.decode && !img.complete ? img.decode().then(() => img) : img);
      }
    }
    await Promise.all(Array.from(images, async ([url, promise]) => images.set(url, await promise)));
    if (disposed || ticket !== sequence) return;
    const materials = new Map(), loaded = [];
    const vertices = [];
    for (const input of inputs) {
      const image = images.get(input?.image || input?.url);
      if (image) {
        let gpu = uploaded.get(image);
        if (!gpu) gpu = upload(gl, pixelsOf(image));
        uploaded.delete(image);
        uploaded.set(image, gpu);
        const tex = {...gpu, ...frameInfo(gpu.width, gpu.height, input.animation)};
        materials.set(input, tex);
        loaded.push(tex);
      }
    }
    const next = models.map(model => {
      const part = {vertices, faces: [], gui: guiTransform(model),
        flipped: (model.display?.gui?.scale || []).reduce((a,b) => a*b, 1) < 0};
      const get = id => materials.get(model.textures?.[id]) || missing;
      if (model.tree) entityGeometry(part, model.tree, materials.get(skin) || missing, missing);
      else if (model.geo) geoGeometry(part, model.geo, materials.get(skin), model.embedded.map(t => materials.get(t)), missing);
      else if (skin) {
        humanoid(part, materials.get(skin) || missing, model.player);
        if (materials.has(model.armor)) humanoid(part, materials.get(model.armor), {armorLayer: true});
      }
      else if (model.kind === 'elements') elements(part, model, get);
      else if (model.kind === 'generated') generated(part, model, get);
      return part;
    });
    entityFrame = undefined;
    if ((models[0]?.tree || models[0]?.geo) && vertices.length) {
      const min = [Infinity,Infinity,Infinity], max = [-Infinity,-Infinity,-Infinity];
      for (let i = 0; i < vertices.length; i += 6) {
        for (let axis = 0; axis < 3; axis++) {
          min[axis] = Math.min(min[axis], vertices[i+axis]);
          max[axis] = Math.max(max[axis], vertices[i+axis]);
        }
      }
      const center = min.map((n,i) => (n + max[i])/2);
      const half = Math.max(1, 0.56*Math.hypot(...max.map((n,i) => n-min[i])));
      entityFrame = {center, half};
    }
    if (uploaded.size > 128) {
      const active = new Set(images.values());
      for (const [image, gpu] of uploaded) {
        if (active.has(image)) continue;
        gl.deleteTexture(gpu.handle);
        uploaded.delete(image);
        if (uploaded.size <= 128) break;
      }
    }
    commit(next, vertices, loaded, !!skin);
  }

  let stopInteraction;
  if (!icon) {
    const listeners = new AbortController();
    const on = (type, fn, extra) => canvas.addEventListener(type, fn, {signal: listeners.signal, ...extra});
    const oldTouchAction = canvas.style.touchAction;
    canvas.style.touchAction = 'none';
    on('contextmenu', e => e.preventDefault());
    on('pointerdown', e => {
      if (drag || (e.button !== 0 && e.button !== 2)) return;
      canvas.setPointerCapture(e.pointerId);
      drag = {id: e.pointerId, x: e.clientX, y: e.clientY, pan: e.button === 2 || e.shiftKey};
    });
    on('pointermove', e => {
      if (drag?.id !== e.pointerId) return;
      const dx = e.clientX-drag.x, dy = e.clientY-drag.y;
      drag.x = e.clientX; drag.y = e.clientY;
      if (drag.pan) {
        const units = 2*camera().half / canvas.clientHeight;
        panX += dx*units; panY -= dy*units;
      } else {
        yaw -= dx*0.5;
        pitch = Math.max(-90, Math.min(90, pitch+dy*0.5));
      }
      requestDraw();
    });
    on('lostpointercapture', () => { drag = null; });
    on('wheel', e => {
      e.preventDefault();
      const delta = e.deltaY * (e.deltaMode === 1 ? 16 : e.deltaMode === 2 ? canvas.clientHeight : 1);
      zoom = Math.max(0.1, Math.min(12, zoom*Math.exp(-delta*0.001)));
      requestDraw();
    }, {passive: false});
    on('dblclick', () => { resetView(); requestDraw(); });
    const observer = new ResizeObserver(requestDraw);
    observer.observe(canvas);
    window.addEventListener('resize', requestDraw, {signal: listeners.signal});
    stopInteraction = () => {
      observer.disconnect();
      listeners.abort();
      if (drag && canvas.hasPointerCapture(drag.id)) canvas.releasePointerCapture(drag.id);
      canvas.style.touchAction = oldTouchAction;
      for (const [axis, original] of intrinsicStyles) {
        canvas[axis] = original.size;
        canvas.style[axis] = original.style;
      }
    };
  }
  resetView();
  if (!icon) commit([], [], [], false);

  return {
    showModels(models) { return show(models); },
    showGeoModel(geo, image) {
      return show([{geo, embedded: (geo.textures || []).map(imageInput)}], imageInput(image));
    },
    showPlayer(image, {slim = false, overlay = true, armor} = {}) {
      return show([{player: {slim, overlay}, armor: armor && imageInput(armor),
        display: {gui: {rotation: [0,180,0]}}}], imageInput(image));
    },
    showEntity(textureUrl, {layout = 'humanoid'} = {}) {
      const model = {kind: layout, display: {gui: {rotation: [0,180,0]}}};
      return show([model], {url: textureUrl});
    },
    showEntityModel(partTree, textureUrl) {
      return show([{tree: partTree, display: {gui: {rotation: [0,180,0]}}}], {url: textureUrl});
    },
    setView(name) { preset = name; resetView(); requestDraw(); },
    setOptions(changes) { Object.assign(options, changes); requestDraw(); },
    snapshot() { draw(); return canvas.toDataURL('image/png'); },
    dispose() {
      if (disposed) return;
      disposed = true;
      if (!icon) canvasViewers.delete(canvas);
      cancelAnimationFrame(raf);
      clearTimeout(timer);
      stopInteraction?.();
      for (const tex of [...uploaded.values(), missing, white]) gl.deleteTexture(tex.handle);
      uploaded.clear();
      gl.deleteBuffer(buffer);
      gl.useProgram(null);
      gl.deleteProgram(program);
      gl.getExtension('WEBGL_lose_context')?.loseContext();
      parts = textures = [];
    }
  };
}

let sharedIcons;
function iconCanvas(size) {
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = size;
  return canvas;
}
function flatView(models) {
  return models.length === 1 && models[0].kind === 'generated' &&
    !(models[0].display?.gui?.rotation || []).slice(0, 2).some(Boolean);
}
let missingSprite;
async function drawFlat(model, canvas) {
  const layers = await Promise.all(model.layers.map(async id => {
    const ref = model.textures?.[id];
    const image = ref?.url && await imageFor(ref.url);
    if (image) return [image, frameInfo(image.width, image.height, ref.animation)];
    if (!missingSprite) {
      missingSprite = iconCanvas(16);
      missingSprite.getContext('2d').putImageData(checker(), 0, 0);
    }
    return [missingSprite, frameInfo(16, 16, null)];
  }));
  const ctx = canvas.getContext('2d'), gui = model.display?.gui || {};
  const [x, y] = gui.translation || [0, 0], [sx, sy] = gui.scale || [1, 1];
  const unit = canvas.width / 22;
  ctx.imageSmoothingEnabled = false;
  ctx.translate(canvas.width/2 + unit*x, canvas.height/2 - unit*y);
  ctx.rotate(-(gui.rotation?.[2] || 0)*rad);
  ctx.scale(unit*sx, unit*sy);
  for (const [image, {frameWidth: w, frameHeight: h, frame, cols}] of layers) {
    ctx.drawImage(image, frame % cols*w, Math.floor(frame/cols)*h, w, h, -8, -8, 16, 16);
  }
}
function iconQueue() {
  const jobs = [];
  let canvas, viewer, busy = false, raf = 0;
  let preparing = false, setupError;
  function prepare(size) {
    if (viewer || preparing || setupError) return;
    preparing = true;
    queueMicrotask(() => {
      preparing = false;
      if (!jobs.length) return;
      try {
        canvas = typeof OffscreenCanvas === 'undefined' ? iconCanvas(size) : new OffscreenCanvas(size, size);
        viewer = makeViewer(canvas, {grid: false, animate: false, background: '#000000'}, true);
      } catch (error) {
        setupError = error;
      }
    });
  }
  function schedule() {
    if (!busy && !raf && jobs.length) raf = requestAnimationFrame(drain);
  }
  async function drain() {
    busy = true;
    raf = 0;
    const deadline = performance.now() + 10;
    let count = 0;
    do {
      const {owner, models, size, resolve, reject} = jobs.shift();
      try {
        let result;
        if (flatView(models)) {
          result = iconCanvas(size);
          await drawFlat(models[0], result);
        } else {
          if (setupError) throw setupError;
          if (canvas.width !== size) canvas.width = canvas.height = size;
          await viewer.showModels(models);
          if (owner.closed) throw Error('Icon renderer disposed');
          if (canvas.transferToImageBitmap) {
            result = canvas.transferToImageBitmap();
          } else {
            result = iconCanvas(size);
            result.getContext('2d').drawImage(canvas, 0, 0);
          }
        }
        if (owner.closed) throw Error('Icon renderer disposed');
        resolve(result);
      } catch (error) {
        reject(error);
      }
      count++;
    } while (jobs.length && (count < 4 || performance.now() < deadline));
    busy = false;
    schedule();
  }
  return {
    users: 0,
    add(job) {
      jobs.push(job);
      if (!flatView(job.models)) prepare(job.size);
      schedule();
    },
    remove(owner) {
      for (let i = jobs.length - 1; i >= 0; i--) {
        if (jobs[i].owner === owner) jobs.splice(i, 1)[0].reject(Error('Icon renderer disposed'));
      }
      if (!jobs.length) { cancelAnimationFrame(raf); raf = 0; }
      if (!--this.users) {
        viewer?.dispose();
        sharedIcons = undefined;
      }
    }
  };
}

export function createIconRenderer({size = 64} = {}) {
  if (!Number.isInteger(size) || size < 1) throw RangeError('Invalid icon size');
  const queue = sharedIcons ||= iconQueue();
  const owner = {closed: false};
  queue.users++;
  return {
    render(models) {
      if (owner.closed) return Promise.reject(Error('Icon renderer disposed'));
      // Start URL decodes concurrently before the first animation-frame batch.
      for (const model of models) for (const ref of Object.values(model.textures || {})) {
        if (ref?.url) imageFor(ref.url);
      }
      return new Promise((resolve, reject) => queue.add({owner, models, size, resolve, reject}));
    },
    dispose() {
      if (!owner.closed) { owner.closed = true; queue.remove(owner); }
    }
  };
}


function imageInput(image) {
  return typeof image === 'string' ? {url: image} : {image};
}

function geoGeometry(part, model, texture, embedded, missing) {
  const bones = new Map(model.bones.map(b => [b.name, b]));
  const matrices = new Map(), visiting = new Set();
  // Bedrock stores X reflected relative to the viewer and signs its XYZ Euler angles accordingly.
  function pose(pivot = [0,0,0], rotation = [0,0,0]) {
    const [x,y,z] = rotation;
    return around([-pivot[0],pivot[1],pivot[2]], [rotate(2,z), rotate(1,-y), rotate(0,-x)].reduce(multiply));
  }
  function world(bone) {
    if (!bone) return identity();
    if (matrices.has(bone)) return matrices.get(bone);
    if (visiting.has(bone)) throw Error('Cyclic bone hierarchy');
    visiting.add(bone);
    const m = multiply(world(bones.get(bone.parent)), pose(bone.pivot, bone.rotation));
    matrices.set(bone, m);
    visiting.delete(bone);
    return m;
  }
  for (const bone of model.bones) {
    const parent = world(bone);
    for (const cube of bone.cubes || []) {
      const [w,h,d] = cube.size, [x,y,z] = cube.origin;
      const f = cube.inflate || 0;
      const lo = [-x-w-f,y-f,z-f], hi = [-x+f,y+h+f,z+d+f];
      const matrix = multiply(parent, pose(cube.pivot, cube.rotation));
      const box = Array.isArray(cube.uv);
      const mirror = box && (cube.mirror ?? bone.mirror);
      let faces = cube.uv;
      if (box) {
        const [u,v] = cube.uv, a = u+d, b = a+w, c = b+d, t = v+d;
        faces = {east: {uv:[u,t], uv_size:[d,h]}, north: {uv:[a,t], uv_size:[w,h]},
          west: {uv:[b,t], uv_size:[d,h]}, south: {uv:[c,t], uv_size:[w,h]},
          up: {uv:[b,t], uv_size:[-w,-d]}, down: {uv:[b+w,v], uv_size:[-w,d]}};
      }
      for (const [faceSide, def] of Object.entries(faces)) {
        if (!(faceSide in corners)) continue;
        const side = mirror && faceSide === 'west' ? 'east' : mirror && faceSide === 'east' ? 'west' : faceSide;
        let [u,v] = def.uv, U = u+def.uv_size[0], V = v+def.uv_size[1];
        if (!box && (side === 'up' || side === 'down')) { [u,U] = [U,u]; [v,V] = [V,v]; }
        if (mirror) [u,U] = [U,u];
        const tex = texture || embedded[def.texture ?? 0] || missing;
        const uv = tex === missing ? [0,0,1,1] : [u/model.texW,v/model.texH,U/model.texW,V/model.texH];
        quad(part, tex, facePoints(side, lo, hi).map(p => transform(matrix, p)), uv, brightness[side], def.rotation);
      }
    }
  }
}

export async function renderGeoModel(canvas, model, textureImage, opts = {}) {
  const viewer = canvasViewers.get(canvas) || createViewer(canvas, opts);
  viewer.setOptions(opts);
  await viewer.showGeoModel(model, textureImage);
  return viewer;
}

export async function renderPlayer(canvas, skinImage, opts = {}) {
  const viewer = canvasViewers.get(canvas) || createViewer(canvas);
  await viewer.showPlayer(skinImage, opts);
  return viewer;
}

