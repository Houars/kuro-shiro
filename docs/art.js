(() => {
  const canvas = document.querySelector("#fold");
  const ctx = canvas?.getContext("2d");
  if (!ctx) return;

  const control = document.querySelector("#art-motion");
  const artwork = canvas.closest("figure");
  const artName = artwork.querySelector("[data-art-name]");
  const artSwitch = artwork.querySelector(".art-switch");
  const artButtons = [...artSwitch.querySelectorAll("button")];
  const crawlerCanvas = document.querySelector("#centipede");
  const centipede = crawlerCanvas ? makeCentipede(crawlerCanvas) : null;
  let study = "eye";
  const motion = matchMedia("(prefers-reduced-motion: reduce)");
  const alphabet = ".:-=+*#%@";
  const sprites = document.createElement("canvas");
  const spriteContext = sprites.getContext("2d");
  if (!spriteContext) return;
  const tones = Array.from({ length: 9 }, (_, index) => "rgba(255,255,255," + (0.18 + index * .10) + ")");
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
  let pointerX = 0;
  let pointerY = 0;
  let pitch = 0;
  let yaw = 0;
  let elapsed = 0;
  let lastFrame = 0;
  let frame = 0;
  let artVisible = true;
  let crawlerVisible = Boolean(centipede);
  let paused = false;

  function traceEye() {
    const phase = elapsed % 8400;
    const open = Math.max(.08, Math.min(1, Math.abs(phase - 7860) / 145));
    const slant = -.32 + yaw * .1;
    const cos = Math.cos(slant), sin = Math.sin(slant);
    const scale = Math.min(width / 2.22, height / 1.66);
    const irisX = -.14 + yaw * .69 + .021 * Math.sin(elapsed * .0011);
    const irisY = -.035 + pitch * .54 + .012 * Math.sin(elapsed * .00073);
    const pupil = .123 + .009 * Math.sin(elapsed * .0016);

    for (let row = 0; row < rows; row++) {
      const v = ((row + .5) * rowHeight - height * .49) / scale;
      for (let column = 0; column < columns; column++) {
        const u = ((column + .5) * cell - width / 2) / scale;
        const x = u * cos + v * sin;
        const y = v * cos - u * sin;
        if (Math.abs(x) >= 1.08 || Math.abs(y) > .83) continue;

        const arc = Math.pow(Math.max(0, 1 - x * x), .79);
        const grain = dither[(row % 4) * 4 + column % 4] / 16;
        const fleck = .006 * Math.sin(x * 48 + y * 27);
        const taper = .025 * arc * Math.sin(x * 3);
        const upper = taper - open * arc * (.395 + x * .045);
        const lower = taper + open * arc * (.27 - x * .045);
        const above = upper - y;
        const below = y - lower;
        const distance = Math.min(Math.abs(above), Math.abs(below));
        const edge = cell / scale * (.84 + grain * .26);
        let light = 0;

        if (Math.abs(x) < 1 && distance < edge * 1.42) {
          const ridge = Math.abs(above) < Math.abs(below) ? .96 : .78;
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
        const lowerLash = (x - below * (.32 + x * .19)) * 19;
        if (below > .008 && below < arc * (.043 + .018 * Math.cos(x * 64)) &&
            Math.abs(lowerLash - Math.round(lowerLash)) < .15) {
          light = Math.max(light, .23 + grain * .29);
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
            let ink = .56 + fiber + ring + glancingLight + grain * .16;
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

  function draw() {
    if (!columns || !rows) return;
    intensity.fill(0);
    if (study === "eye") traceEye();
    else foldRibbon();

    ctx.clearRect(0, 0, width, height);
    for (let row = 0; row < rows; row++) {
      for (let column = 0; column < columns; column++) {
        const level = intensity[row * columns + column];
        if (!level) continue;
        ctx.drawImage(sprites, (level - 1) * spriteWidth, 0, spriteWidth, spriteHeight,
          column * cell, row * rowHeight, cell, rowHeight);
      }
    }
  }

  function makeCentipede(track) {
    const context = track.getContext("2d");
    if (!context) return null;

    const quarter = Math.PI / 2;
    const body = "@ooooooooooo+:";
    let width, height, size, path, length, straight;

    function resize() {
      const bounds = track.getBoundingClientRect();
      width = bounds.width;
      height = bounds.height;
      size = Math.min(11, Math.max(8, height * .05));
      const dpr = Math.min(devicePixelRatio || 1, 1.5);
      track.width = Math.round(width * dpr);
      track.height = Math.round(height * dpr);
      context.setTransform(dpr, 0, 0, dpr, 0, 0);
      context.font = size + 'px "JetBrains Mono", monospace';
      context.textAlign = "center";
      context.textBaseline = "middle";
      context.fillStyle = "#fff";

      const title = track.parentElement.getBoundingClientRect();
      context.beginPath();
      context.rect(0, 0, width, height);
      context.rect(title.left - bounds.left, title.top - bounds.top, title.width, title.height);
      context.clip("evenodd");

      const left = size * .58, top = size * .66;
      const right = width - left, bottom = height - top;
      const radius = Math.min(19, (right - left) / 4, (bottom - top) / 4);
      straight = right - left - 2 * radius;
      const side = bottom - top - 2 * radius;
      const turn = radius * quarter;

      // Each corner uses a quarter circle. The straight runs never cross the wordmark.
      path = [
        [left + radius, top, straight, 0, 0],
        [right - radius, top + radius, turn, -quarter, radius],
        [right, top + radius, side, quarter, 0],
        [right - radius, bottom - radius, turn, 0, radius],
        [right - radius, bottom, straight, 2 * quarter, 0],
        [left + radius, bottom - radius, turn, quarter, radius],
        [left, bottom - radius, side, 3 * quarter, 0],
        [left + radius, top + radius, turn, 2 * quarter, radius]
      ];
      length = 2 * (straight + side) + 4 * turn;
    }

    function draw(time) {
      if (!length) return;
      context.clearRect(0, 0, width, height);
      const head = straight * .6 + time * (.029 + size * .00175);

      for (let index = body.length - 1; index >= 0; index--) {
        let distance = ((head - index * size * .69) % length + length) % length;
        for (const [x, y, run, start, radius] of path) {
          if (distance >= run) {
            distance -= run;
            continue;
          }

          const angle = radius ? start + distance / radius : start;
          const reach = radius || distance;
          context.save();
          context.translate(x + Math.cos(angle) * reach, y + Math.sin(angle) * reach);
          context.rotate(radius ? angle + quarter : angle);
          context.globalAlpha = index === 0 ? .87 : .67 - index * .02;
          context.fillText(body[index], 0, 0);

          const stride = Math.sin(time * .019 - index * .92);
          context.globalAlpha *= .72;
          if (index === 0) {
            context.fillText("/", size * .63, -size * .30);
            context.fillText("\\", size * .63, size * .30);
          } else if (index < body.length - 2) {
            const step = stride * size * .19;
            context.fillText(stride > 0 ? "/" : "\\", step, -size * .52);
            context.fillText(stride > 0 ? "\\" : "/", -step, size * .52);
          }
          context.restore();
          break;
        }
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
    const follow = 1 - Math.exp(-delta / 235);
    pitch += (pointerY - pitch) * follow;
    yaw += (pointerX - yaw) * follow;
    if (artVisible) draw();
    if (crawlerVisible) centipede?.draw(elapsed);
  }

  function playback() {
    cancelAnimationFrame(frame);
    lastFrame = 0;
    const stopped = motion.matches || paused || (!artVisible && !crawlerVisible) || document.hidden;
    if (!stopped) frame = requestAnimationFrame(tick);
    control.hidden = motion.matches;
    control.textContent = paused ? "play art" : "pause art";
  }

  function resize() {
    const bounds = canvas.getBoundingClientRect();
    width = bounds.width;
    height = bounds.height;
    cell = Math.max(4.4, Math.min(8.8, width / 113));
    rowHeight = cell * 1.36;
    columns = Math.floor(width / cell);
    rows = Math.floor(height / rowHeight);
    depth = new Float32Array(columns * rows);
    intensity = new Uint8Array(columns * rows);
    const pixelRatio = Math.min(devicePixelRatio || 1, 1.5);
    canvas.width = Math.round(width * pixelRatio);
    canvas.height = Math.round(height * pixelRatio);
    ctx.setTransform(pixelRatio, 0, 0, pixelRatio, 0, 0);
    // Rasterize the nine characters once per size instead of typesetting every frame.
    spriteWidth = Math.ceil(cell * pixelRatio);
    spriteHeight = Math.ceil(rowHeight * pixelRatio);
    sprites.width = spriteWidth * alphabet.length;
    sprites.height = spriteHeight;
    spriteContext.font = cell * 1.57 * pixelRatio + 'px "JetBrains Mono", monospace';
    spriteContext.textBaseline = "middle";
    spriteContext.textAlign = "center";
    for (let index = 0; index < alphabet.length; index++) {
      spriteContext.fillStyle = tones[index];
      spriteContext.fillText(alphabet[index], (index + .5) * spriteWidth, spriteHeight / 2);
    }
    draw();
  }

  artSwitch.hidden = false;
  for (const button of artButtons) {
    button.addEventListener("click", () => {
      study = button.dataset.study;
      const eye = study === "eye";
      for (const option of artButtons) option.setAttribute("aria-pressed", String(option === button));
      artName.textContent = eye ? "afterimage / ascii study" : "fold / ascii study";
      artwork.setAttribute("aria-label", eye
        ? "afterimage, a sketch of an eye drawn with ASCII characters"
        : "fold, a procedural ribbon drawn with ASCII characters");
      draw();
      if (!motion.matches && canvas.animate) {
        canvas.getAnimations().forEach(animation => animation.cancel());
        canvas.animate([{ opacity: .26 }, { opacity: 1 }], { duration: 360, easing: "ease-out" });
      }
    });
  }

  control.addEventListener("click", () => {
    paused = !paused;
    playback();
  });
  canvas.addEventListener("pointermove", event => {
    if (event.pointerType !== "mouse") return;
    const bounds = canvas.getBoundingClientRect();
    pointerX = (event.clientX - bounds.left - width / 2) / width * .70;
    pointerY = (event.clientY - bounds.top - height / 2) / height * (study === "eye" ? .55 : -.55);
  });
  canvas.addEventListener("pointerleave", () => {
    pointerX = pointerY = 0;
  });
  motion.addEventListener("change", playback);
  document.addEventListener("visibilitychange", playback);
  new ResizeObserver(resize).observe(canvas);
  if ("IntersectionObserver" in window) {
    const onScreen = new IntersectionObserver(entries => {
      for (const entry of entries) {
        if (entry.target === canvas) artVisible = entry.isIntersecting;
        else crawlerVisible = entry.isIntersecting;
      }
      playback();
    });
    onScreen.observe(canvas);
    if (centipede) onScreen.observe(crawlerCanvas);
  }
  function resizeCrawler() {
    centipede?.resize();
    centipede?.draw(elapsed);
  }

  if (crawlerCanvas) new ResizeObserver(resizeCrawler).observe(crawlerCanvas);
  document.fonts.ready.then(() => {
    resize();
    resizeCrawler();
  });
  resize();
  resizeCrawler();
  playback();
})();
