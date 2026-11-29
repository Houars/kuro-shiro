const motion = matchMedia("(prefers-reduced-motion: reduce)");
const urlParams = new URLSearchParams(location.search);

function setUpDownloadCount() {
  const count = document.querySelector("#download-count");
  const downloads = new Set(["kuro.apk", "shiro.apk", "kuro-noisy.apk", "shiro-noisy.apk"]);
  const endpoint = "https://api.github.com/repos/Houars/kuro-shiro/releases?per_page=100";
  const refreshInterval = 65_000;
  let lastRequest = -Infinity;
  let refreshTimer;

  async function refresh() {
    const now = performance.now();
    if (document.hidden || now - lastRequest < refreshInterval) return;
    lastRequest = now;

    try {
      let total = 0;
      let page = endpoint;
      do {
        const response = await fetch(page, { credentials: "omit", referrerPolicy: "no-referrer" });
        if (!response.ok) return;
        for (const release of await response.json()) {
          for (const asset of release.assets) {
            if (downloads.has(asset.name)) total += asset.download_count;
          }
        }
        page = response.headers.get("Link")?.match(/<([^>]+)>;\s*rel="next"/)?.[1];
      } while (page);
      if (Number.isSafeInteger(total) && total >= 0) count.textContent = total.toLocaleString();
    } catch {
      // Keep the last verified count if the public API cannot be reached.
    }
  }

  document.addEventListener("visibilitychange", refresh);
  for (const link of document.querySelectorAll(".download")) {
    link.addEventListener("click", () => {
      clearTimeout(refreshTimer);
      refreshTimer = setTimeout(refresh, refreshInterval);
    });
  }
  refresh();
}

function setUpCopy(button, status, readText) {
  const fallback = document.getElementById(button.getAttribute("aria-controls"));
  let reset;
  button.hidden = false;

  button.addEventListener("click", async () => {
    const text = readText();
    if (!text) return;
    clearTimeout(reset);
    status.textContent = "";

    try {
      await navigator.clipboard.writeText(text);
      fallback.hidden = true;
      status.textContent = "copied to clipboard";
      button.dataset.copied = "";
      reset = setTimeout(() => delete button.dataset.copied, 1800);
    } catch {
      delete button.dataset.copied;
      if (button.hidden) return;
      fallback.hidden = false;
      fallback.value = text;
      fallback.focus();
      fallback.select();
      status.textContent = "text selected for manual copying";
    }
  });
}

// Ease only deliberate section jumps. Wheel, touch, and keyboard scrolling stay native.
function setUpSectionNavigation() {
  let frame = 0;
  const scrollKeys = new Set(["ArrowUp", "ArrowDown", "PageUp", "PageDown", "Home", "End", " ", "Tab", "Escape"]);

  function openLinkedDetails(target = document.getElementById(location.hash.slice(1))) {
    const details = target?.id === "install" ? target.querySelector("details") : target;
    if (details instanceof HTMLDetailsElement) details.open = true;
  }

  function stop() {
    cancelAnimationFrame(frame);
    frame = 0;
  }

  for (const event of ["wheel", "pointerdown", "touchstart", "hashchange"]) {
    window.addEventListener(event, stop, { passive: true });
  }
  window.addEventListener("hashchange", () => openLinkedDetails());
  openLinkedDetails();
  window.addEventListener("popstate", ({ state }) => {
    stop();
    if (Number.isFinite(state?.sectionScroll)) {
      requestAnimationFrame(() => window.scrollTo({ top: state.sectionScroll, behavior: "instant" }));
    }
  });
  window.addEventListener("keydown", event => {
    if (scrollKeys.has(event.key)) stop();
  });
  motion.addEventListener("change", stop);

  for (const link of document.querySelectorAll('a[href="#top"], a[href="#gallery"], a[href="#install"], a[href="#icon-request"], a[href="#compatibility"], a[href="#home-screen"]')) {
    const hash = link.hash;
    const target = document.getElementById(hash.slice(1));
    if (!target) continue;

    link.addEventListener("click", event => {
      if (event.defaultPrevented || event.button !== 0 ||
          event.altKey || event.ctrlKey || event.metaKey || event.shiftKey) return;

      openLinkedDetails(target);
      if (motion.matches || target.hidden) return;

      event.preventDefault();
      stop();
      const start = scrollY;
      const margin = parseFloat(getComputedStyle(target).scrollMarginTop) || 0;
      const limit = document.scrollingElement.scrollHeight - document.scrollingElement.clientHeight;
      const end = Math.max(0, Math.min(limit, start + target.getBoundingClientRect().top - margin));
      if (location.hash !== hash) {
        history.replaceState({ ...history.state, sectionScroll: start }, "");
        history.pushState({ sectionScroll: end }, "", hash);
      }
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

const packButtons = [...document.querySelectorAll("[data-select-pack]")];
const showcaseFrames = document.querySelectorAll("[data-showcase-pack]");
const editions = new Set(packButtons.map(button => button.dataset.selectPack));
const requestedPack = urlParams.get("pack");
let targetPack = editions.has(requestedPack) ? requestedPack : "kuro";

function applyPack(pack) {
  document.body.dataset.pack = pack;
  for (const option of packButtons) {
    option.setAttribute("aria-pressed", String(option.dataset.selectPack === pack));
  }
  for (const frame of showcaseFrames) {
    frame.hidden = frame.dataset.showcasePack !== pack;
  }
}

applyPack(targetPack);

for (const button of packButtons) {
  button.addEventListener("click", () => {
    const pack = button.dataset.selectPack;
    if (pack === targetPack) return;
    targetPack = pack;
    applyPack(pack);
  });
}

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
const preview = document.querySelector(".specimen-study");
const suggestions = preview.querySelector(".specimens");
const specimenName = document.querySelector("#specimen-name");
const specimenPackage = document.querySelector("#specimen-package");
const featured = preview.querySelector(".featured");
let selectedSpecimen = specimens[0];

function showPreview(name, packageName, icon) {
  featured.style.setProperty("--glyph", iconMask(icon));
  featured.style.setProperty("--grain-tile", iconMask(icon, "noisy"));
  if (specimenName.textContent !== name) specimenName.textContent = name;
  specimenPackage.textContent = packageName;
}

function showSelectedSpecimen() {
  showPreview(selectedSpecimen.getAttribute("aria-label"), selectedSpecimen.dataset.package,
    selectedSpecimen.dataset.icon);
}

for (const specimen of specimens) {
  specimen.addEventListener("click", () => {
    selectedSpecimen = specimen;
    for (const option of specimens) option.setAttribute("aria-pressed", String(option === specimen));
    showSelectedSpecimen();
  });
}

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
const jumpSearch = document.querySelector("#jump-search");
const clearSearch = document.querySelector("#clear-search");
const message = document.querySelector("#gallery-message");
const grid = document.querySelector("#icon-grid");
const more = document.querySelector("#more-icons");
const missingIcon = document.querySelector("#request-missing-icon");
const iconDialog = document.querySelector("#icon-detail");
const iconDialogTitle = document.querySelector("#icon-detail-title");
const iconDialogEdition = document.querySelector("#icon-detail-edition");
const iconDialogPackage = document.querySelector("#icon-detail-package");
const iconDialogTile = iconDialog.querySelector(".tile");
const iconDialogCopy = document.querySelector("#icon-detail-copy");
const iconDialogStatus = document.querySelector("#icon-detail-status");
const pageSize = 36;

search.value = (urlParams.get("q") || "").slice(0, search.maxLength);

function focusSearch() {
  search.focus({ preventScroll: true });
  search.scrollIntoView({ block: "center", behavior: motion.matches ? "instant" : "smooth" });
}

jumpSearch.addEventListener("click", focusSearch);
window.addEventListener("keydown", event => {
  if (event.key !== "/" || search.disabled || iconDialog.open || event.defaultPrevented || event.repeat ||
      event.ctrlKey || event.altKey || event.metaKey ||
      event.target.closest?.("input, textarea, select, [contenteditable]")) return;
  event.preventDefault();
  focusSearch();
});

function galleryLink(query) {
  const link = new URL(location.pathname, location.origin);
  if (query) link.searchParams.set("q", query);
  link.searchParams.set("pack", targetPack);
  link.hash = "gallery";
  return link.href;
}

setUpCopy(document.querySelector("#copy-gallery"), document.querySelector("#gallery-copy-status"),
  () => galleryLink(search.value.trim()));
setUpCopy(document.querySelector("#copy-package"), iconDialogStatus, () => iconDialogPackage.textContent);
setUpCopy(document.querySelector("#copy-icon-link"), iconDialogStatus, () => galleryLink(iconDialogPackage.textContent));

function inspectIcon(app) {
  iconDialogTitle.textContent = app.label;
  iconDialogEdition.textContent = targetPack.replace("-", " ");
  iconDialogPackage.textContent = app.packageName;
  iconDialogTile.style.setProperty("--glyph", iconMask(app.icon));
  iconDialogTile.style.setProperty("--grain-tile", iconMask(app.icon, "noisy"));
  iconDialogCopy.hidden = true;
  iconDialogStatus.textContent = "";
  for (const button of iconDialog.querySelectorAll("[data-copied]")) delete button.dataset.copied;
  iconDialog.showModal();
}

iconDialog.addEventListener("click", event => {
  if (event.target === iconDialog) iconDialog.close();
});

const requestPanel = document.querySelector("#icon-request");
const requestForm = document.querySelector("#icon-request-form");
const requestName = document.querySelector("#request-name");
const requestReference = document.querySelector("#request-reference");
let suggestedName = "";

requestPanel.hidden = false;
document.querySelector("#request-link").href = "#icon-request";

function suggestApp(name) {
  if (!requestName.value || requestName.value === suggestedName) {
    requestName.value = name;
    suggestedName = name;
  }
  requestPanel.open = true;
}

missingIcon.addEventListener("click", () => suggestApp(search.value.trim()));

requestForm.addEventListener("submit", event => {
  const name = requestName.value.trim();
  if (!name) {
    event.preventDefault();
    requestName.value = "";
    requestName.reportValidity();
    return;
  }

  const reference = requestReference.value.trim();
  const isLink = /^https?:\/\//i.test(reference);
  requestForm.elements.namedItem("title").value = "missing icon — " + name;
  requestForm.elements.namedItem("body").value = [
    "**app name**", name,
    "**store link**", isLink ? reference : "",
    "**android package name (if known)**", isLink ? "" : reference
  ].join("\n\n").trimEnd();
});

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

function iconMask(icon, folder = "icons") {
  const url = new URL("assets/" + folder + "/" + icon + ".webp", document.baseURI);
  return 'url("' + url.href + '")';
}

function showGlyph(glyph) {
  glyph.style.setProperty("--glyph", iconMask(glyph.dataset.icon));
  glyph.parentElement.style.setProperty("--grain-tile", iconMask(glyph.dataset.icon, "noisy"));
}

function normalize(text) {
  return text.normalize("NFKD").replace(/\p{M}/gu, "").toLowerCase();
}

async function startGallery() {
  const openingHash = location.hash;
  const openingTarget = openingHash || (search.value ? "#gallery" : "");
  message.textContent = "loading icons…";

  try {
    const response = await fetch("assets/catalog.json");
    if (!response.ok) {
      throw new Error("catalog unavailable");
    }

    const catalog = await response.json();
    const apps = catalog.map(([label, packageName, icon]) => ({
      label,
      packageName,
      icon,
      search: normalize(label + " " + packageName)
    }));
    const packages = new Map(apps.map(app => [normalize(app.packageName), app]));
    let results = apps;
    let shown = 0;

    function addPage(moveFocus = false) {
      const next = results.slice(shown, shown + pageSize);
      const fragment = document.createDocumentFragment();
      const glyphs = [];

      for (const app of next) {
        const item = document.createElement("li");
        const button = document.createElement("button");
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
        button.type = "button";
        button.className = "icon-result";
        button.setAttribute("aria-haspopup", "dialog");
        button.append(tile, label);
        button.addEventListener("click", () => inspectIcon(app));
        item.append(button);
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
        firstNewItem.firstElementChild.focus();
      }
    }

    function filter() {
      const query = search.value.trim();
      const normalized = normalize(query);
      const terms = normalized.split(/\s+/).filter(Boolean);
      const exact = packages.get(normalized);
      results = exact ? [exact] : apps.filter(app => terms.every(term => app.search.includes(term)));
      clearSearch.hidden = !search.value;
      preview.hidden = results.length === 0;
      missingIcon.hidden = results.length > 0;
      suggestions.hidden = terms.length > 0;
      if (!terms.length) showSelectedSpecimen();
      else if (results[0]) showPreview(results[0].label, results[0].packageName, results[0].icon);

      shown = 0;
      lazyGlyphs?.disconnect();
      grid.replaceChildren();
      addPage();
    }

    function resetSearch() {
      search.value = "";
      search.focus({ preventScroll: true });
      filter();
    }

    search.addEventListener("input", filter);
    search.addEventListener("keydown", event => {
      if (event.key === "Escape" && search.value) {
        event.preventDefault();
        resetSearch();
      }
    });
    clearSearch.addEventListener("click", resetSearch);
    more.addEventListener("click", () => addPage(true));
    search.disabled = false;
    jumpSearch.hidden = false;
    filter();
    setUpCompatibility(apps, () => targetPack);

    // Settle deep links after the gallery has taken its final initial height.
    if (location.hash === "#compatibility") {
      const compatibility = document.querySelector("#compatibility");
      compatibility.open = true;
      compatibility.focus({ preventScroll: true });
      compatibility.scrollIntoView();
    } else if (location.hash === openingHash && ["#gallery", "#install", "#icon-request", "#home-screen"].includes(openingTarget)) {
      document.querySelector(openingTarget).scrollIntoView();
    }
  } catch {
    message.textContent = "the gallery couldn't load. try refreshing.";
  }
}

setUpSectionNavigation();
startGallery();
setUpDownloadCount();
