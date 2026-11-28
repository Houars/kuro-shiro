const packButtons = [...document.querySelectorAll("[data-select-pack]")];
const packName = document.querySelector("[data-pack-name]");

for (const button of packButtons) {
  button.addEventListener("click", () => {
    const pack = button.dataset.selectPack;
    document.body.dataset.pack = pack;
    packName.textContent = pack;

    for (const option of packButtons) {
      option.setAttribute("aria-pressed", String(option.dataset.selectPack === pack));
    }
  });
}

const specimens = [...document.querySelectorAll(".specimen")];
const specimenName = document.querySelector("#specimen-name");
const featured = document.querySelector(".featured");
const motion = window.matchMedia("(prefers-reduced-motion: reduce)");
let featuredReveal;

for (const specimen of specimens) {
  specimen.addEventListener("click", () => {
    if (specimen.getAttribute("aria-pressed") === "true") {
      return;
    }

    for (const option of specimens) {
      option.setAttribute("aria-pressed", String(option === specimen));
    }
    featured?.style.setProperty("--glyph", specimen.style.getPropertyValue("--glyph"));
    specimenName.textContent = specimen.getAttribute("aria-label");

    featuredReveal?.cancel();
    if (!motion.matches && featured?.animate) {
      featuredReveal = featured.animate([
        { clipPath: "inset(10% 0 10% 0)", opacity: 0.75, transform: "translateY(5px) scale(.985)" },
        { clipPath: "inset(0)", opacity: 1, transform: "none" }
      ], { duration: 320, easing: "cubic-bezier(.2,.65,.3,1)" });
    }
  });
}

const fishTrigger = document.querySelector(".fish-trigger");
const fish = document.querySelector("#fish");
fishTrigger.hidden = false;

fishTrigger.addEventListener("click", () => {
  fish.hidden = !fish.hidden;
  fishTrigger.setAttribute("aria-expanded", String(!fish.hidden));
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
  } catch {
    message.textContent = "the gallery couldn't load. try refreshing.";
  }
}

startGallery();
