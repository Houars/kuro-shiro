const motion = matchMedia("(prefers-reduced-motion: reduce)");

// Ease only deliberate section jumps. Wheel, touch, and keyboard scrolling stay native.
function setUpSectionNavigation() {
  let frame = 0;
  const scrollKeys = new Set(["ArrowUp", "ArrowDown", "PageUp", "PageDown", "Home", "End", " ", "Tab", "Escape"]);

  function stop() {
    cancelAnimationFrame(frame);
    frame = 0;
  }

  for (const event of ["wheel", "pointerdown", "touchstart", "popstate", "hashchange"]) {
    window.addEventListener(event, stop, { passive: true });
  }
  window.addEventListener("keydown", event => {
    if (scrollKeys.has(event.key)) stop();
  });
  motion.addEventListener("change", stop);

  for (const link of document.querySelectorAll('a[href="#top"], a[href="#gallery"], a[href="#install"]')) {
    const hash = link.hash;
    const target = document.getElementById(hash.slice(1));
    if (!target) continue;

    link.addEventListener("click", event => {
      if (motion.matches || event.defaultPrevented || event.button !== 0 ||
          event.altKey || event.ctrlKey || event.metaKey || event.shiftKey) return;

      event.preventDefault();
      stop();
      if (location.hash !== hash) history.pushState(null, "", hash);

      const start = scrollY;
      const margin = parseFloat(getComputedStyle(target).scrollMarginTop) || 0;
      const limit = document.scrollingElement.scrollHeight - document.scrollingElement.clientHeight;
      const end = Math.max(0, Math.min(limit, start + target.getBoundingClientRect().top - margin));
      const distance = end - start;
      target.focus({ preventScroll: true });
      if (Math.abs(distance) < 1) return;

      const duration = Math.min(880, 370 + Math.sqrt(Math.abs(distance)) * 9);
      let begin;
      function move(now) {
        begin ??= now;
        const progress = Math.min(1, (now - begin) / duration);
        const eased = progress * progress * (3 - 2 * progress);
        window.scrollTo({ top: start + distance * eased, behavior: "instant" });
        frame = progress < 1 ? requestAnimationFrame(move) : 0;
      }
      frame = requestAnimationFrame(move);
    });
  }
}

setUpSectionNavigation();

const packButtons = [...document.querySelectorAll("[data-select-pack]")];
const themeColor = document.querySelector('meta[name="theme-color"]');
let targetPack = document.body.dataset.pack;
let themeTransition;

function applyPack(pack) {
  document.body.dataset.pack = pack;
  document.documentElement.style.colorScheme = pack === "kuro" ? "dark" : "light";
  themeColor.content = pack === "kuro" ? "#000000" : "#ffffff";
  for (const option of packButtons) {
    option.setAttribute("aria-pressed", String(option.dataset.selectPack === pack));
  }
}

for (const button of packButtons) {
  button.addEventListener("click", () => {
    const pack = button.dataset.selectPack;
    if (pack === targetPack) return;
    targetPack = pack;
    themeTransition?.skipTransition();
    if (!motion.matches && document.startViewTransition) {
      themeTransition = document.startViewTransition(() => applyPack(targetPack));
    } else {
      applyPack(pack);
    }
  });
}

const alphabet = ".:+*#%@";
const scrambleLetters = "._/-+*#";

function resolveCharacters(nodes) {
  if (motion.matches) return;
  const labels = nodes.map(node => node.textContent);
  for (let step = 0; step < 6; step++) {
    setTimeout(() => {
      nodes.forEach((node, index) => {
        node.textContent = [...labels[index]].map((char, column) =>
          motion.matches || column <= step - 1 ? char : scrambleLetters[(column * 3 + step * 5) % scrambleLetters.length]
        ).join("");
      });
    }, step * 42);
  }
}

resolveCharacters([...document.querySelectorAll("[data-scramble]")]);

if ("IntersectionObserver" in window && !motion.matches) {
  const arrivals = new IntersectionObserver(entries => {
    for (const entry of entries) {
      if (!entry.isIntersecting) continue;
      entry.target.classList.add("arriving");
      arrivals.unobserve(entry.target);
    }
  }, { threshold: .18 });
  for (const item of document.querySelectorAll("[data-reveal]")) arrivals.observe(item);
}

const specimens = [...document.querySelectorAll(".specimen")];
const specimenName = document.querySelector("#specimen-name");
const featured = document.querySelector(".featured");
const asciiIcon = document.querySelector("#ascii-icon");
const sample = document.createElement("canvas");
const sampleContext = sample.getContext("2d", { willReadFrequently: true });
sample.width = 30;
sample.height = 17;
let iconRevision = 0;

async function studyIcon(mask, animate) {
  const revision = ++iconRevision;
  if (!sampleContext) return;
  const image = new Image();
  image.src = mask.slice(5, -2);

  try {
    await image.decode();
  } catch {
    if (revision === iconRevision) asciiIcon.textContent = "";
    return;
  }

  if (revision !== iconRevision) return;
  const { width, height } = sample;
  const stretch = 1.67;
  const scale = Math.min((width - 2) / image.width, (height - 1) * stretch / image.height);
  const w = image.width * scale;
  const h = image.height * scale / stretch;

  // The released artwork is an alpha mask. Sample it without adding a matte.
  sampleContext.clearRect(0, 0, width, height);
  sampleContext.drawImage(image, (width - w) / 2, (height - h) / 2, w, h);
  const rgba = sampleContext.getImageData(0, 0, width, height).data;
  const characters = Array.from({ length: width * height }, (_, i) => {
    const coverage = rgba[4 * i + 3];
    const threshold = (i % 3) * 8;
    return coverage < 22 + threshold ? " " : alphabet[Math.min(6, Math.floor(coverage / 38))];
  });

  function print(progress) {
    const lines = [];
    for (let row = 0; row < height; row++) {
      let line = "";
      for (let column = 0; column < width; column++) {
        const char = characters[row * width + column];
        const delay = (column + row * .55) / (width + height * .55);
        line += char === " " || delay <= progress ? char :
          scrambleLetters[(column * 11 + row * 7 + Math.floor(progress * 22)) % scrambleLetters.length];
      }
      lines.push(line);
    }
    asciiIcon.textContent = lines.join("\n");
  }

  if (!animate || motion.matches) {
    print(1);
    return;
  }

  const start = performance.now();
  function reveal(now) {
    if (revision !== iconRevision) return;
    const progress = motion.matches ? 1 : Math.min((now - start) / 310, 1);
    print(progress);
    if (progress < 1) requestAnimationFrame(reveal);
  }
  requestAnimationFrame(reveal);
}

function selectSpecimen(specimen, animate = true) {
  for (const option of specimens) option.setAttribute("aria-pressed", String(option === specimen));
  const mask = specimen.style.getPropertyValue("--glyph").trim();
  featured.style.setProperty("--glyph", mask);
  specimenName.textContent = specimen.getAttribute("aria-label");
  studyIcon(mask, animate);
}

for (const specimen of specimens) {
  specimen.addEventListener("click", () => selectSpecimen(specimen));
}
selectSpecimen(specimens[0], false);

const fishTrigger = document.querySelector(".fish-trigger");
const fish = document.querySelector("#fish");
const fishSwim = document.querySelector("#fish-swim code");
let fishReversed = false;
let swim;

fishTrigger.hidden = false;
fishTrigger.addEventListener("click", () => {
  fish.hidden = !fish.hidden;
  fishTrigger.setAttribute("aria-expanded", String(!fish.hidden));
});

document.querySelector("#fish-swim").addEventListener("click", () => {
  fishReversed = !fishReversed;
  fishSwim.textContent = fishReversed ? "<*)))><" : "><(((*>";
  swim?.cancel();
  if (!motion.matches && fishSwim.animate) {
    swim = fishSwim.animate([
      { transform: "translateX(0)" },
      { transform: "translate(" + (fishReversed ? "-1.5rem" : "1.5rem") + ", -.24rem)" },
      { transform: "translateX(0)" }
    ], { duration: 420, easing: "ease-in-out" });
  }
});


const search = document.querySelector("#icon-search");
const message = document.querySelector("#gallery-message");
const grid = document.querySelector("#icon-grid");
const more = document.querySelector("#more-icons");
const pageSize = 36;

const lazyGlyphs = "IntersectionObserver" in window
  ? new IntersectionObserver((entries, observer) => {
      for (const entry of entries) {
        if (entry.isIntersecting) {
          showGlyph(entry.target);
          observer.unobserve(entry.target);
        }
      }
    }, { rootMargin: "170px" })
  : null;

function showGlyph(glyph) {
  const url = new URL("assets/icons/" + glyph.dataset.icon + ".webp", document.baseURI);
  glyph.style.setProperty("--glyph", 'url("' + url.href + '")');
}

function normalize(text) {
  return text.normalize("NFKD").replace(/\p{M}/gu, "").toLowerCase();
}

async function startGallery() {
  const openAtInstall = location.hash === "#install";
  message.textContent = "loading icons…";

  try {
    const response = await fetch("assets/catalog.json");
    if (!response.ok) {
      throw new Error("catalog unavailable");
    }

    const catalog = await response.json();
    const apps = catalog.map(([label, packageName, icon]) => ({
      label,
      icon,
      search: normalize(label + " " + packageName)
    }));
    let results = apps;
    let shown = 0;

    function addPage(moveFocus = false) {
      const next = results.slice(shown, shown + pageSize);
      const fragment = document.createDocumentFragment();
      const glyphs = [];

      for (const app of next) {
        const item = document.createElement("li");
        const tile = document.createElement("span");
        const glyph = document.createElement("span");
        const label = document.createElement("span");

        tile.className = "tile";
        tile.setAttribute("aria-hidden", "true");
        glyph.className = "glyph";
        glyph.dataset.icon = app.icon;
        label.className = "icon-label";
        label.textContent = app.label;
        tile.append(glyph);
        item.append(tile, label);
        fragment.append(item);
        glyphs.push(glyph);
      }

      const firstNewItem = fragment.firstElementChild;
      grid.append(fragment);

      for (const glyph of glyphs) {
        if (lazyGlyphs) {
          lazyGlyphs.observe(glyph);
        } else {
          showGlyph(glyph);
        }
      }

      shown += next.length;
      message.textContent = shown
        ? "showing " + shown + (shown === 1 ? " icon" : " icons")
        : "no icons found.";
      more.hidden = shown === results.length;

      if (moveFocus && firstNewItem) {
        firstNewItem.tabIndex = -1;
        firstNewItem.focus();
      }
    }

    function filter() {
      const terms = normalize(search.value.trim()).split(/\s+/).filter(Boolean);
      results = apps.filter(app => terms.every(term => app.search.includes(term)));
      shown = 0;
      lazyGlyphs?.disconnect();
      grid.replaceChildren();
      addPage();
    }

    search.addEventListener("input", filter);
    search.addEventListener("keydown", event => {
      if (event.key === "Escape" && search.value) {
        event.preventDefault();
        search.value = "";
        filter();
      }
    });
    more.addEventListener("click", () => addPage(true));
    search.disabled = false;
    filter();

    // The gallery adds height above the install section after the initial fragment jump.
    if (openAtInstall && location.hash === "#install") {
      document.querySelector("#install").scrollIntoView();
    }
  } catch {
    message.textContent = "the gallery couldn't load. try refreshing.";
  }
}

startGallery();
