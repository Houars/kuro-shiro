(() => {
  const canvas = document.querySelector("#fold");
  const ctx = canvas?.getContext("2d");
  if (!ctx) return;

  const control = document.querySelector("#art-motion");
  const motion = matchMedia("(prefers-reduced-motion: reduce)");
  const alphabet = ".:-=+*#%@";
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
  let pointerX = 0;
  let pointerY = 0;
  let pitch = 0;
  let yaw = 0;
  let elapsed = 0;
  let lastFrame = 0;
  let frame = 0;
  let visible = true;
  let paused = false;

  function draw() {
    if (!columns || !rows) return;
    const angle = elapsed * .00016;
    const ax = .56 + .16 * Math.sin(angle) + pitch;
    const ay = -.30 + .25 * Math.sin(angle * .74) + yaw;
    const az = -.22 + .25 * Math.sin(angle * .57);
    const cx = Math.cos(ax), sx = Math.sin(ax);
    const cy = Math.cos(ay), sy = Math.sin(ay);
    const cz = Math.cos(az), sz = Math.sin(az);
    const scale = Math.min(width / 3.35, height / 3.10);
    depth.fill(-Infinity);
    intensity.fill(0);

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

    ctx.clearRect(0, 0, width, height);
    let previous = 0;
    for (let row = 0; row < rows; row++) {
      for (let column = 0; column < columns; column++) {
        const level = intensity[row * columns + column];
        if (!level) continue;
        if (level !== previous) {
          ctx.fillStyle = tones[level - 1];
          previous = level;
        }
        ctx.fillText(alphabet[level - 1], (column + .5) * cell, (row + .5) * rowHeight);
      }
    }
  }

  function tick(now) {
    frame = requestAnimationFrame(tick);
    if (lastFrame && now - lastFrame < 66) return;
    elapsed += lastFrame ? Math.min(100, now - lastFrame) : 0;
    lastFrame = now;
    pitch += (pointerY - pitch) * .16;
    yaw += (pointerX - yaw) * .16;
    draw();
  }

  function playback() {
    cancelAnimationFrame(frame);
    lastFrame = 0;
    const stopped = motion.matches || paused || !visible || document.hidden;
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
    ctx.font = cell * 1.57 + 'px "JetBrains Mono", monospace';
    ctx.textBaseline = "middle";
    ctx.textAlign = "center";
    draw();
  }

  control.addEventListener("click", () => {
    paused = !paused;
    playback();
  });
  canvas.addEventListener("pointermove", event => {
    if (event.pointerType !== "mouse") return;
    const bounds = canvas.getBoundingClientRect();
    pointerX = (event.clientX - bounds.left - width / 2) / width * .70;
    pointerY = (event.clientY - bounds.top - height / 2) / height * -.55;
  });
  canvas.addEventListener("pointerleave", () => {
    pointerX = pointerY = 0;
  });
  motion.addEventListener("change", playback);
  document.addEventListener("visibilitychange", playback);
  new ResizeObserver(resize).observe(canvas);
  if ("IntersectionObserver" in window) {
    new IntersectionObserver(([entry]) => {
      visible = entry.isIntersecting;
      playback();
    }).observe(canvas);
  }
  document.fonts.ready.then(draw);
  resize();
  playback();
})();
