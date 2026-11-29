(() => {
  const canvas = document.querySelector("#fold");
  const ctx = canvas?.getContext("2d");
  if (!ctx) return;

  const control = document.querySelector("#art-motion");
  const studyControl = document.querySelector("#construction-view");
  const artwork = canvas.closest("figure");
  const artName = artwork.querySelector("[data-art-name]");
  const artState = artwork.querySelector("[data-art-state]");
  const artSwitch = artwork.querySelector(".art-switch");
  const artButtons = [...artSwitch.querySelectorAll("button")];
  const crawlerCanvas = document.querySelector("#centipede");
  const centipede = crawlerCanvas ? makeCentipede(crawlerCanvas) : null;
  const dustCanvas = document.querySelector("#hero-dust");
  const dust = dustCanvas ? makeDust(dustCanvas) : null;
  let study = "eye";
  let showConstruction = false;
  const motion = matchMedia("(prefers-reduced-motion: reduce)");
  const palettes = [
    { alphabet: ".:-=+*#%@", tones: [.18, .28, .38, .48, .58, .68, .78, .88, .98] },
    { alphabet: ".,:;|/x#@", tones: [.11, .18, .24, .32, .40, .49, .60, .76, .94] }
  ];
  const sprites = document.createElement("canvas");
  const spriteContext = sprites.getContext("2d");
  if (!spriteContext) return;
  const dither = [0, 8, 2, 10, 12, 4, 14, 6, 3, 11, 1, 9, 15, 7, 13, 5];
  const step = 2 * Math.PI / 320;

  // A single closed ribbon around a trefoil, sampled once with its surface normals.
  function point(u, across) {
    const twist = 2.5 * u;
    const radius = 1 + .30 * Math.cos(3 * u) + .36 * across * Math.cos(twist);
    return [
      radius * Math.cos(2 * u),
      radius * Math.sin(2 * u),
      .33 * Math.sin(3 * u) + .36 * across * Math.sin(twist)
    ];
  }

  const surface = [];
  for (let i = 0; i < 320; i++) {
    const u = i * step;
    const [leftX, leftY, leftZ] = point(u, -1);
    const [rightX, rightY, rightZ] = point(u, 1);
    const dx = rightX - leftX, dy = rightY - leftY, dz = rightZ - leftZ;
    for (let j = 0; j <= 24; j++) {
      const across = j / 12 - 1;
      const [x, y, z] = point(u, across);
      const [aheadX, aheadY, aheadZ] = point(u + .001, across);
      const vx = aheadX - x, vy = aheadY - y, vz = aheadZ - z;
      const nx = vy * dz - vz * dy;
      const ny = vz * dx - vx * dz;
      const nz = vx * dy - vy * dx;
      const length = Math.hypot(nx, ny, nz) || 1;
      const grain = .09 * Math.cos(64 * u + across * 9);
      surface.push([x, y, z, nx / length, ny / length, nz / length, grain, j === 0 || j === 24]);
    }
  }

  let width, height, cell, rowHeight, columns, rows, depth, intensity;
  let spriteWidth, spriteHeight;
  let eyePanel, eyeMask;
  let paintedPalette = palettes[0];
  let pointer;
  let artCenterX, artCenterY;
  let pitch = 0;
  let yaw = 0;
  let elapsed = 0;
  let lastFrame = 0;
  let frame = 0;
  let artVisible = true;
  let crawlerVisible = Boolean(centipede);
  let dustVisible = Boolean(dust);
  let paused = false;

  function eyeGeometry() {
    const phase = elapsed % 8400;
    const open = Math.max(.08, Math.min(1, Math.abs(phase - 7860) / 145));
    const slant = -.32;
    const scale = Math.min(width / 2.02, height / 1.29);
    const irisX = -.11 + yaw * .84 + .021 * Math.sin(elapsed * .0011);
    const irisY = -.045 + pitch * .61 + .012 * Math.sin(elapsed * .00073);
    const pupil = .123 + .009 * Math.sin(elapsed * .0016);
    return { open, slant, scale, irisX, irisY, pupil, centerX: width * .51, centerY: height * .52 };
  }

  function traceEye({ open, slant, scale, irisX, irisY, pupil, centerX, centerY }) {
    const cos = Math.cos(slant), sin = Math.sin(slant);

    for (let row = 0; row < rows; row++) {
      const v = ((row + .5) * rowHeight - centerY) / scale;
      for (let column = 0; column < columns; column++) {
        if (!eyeMask[row * columns + column]) continue;
        const u = ((column + .5) * cell - centerX) / scale;
        const x = u * cos + v * sin;
        const y = v * cos - u * sin;
        if (x < -1.10 || x > 1.16 || Math.abs(y) > .83) continue;

        const arc = Math.pow(Math.max(0, 1 - x * x), .79);
        const grain = dither[(row % 4) * 4 + column % 4] / 16;
        const fleck = .006 * Math.sin(x * 48 + y * 27);
        const taper = .037 * x * x * (x < 0 ? 1 : -.27) + .025 * arc * Math.sin(x * 3);
        const upper = taper - open * arc * (.395 + x * .045);
        const lower = taper + open * arc * (.275 - x * .076 + .026 * Math.cos(x * 4));
        const above = upper - y;
        const below = y - lower;
        const distance = Math.min(Math.abs(above), Math.abs(below));
        const edge = cell / scale * (.84 + grain * .26);
        let light = 0;

        if (Math.abs(x) < 1 && distance < edge * 1.42) {
          const ridge = Math.abs(above) < Math.abs(below) ? .96 : .85 - .14 * Math.max(0, x);
          light = ridge - distance / edge * .37 + fleck * 9;
        }

        // Two broken creases and swept lashes follow the lid like pencil strokes.
        const crease = upper - arc * (.049 + .028 * Math.sin(x * 7 + .7));
        const brow = upper - arc * (.123 + .018 * Math.cos(x * 10));
        if (Math.abs(x) < .97 && Math.abs(y - crease + fleck) < edge * .66) {
          light = Math.max(light, .35 + grain * .36);
        }
        if (x > -.68 && x < .92 && Math.abs(y - brow) < edge * .47 && grain > .30) {
          light = Math.max(light, .19 + grain * .26);
        }

        const lash = (x - above * (.36 + .48 * x) - above * above * (1 + .2 * x)) * 15.5;
        const lashIndex = Math.round(lash);
        const tip = .063 + arc * (.153 + .060 * Math.cos(lashIndex * 4.8)) + .035 * Math.max(0, x);
        const streak = Math.abs(lash - lashIndex);
        if (above > .009 && above < tip && Math.abs(x) < 1.015 && streak < .22 - .12 * (above / tip)) {
          light = Math.max(light, (.81 - .29 * above / tip) * (.76 + grain * .31));
        }
        // The inner corner is rounded. The outer corner trails into a finer stroke.
        const inner = Math.hypot((x + .956) / .065, (y - .035) / .047);
        if (open > .24 && x < -.87 && inner > .51 && inner < 1.06) {
          light = Math.max(light, .29 + .44 * (1 - inner) + .20 * grain);
        }
        if (x > .91) {
          const extension = (x - .91) / .236;
          const tipLine = -.052 + .051 * Math.sin(extension * 2.6) - .061 * extension * extension;
          if (extension < 1 && Math.abs(y - tipLine) < edge * (1.01 - extension * .62)) {
            light = Math.max(light, .69 - .43 * extension + .12 * grain);
          }
        }

        // A detached fold and sparse lashes give the lower lid weight and curvature.
        const underFold = lower + arc * (.074 + .018 * Math.sin(x * 6.6 - .4));
        if (x > -.90 && x < .95 && Math.abs(y - underFold + fleck) < edge * .69 && grain > .34) {
          light = Math.max(light, .24 + .20 * grain + .12 * (1 - Math.abs(x)));
        }
        const lowerLash = (x - below * (.43 + x * .33) - below * below * 1.2) * 17.7;
        const lowerTip = arc * (.057 + .026 * Math.cos(Math.round(lowerLash) * 4.2));
        if (x > -.63 && x < .96 && below > .008 && below < lowerTip &&
            Math.abs(lowerLash - Math.round(lowerLash)) < .21 - .07 * below / lowerTip) {
          light = Math.max(light, .37 + grain * .22);
        }
        const rimLine = lower - arc * .031;
        const waterLight = Math.max(0, 1 - Math.abs(y - rimLine) / (edge * .77));
        if (open > .25 && x > -.925 && x < .91 && y < lower && y > upper && waterLight > .20) {
          light = Math.max(light, waterLight * (.53 + .24 * Math.cos(x * 2.4)) + grain * .13);
        }

        if (Math.abs(x) < 1 && y > upper && y < lower) {
          const dx = x - irisX;
          const dy = y - irisY;
          const radius = Math.hypot(dx, dy);
          if (radius < .385) {
            const theta = Math.atan2(dy, dx);
            const fiber = .15 * Math.sin(theta * 37 + radius * 30)
              + .106 * Math.sin(theta * 67 - radius * 34);
            const ring = .092 * Math.cos(radius * 79) + .057 * Math.sin(radius * 121);
            const glancingLight = .095 * Math.cos(theta + 1.98);
            const hood = Math.min(.16, Math.max(0, .126 - (y - upper)) * 1.35);
            let ink = .56 + fiber + ring + glancingLight + grain * .16 - hood;
            if (radius > .348) ink = .43 + fiber + grain * .18;
            if (radius > .369) ink = .25 + fiber + grain * .12;
            if (radius < pupil) ink = 0;
            const flare = Math.hypot((dx + .074) * .84, (dy + .11) * 1.28);
            if (flare < .056 || Math.hypot(dx - .124, dy - .079) < .020) ink = 1;
            else if (flare < .079) ink = Math.max(ink, .77 - grain * .14);
            light = Math.max(light, ink);
          } else {
            const rim = Math.max(0, 1 - distance * 6);
            const reflection = Math.max(0, 1 - Math.abs(y - lower + .052 * arc) * 20);
            const sclera = .12 + .23 * rim + .11 * reflection + .04 * Math.cos(x * 17 + y * 7);
            if (grain > .57) light = Math.max(light, sclera);
          }
        }

        if (light > .14) intensity[row * columns + column] = Math.min(9, Math.ceil(light * 9));
      }
    }
  }

  function foldRibbon() {
    const angle = elapsed * .00016;
    const ax = .56 + .16 * Math.sin(angle) + pitch;
    const ay = -.30 + .25 * Math.sin(angle * .74) + yaw;
    const az = -.22 + .25 * Math.sin(angle * .57);
    const cx = Math.cos(ax), sx = Math.sin(ax);
    const cy = Math.cos(ay), sy = Math.sin(ay);
    const cz = Math.cos(az), sz = Math.sin(az);
    const scale = Math.min(width / 3.35, height / 3.10);
    depth.fill(-Infinity);

    for (const [x, y, z, nx, ny, nz, grain, edge] of surface) {
      const ry = y * cx - z * sx;
      const rz = y * sx + z * cx;
      const px = x * cy + rz * sy;
      const pz = -x * sy + rz * cy;
      const perspective = 4.8 / (4.8 - pz);
      const column = Math.floor(((px * cz - ry * sz) * scale * perspective + width / 2) / cell);
      const row = Math.floor(((px * sz + ry * cz) * scale * perspective + height / 2) / rowHeight);
      if (column < 0 || column >= columns || row < 0 || row >= rows) continue;
      const index = row * columns + column;
      if (pz < depth[index]) continue;

      const normalY = ny * cx - nz * sx;
      const normalZ = ny * sx + nz * cx;
      const light = Math.abs((nx * cy + normalZ * sy) * -.42 - normalY * .48 + (-nx * sy + normalZ * cy) * .72);
      const shade = .12 + light * .77 + pz * .13 + grain;
      const noise = dither[(row % 4) * 4 + column % 4] / 16 - .5;
      depth[index] = pz;
      intensity[index] = Math.max(1, Math.min(9, Math.round((shade + noise * .17) * 9) + Number(edge)));
    }
  }

  function drawEyePanel({ open, slant, scale, irisX, irisY, pupil, centerX, centerY }) {
    ctx.save();
    ctx.lineWidth = 1;
    ctx.strokeStyle = "rgba(255,255,255,.19)";
    ctx.stroke(eyePanel);

    if (showConstruction) {
      ctx.clip(eyePanel);
      ctx.translate(centerX, centerY);
      ctx.rotate(slant);
      ctx.scale(scale, scale);
      ctx.lineWidth = 1 / scale;
      ctx.strokeStyle = "rgba(255,255,255,.40)";
      ctx.setLineDash([4 / scale, 4 / scale]);
      ctx.beginPath();
      ctx.moveTo(-1.13, 0);
      ctx.lineTo(1.17, 0);
      ctx.moveTo(irisX, -.65);
      ctx.lineTo(irisX, .61);
      ctx.moveTo(-1, 0);
      ctx.quadraticCurveTo(-.06, -.66 * open, 1, 0);
      ctx.quadraticCurveTo(-.06, .48 * open, -1, 0);
      ctx.moveTo(irisX + .385, irisY);
      ctx.arc(irisX, irisY, .385, 0, 2 * Math.PI);
      ctx.moveTo(irisX + pupil, irisY);
      ctx.arc(irisX, irisY, pupil, 0, 2 * Math.PI);
      ctx.stroke();
    }
    ctx.restore();
  }

  function draw() {
    if (!columns || !rows) return;
    intensity.fill(0);
    ctx.clearRect(0, 0, width, height);
    if (study === "eye") {
      const eye = eyeGeometry();
      traceEye(eye);
      drawEyePanel(eye);
    } else {
      foldRibbon();
    }

    const paletteIndex = Number(document.body.dataset.pack.startsWith("shiro"));
    paintedPalette = palettes[paletteIndex];
    for (let row = 0; row < rows; row++) {
      for (let column = 0; column < columns; column++) {
        const level = intensity[row * columns + column];
        if (!level) continue;
        ctx.drawImage(sprites, (level - 1) * spriteWidth, paletteIndex * spriteHeight, spriteWidth, spriteHeight,
          column * cell, row * rowHeight, cell, rowHeight);
      }
    }
  }

  function copyEyeFrame() {
    if (study !== "eye" || !intensity) return "";

    let top = rows, bottom = -1, left = columns, right = -1;
    const lines = [];
    for (let row = 0; row < rows; row++) {
      let line = "";
      for (let column = 0; column < columns; column++) {
        const level = intensity[row * columns + column];
        line += level ? paintedPalette.alphabet[level - 1] : " ";
        if (!level) continue;
        top = Math.min(top, row);
        bottom = row;
        left = Math.min(left, column);
        right = Math.max(right, column);
      }
      lines.push(line);
    }
    return lines.slice(top, bottom + 1).map(line => line.slice(left, right + 1).trimEnd()).join("\n");
  }

  function makeCentipede(track) {
    const context = track.getContext("2d");
    if (!context) return null;

    const element = track.parentElement.querySelector(".title-suffix");
    const stencil = element.textContent.split("\n");
    const glyphs = document.createDocumentFragment();
    const tiles = stencil.map((row, index) => {
      if (index) glyphs.append("\n");
      return [...row].map(character => {
        if (character === " ") {
          glyphs.append(character);
          return null;
        }
        const node = document.createElement("span");
        node.textContent = character;
        glyphs.append(node);
        return { node, character };
      });
    });
    element.replaceChildren(glyphs);
    const denserGlyphs = { ".": "+", ":": "#", "-": "#", "=": "%", "+": "%", "*": "%", "#": "@", "%": "@" };
    const pressed = new Map();
    let lastTouches = new Set(), touches = new Set();

    const quarter = Math.PI / 2;
    // The sketch gives the tail its long sweep up from the downloads, around
    // the outside of r, and down through the gap into the existing o coil.
    const coil = [
      [-.086, 1.626, -.21], [-.075, 1.545, -.14], [-.043, 1.445, -.06],
      [.020, 1.349, .13], [.113, 1.233, .29], [.206, 1.095, .43],
      [.241, 1.011, .60], [.242, .937, .65], [.218, .834, .60],
      [.165, .731, .48], [.087, .633, -.04], [-.014, .527, -.53],
      [-.101, .363, -.32], [-.140, .203, -.13], [-.132, .109, .10],
      [-.087, .023, .25], [-.006, -.002, .38], [.098, .047, .61],
      [.203, .199, .67], [.291, .358, .40], [.366, .517, .24],
      [.436, .677, .18], [.511, .839, .22], [.557, .918, .25],
      [.614, .988, .29], [.725, 1.026, .38], [.828, 1.025, .37], [.918, .978, .25],
      [.988, .899, .02], [1.035, .773, -.35], [1.023, .646, -.66], [.950, .563, -.75],
      [.852, .566, -.48], [.790, .529, -.11], [.761, .411, .36], [.782, .239, .65],
      [.855, .085, .80], [.939, .048, .82], [1.009, .116, .71]
    ];
    const spine = [];
    const joints = [[], []];
    const segmentCount = 61;
    const monospaced = 'px "JetBrains Mono", monospace';
    const inkArmor = [".;=#%@#=:.", ".:=#@%#+;."];
    const graphiteArmor = [".,:/x@x;:.", ".:;/@#x|,."];
    let width, height, behindLetter, guide;
    let letterLeft, letterTop, advance, letterRowHeight;

    function spline(a, b, c, d, t) {
      return b + .5 * t * ((c - a) + t * ((2 * a - 5 * b + 4 * c - d) + t * (3 * b - a - 3 * c + d)));
    }

    function buildSpine(letter, left, top) {
      const curve = [];
      let length = 0;

      for (let i = 0; i < coil.length - 1; i++) {
        const points = [coil[Math.max(0, i - 1)], coil[i], coil[i + 1], coil[Math.min(coil.length - 1, i + 2)]];
        for (let j = 0; j < 20 + Number(i === coil.length - 2); j++) {
          const [x, y, z] = [0, 1, 2].map(axis => spline(...points.map(point => point[axis]), j / 20));
          const px = left + x * letter.width;
          const py = top + y * letter.height;
          const previous = curve.at(-1);
          if (previous) length += Math.hypot(px - previous.x, py - previous.y);
          curve.push({ x: px, y: py, z, length });
        }
      }

      spine.length = 0;
      let cursor = 1;
      for (let i = 0; i <= segmentCount; i++) {
        const distance = length * i / segmentCount;
        while (cursor < curve.length - 1 && distance > curve[cursor].length) cursor++;
        const from = curve[cursor - 1], to = curve[cursor];
        const mix = (distance - from.length) / (to.length - from.length);
        const depth = from.z + (to.z - from.z) * mix;
        const taper = .34 + .66 * Math.pow(i / segmentCount, .78);
        const size = Math.max(8.6, letter.height * .091) * taper * (1 + depth * .19);
        spine.push({
          x: from.x + (to.x - from.x) * mix,
          y: from.y + (to.y - from.y) * mix,
          angle: Math.atan2(to.y - from.y, to.x - from.x),
          depth,
          size,
          index: i
        });
      }

      for (const layer of joints) layer.length = 0;
      for (let index = 1; index < spine.length; index++) {
        const from = spine[index - 1], to = spine[index];
        const back = from.depth < 0;
        const size = Math.min(from.size, to.size) * .49;
        const ink = .49 + Math.min(from.depth, to.depth) * .16;
        const layer = Number(back);

        if (back === (to.depth < 0)) {
          joints[layer].push([from.x, from.y, to.x, to.y, size, ink]);
          continue;
        }

        const fraction = from.depth / (from.depth - to.depth);
        const x = from.x + (to.x - from.x) * fraction;
        const y = from.y + (to.y - from.y) * fraction;
        joints[layer].push([from.x, from.y, x, y, size, ink]);
        joints[1 - layer].push([x, y, to.x, to.y, size, ink]);
      }

      guide = new Path2D();
      guide.moveTo(spine[0].x, spine[0].y);
      for (const { x, y } of spine.slice(1)) guide.lineTo(x, y);
      for (let index = 0; index < spine.length; index += 6) {
        const { x, y, angle, size } = spine[index];
        const dx = Math.sin(angle) * size * 1.36;
        const dy = Math.cos(angle) * size * 1.36;
        guide.moveTo(x - dx, y + dy);
        guide.lineTo(x + dx, y - dy);
      }
      spine.sort((a, b) => a.depth - b.depth);
    }

    function resize() {
      const bounds = track.getBoundingClientRect();
      const letter = element.getBoundingClientRect();
      const { fontSize, lineHeight } = getComputedStyle(element);
      width = bounds.width;
      height = bounds.height;
      const dpr = Math.min(devicePixelRatio || 1, 1.5);
      track.width = Math.round(width * dpr);
      track.height = Math.round(height * dpr);
      context.setTransform(dpr, 0, 0, dpr, 0, 0);
      context.textAlign = "center";
      context.textBaseline = "middle";
      context.fillStyle = "#fff";

      // A stroke on the back of the loop disappears behind the occupied
      // character cells. Blank space, including the counter, stays open.
      const stage = element.parentElement.getBoundingClientRect();
      letterLeft = stage.left - bounds.left;
      letterTop = stage.top - bounds.top;
      advance = letter.width / Math.max(...stencil.map(row => row.length));
      letterRowHeight = parseFloat(lineHeight) || parseFloat(fontSize) * 1.12;
      behindLetter = new Path2D();
      behindLetter.rect(-1, -1, width + 2, height + 2);
      stencil.forEach((row, index) => {
        for (const run of row.matchAll(/\S+/g)) {
          behindLetter.rect(letterLeft + run.index * advance, letterTop + index * letterRowHeight,
            run[0].length * advance, letterRowHeight);
        }
      });

      buildSpine(letter, letterLeft, letterTop);
    }

    function recordTouch(x, y, time) {
      const row = Math.floor((y - letterTop) / letterRowHeight);
      const column = Math.floor((x - letterLeft) / advance);
      const tile = tiles[row]?.[column];
      if (!tile || touches.has(tile)) return;
      touches.add(tile);
      if (lastTouches.has(tile) || pressed.size >= 8) return;
      tile.node.textContent = denserGlyphs[tile.character] || tile.character;
      tile.node.classList.add("ink-pressed");
      pressed.set(tile, time + 275);
    }

    function releaseInk(time) {
      for (const [tile, until] of pressed) {
        if (time < until) continue;
        tile.node.textContent = tile.character;
        tile.node.classList.remove("ink-pressed");
        pressed.delete(tile);
      }
    }

    function clearInk() {
      releaseInk(Infinity);
      lastTouches.clear();
    }

    function mark(character, x, y, size, light) {
      context.font = size + monospaced;
      context.globalAlpha = light;
      context.fillText(character, x, y);
    }

    function limb(startX, startY, endX, endY, size, ink, stippled = false) {
      context.save();
      context.translate(startX, startY);
      context.rotate(Math.atan2(endY - startY, endX - startX));
      const length = Math.hypot(endX - startX, endY - startY);
      const count = Math.max(1, Math.ceil(length / (size * .60)));
      const step = length / count;
      const character = stippled ? ":" : "-";
      context.font = size + monospaced;
      context.globalAlpha = ink;
      for (let i = 0; i < count; i++) context.fillText(character, step * (i + .5), 0);
      context.restore();
    }

    function drawSegment({ x, y, angle, depth, size, index }, time, graphite, moving) {
      context.save();
      context.translate(x, y);
      context.rotate(angle);
      const head = index === segmentCount;
      const progress = index / segmentCount;
      const armorLight = (.76 + depth * .24) * Math.min(1, .53 + progress * 2.3);
      const light = armorLight * (graphite ? .71 : 1);
      const wave = Math.sin(time * .0066 - index * .57);
      const twitch = Math.sin(time * .012 + index * 1.4) * .042 + wave * .075;
      const reach = .67 + .23 * Math.sin(progress * Math.PI) + .14 * progress + (index === 0 ? .16 : 0);

      for (const side of [-1, 1]) {
        if (head) {
          const bend = Math.sin(time * .006 + side * .94) * .19
            + Math.sin(time * .014 + side * 2.1) * .066;
          const root = side * size * .24;
          const joint = side * size * (.51 + bend);
          const tip = side * size * (.96 + bend * 1.8);
          limb(size * .24, root, size * 1.16, joint, size * .33, light * .90);
          limb(size * 1.16, joint, size * 1.92, tip, size * .27, light * .76, true);
          limb(size * 1.92, tip, size * 2.26, tip * 1.27, size * .22, light * .58, true);
          mark("'", size * .44, side * size * .39, size * .36, light * .83);
          continue;
        }

        const root = side * size * .44;
        const knee = side * size * (reach + side * twitch);
        const foot = side * size * (reach + .23 + side * twitch * 1.63);
        const tip = foot - side * size * .055 + side * size * twitch * .56;
        const back = size * (index === 0 ? -.87 : -.65);
        mark(":", size * .051, root, size * .25, light * .86);
        limb(size * .02, root, -size * .18, knee, size * .30, light * .73);
        mark("+", -size * .18, knee, size * .23, light * .72);
        limb(-size * .18, knee, back, foot, size * .25, light * .67);
        const toe = back - size * .21;
        limb(back, foot, toe, tip, size * .22, light * .58, true);
        if (moving && depth >= 0) {
          const cos = Math.cos(angle), sin = Math.sin(angle);
          recordTouch(x + toe * cos - tip * sin, y + toe * sin + tip * cos, time);
        }
      }

      context.rotate(quarter);
      const armor = graphite ? graphiteArmor : inkArmor;
      mark(head ? ".=%%=." : ".-+##+-.", 0, -size * .19, size * .31, light * .83);
      mark(head ? ":[%@#]:" : armor[index % armor.length], 0, 0,
        size * (head ? .40 : .33), armorLight);
      mark(head ? ":;%@%;:" : ".;=**=:.", 0, size * .19, size * .30, light * .74);
      if (!head) mark(".:--:.", 0, size * .31, size * .25, light * .55);
      context.restore();
    }

    function drawLayer(back, time, graphite, moving) {
      // Join neighboring plates at their actual positions, including across turns.
      for (const joint of joints[Number(back)]) limb(...joint);
      for (const segment of spine) {
        if ((segment.depth < 0) === back) drawSegment(segment, time, graphite, moving);
      }
    }

    function draw(time) {
      context.clearRect(0, 0, width, height);
      if (showConstruction && guide) {
        context.save();
        context.lineWidth = 1;
        context.strokeStyle = "rgba(255,255,255,.39)";
        context.setLineDash([3, 4]);
        context.stroke(guide);
        context.restore();
      }

      const graphite = document.body.dataset.pack.startsWith("shiro");
      const moving = !paused && !motion.matches;
      if (moving) releaseInk(time);
      context.save();
      if (behindLetter) context.clip(behindLetter, "evenodd");
      drawLayer(true, time, graphite, moving);
      context.restore();
      drawLayer(false, time, graphite, moving);
      if (moving) {
        [lastTouches, touches] = [touches, lastTouches];
        touches.clear();
      }
    }

    return { resize, draw, clearInk };
  }

  function makeDust(field) {
    const context = field.getContext("2d");
    if (!context) return null;

    let width, height, count;
    let lastPaint = -Infinity;
    let seed = 727;
    function next() {
      seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
      return seed / 4294967296;
    }
    const flecks = Array.from({ length: 24 }, () => [next(), next(), next(), next()]);

    function resize() {
      width = field.clientWidth;
      height = field.clientHeight;
      field.width = width;
      field.height = height;
      count = width < 620 ? 12 : flecks.length;
      context.fillStyle = "#fff";
      lastPaint = -Infinity;
    }

    function draw(time) {
      if (time - lastPaint < 65) return;
      lastPaint = time;
      context.clearRect(0, 0, width, height);
      for (let index = 0; index < count; index++) {
        const [u, v, pace, glow] = flecks[index];
        const x = Math.round((.035 + .93 * u) * width + 10 * Math.sin(time * .00018 + pace * 6.28));
        const y = Math.round((v * height + time * (.0018 + pace * .0038)) % height);
        const edge = Math.min(1, y / 26, (height - y) / 26);
        context.globalAlpha = edge * (.16 + glow * .21) * (.83 + .17 * Math.sin(time * .00095 + v * 8));
        context.fillRect(x, y, index % 5 === 0 ? 2 : 1, index % 5 === 0 ? 2 : 1);
      }
    }

    return { resize, draw };
  }

  function tick(now) {
    frame = requestAnimationFrame(tick);
    if (lastFrame && now - lastFrame < 32) return;
    const delta = lastFrame ? Math.min(100, now - lastFrame) : 0;
    elapsed += delta;
    lastFrame = now;
    const follow = 1 - Math.exp(-delta / 185);
    const [aimX, aimY] = gazeTarget();
    pitch += (aimY - pitch) * follow;
    yaw += (aimX - yaw) * follow;
    if (artVisible) draw();
    if (crawlerVisible) centipede?.draw(elapsed);
    if (dustVisible) dust?.draw(elapsed);
  }

  function playback() {
    cancelAnimationFrame(frame);
    lastFrame = 0;
    const stopped = motion.matches || paused || (!artVisible && !crawlerVisible && !dustVisible) || document.hidden;
    if (!stopped) frame = requestAnimationFrame(tick);
    if (motion.matches) centipede?.clearInk();
    control.hidden = motion.matches;
    control.textContent = paused ? "play art" : "pause art";
    artwork.dataset.motion = stopped ? "still" : "live";
    artState.textContent = paused ? "paused" : artwork.dataset.motion;
  }

  function fitEyePanel() {
    const left = .025, right = .975;
    const top = x => .18 - x * .105;
    const bottom = x => .92 - x * .18;
    eyePanel = new Path2D();
    eyePanel.moveTo(left * width, top(left) * height);
    eyePanel.lineTo(right * width, top(right) * height);
    eyePanel.lineTo(right * width, bottom(right) * height);
    eyePanel.lineTo(left * width, bottom(left) * height);
    eyePanel.closePath();

    eyeMask = new Uint8Array(columns * rows);
    for (let column = 0; column < columns; column++) {
      const x = (column + .5) * cell / width;
      if (x < left || x > right) continue;
      for (let row = 0; row < rows; row++) {
        const y = (row + .5) * rowHeight / height;
        if (y > top(x) && y < bottom(x)) eyeMask[row * columns + column] = 1;
      }
    }
  }

  function resize() {
    const bounds = canvas.getBoundingClientRect();
    width = bounds.width;
    height = bounds.height;
    artCenterX = bounds.left + scrollX + width / 2;
    artCenterY = bounds.top + scrollY + height * .5;
    cell = Math.max(4.4, Math.min(8.8, width / 113));
    rowHeight = cell * 1.36;
    columns = Math.floor(width / cell);
    rows = Math.floor(height / rowHeight);
    depth = new Float32Array(columns * rows);
    intensity = new Uint8Array(columns * rows);
    fitEyePanel();
    const pixelRatio = Math.min(devicePixelRatio || 1, 1.5);
    canvas.width = Math.round(width * pixelRatio);
    canvas.height = Math.round(height * pixelRatio);
    ctx.setTransform(pixelRatio, 0, 0, pixelRatio, 0, 0);
    // Rasterize both sets of characters once per size.
    spriteWidth = Math.ceil(cell * pixelRatio);
    spriteHeight = Math.ceil(rowHeight * pixelRatio);
    sprites.width = spriteWidth * palettes[0].alphabet.length;
    sprites.height = spriteHeight * palettes.length;
    spriteContext.font = cell * 1.57 * pixelRatio + 'px "JetBrains Mono", monospace';
    spriteContext.textBaseline = "middle";
    spriteContext.textAlign = "center";
    palettes.forEach(({ alphabet, tones }, row) => {
      for (let index = 0; index < alphabet.length; index++) {
        spriteContext.fillStyle = `rgba(255,255,255,${tones[index]})`;
        spriteContext.fillText(alphabet[index], (index + .5) * spriteWidth, (row + .5) * spriteHeight);
      }
    });
    draw();
  }

  const copyEye = document.querySelector("#copy-eye");
  const eyeText = document.querySelector("#eye-text");
  setUpCopy(copyEye, document.querySelector("#eye-copy-status"), copyEyeFrame);

  artSwitch.hidden = false;
  for (const button of artButtons) {
    button.addEventListener("click", () => {
      study = button.dataset.study;
      const eye = study === "eye";
      copyEye.hidden = !eye;
      if (!eye) eyeText.hidden = true;
      for (const option of artButtons) option.setAttribute("aria-pressed", String(option === button));
      artName.textContent = eye ? "afterimage / ascii study" : "fold / ascii study";
      artwork.setAttribute("aria-label", eye
        ? "afterimage, a sketch of an eye drawn with ASCII characters"
        : "fold, a procedural ribbon drawn with ASCII characters");
      draw();
      tuneCanvas();
    });
  }

  control.addEventListener("click", () => {
    paused = !paused;
    playback();
  });

  function redrawArt() {
    draw();
    centipede?.draw(elapsed);
    tuneCanvas();
  }

  function tuneCanvas() {
    if (motion.matches || !canvas.animate || !artVisible) return;
    canvas.getAnimations().forEach(animation => animation.cancel());
    canvas.animate([
      { opacity: .58, clipPath: "inset(7% 0 0)", transform: "translateX(-2px)" },
      { opacity: 1, clipPath: "inset(0)", transform: "translateX(0)" }
    ], { duration: 240, easing: "ease-out" });
  }

  studyControl.hidden = false;
  studyControl.addEventListener("click", () => {
    showConstruction = !showConstruction;
    studyControl.setAttribute("aria-pressed", String(showConstruction));
    if (study === "eye") draw();
    centipede?.draw(elapsed);
  });

  new MutationObserver(redrawArt).observe(document.body, {
    attributes: true,
    attributeFilter: ["data-pack"]
  });

  function gazeTarget() {
    if (!pointer) return [0, 0];

    const centerX = artCenterX - scrollX;
    const centerY = artCenterY - scrollY + (study === "eye" ? height * .02 : 0);
    const dx = pointer.x - centerX;
    const dy = pointer.y - centerY;

    if (study === "fold") {
      if (Math.abs(dx) > width / 2 || Math.abs(dy) > height / 2) return [0, 0];
      return [dx / width * .70, -dy / height * .55];
    }

    const scaleToEdge = (delta, before, after) => Math.max(-1, Math.min(1,
      delta / Math.max(96, delta < 0 ? before : after)
    ));
    return [
      .44 * scaleToEdge(dx, centerX, innerWidth - centerX),
      .33 * scaleToEdge(dy, centerY, innerHeight - centerY)
    ];
  }

  function rememberPointer(event) {
    pointer = { x: event.clientX, y: event.clientY };
  }

  function forgetPointer() {
    pointer = undefined;
  }

  window.addEventListener("pointermove", event => {
    if (event.pointerType !== "touch") rememberPointer(event);
  }, { passive: true });
  window.addEventListener("pointerdown", rememberPointer, { passive: true });
  document.documentElement.addEventListener("pointerleave", forgetPointer);
  window.addEventListener("blur", forgetPointer);
  motion.addEventListener("change", playback);
  document.addEventListener("visibilitychange", playback);
  new ResizeObserver(resize).observe(canvas);
  if ("IntersectionObserver" in window) {
    const onScreen = new IntersectionObserver(entries => {
      for (const entry of entries) {
        if (entry.target === canvas) artVisible = entry.isIntersecting;
        else if (entry.target === crawlerCanvas) crawlerVisible = entry.isIntersecting;
        else dustVisible = entry.isIntersecting;
      }
      playback();
    });
    onScreen.observe(canvas);
    if (centipede) onScreen.observe(crawlerCanvas);
    if (dust) onScreen.observe(dustCanvas);
  }
  function resizeCrawler() {
    centipede?.resize();
    centipede?.draw(elapsed);
  }

  function resizeDust() {
    dust?.resize();
    dust?.draw(elapsed);
  }

  if (centipede) new ResizeObserver(resizeCrawler).observe(crawlerCanvas);
  if (dust) new ResizeObserver(resizeDust).observe(dustCanvas);
  document.fonts.ready.then(() => {
    resize();
    resizeCrawler();
  });
  resize();
  resizeCrawler();
  resizeDust();
  playback();
})();
