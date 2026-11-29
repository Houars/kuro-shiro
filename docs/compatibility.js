function setUpCompatibility(apps, selectedPack) {
  const panel = document.querySelector("#compatibility");
  const form = document.querySelector("#compatibility-form");
  const list = document.querySelector("#app-list");
  const results = document.querySelector("#compatibility-results");
  const message = document.querySelector("#compatibility-message");
  const repository = "https://github.com/Houars/kuro-shiro";
  const packages = new Map(apps.map(app => [normalize(app.packageName), app]));
  const names = new Map();
  const storeVariants = new Map();
  for (const app of apps) {
    const label = normalize(app.label);
    if (!names.has(label)) names.set(label, []);
    names.get(label).push(app);
    const baseName = label.match(/^(.+) \((?:galaxy store|google play|f-droid)\)$/)?.[1];
    if (baseName) {
      if (!storeVariants.has(baseName)) storeVariants.set(baseName, []);
      storeVariants.get(baseName).push(app);
    }
  }
  let requests;
  let attempt = 0;

  function packageFrom(value) {
    try {
      const url = new URL(value);
      if (url.hostname === "play.google.com") value = url.searchParams.get("id") || "";
      else if (url.hostname === "f-droid.org") value = url.pathname.match(/\/packages\/([^/]+)/)?.[1] || "";
      else if (url.hostname === "galaxystore.samsung.com") value = url.pathname.match(/^\/detail\/([^/]+)\/?$/)?.[1] || "";
    } catch {
      // The checker also accepts package names without a store link.
    }
    return /^[a-z_]\w*(\.[a-z_]\w*)+$/i.test(value) ? value : "";
  }

  async function getRequests() {
    const issues = [];
    let page = "https://api.github.com/repos/Houars/kuro-shiro/issues?state=all&per_page=100";
    while (page) {
      const response = await fetch(page, { credentials: "omit", referrerPolicy: "no-referrer" });
      if (!response.ok) throw new Error("request status unavailable");
      for (const issue of await response.json()) {
        const match = /^missing icon\s*[—–:-]\s*(.+)$/i.exec(issue.title);
        if (!match || issue.pull_request || !/^https:\/\/github\.com\/houars\/kuro-shiro\/issues\/\d+$/i.test(issue.html_url)) continue;
        const body = issue.body || "";
        const appId = body.match(/\*\*android package name[^*]*\*\*\s*([a-z][\w.]+)/i)?.[1] || "";
        const links = body.match(/https?:\/\/[^\s)>]+/gi) || [];
        issues.push({ ...issue, label: normalize(match[1].trim()),
          packageId: normalize(packageFrom(appId) || links.map(packageFrom).find(Boolean) || "") });
      }
      page = response.headers.get("Link")?.match(/<([^>]+)>;\s*rel="next"/)?.[1];
    }
    return issues.sort((a, b) => Number(b.state === "open") - Number(a.state === "open"));
  }

  function requestLink(value, packageId) {
    const url = new URL(repository + "/issues/new");
    const storeUrl = /^https?:\/\//i.test(value) ? value : "";
    url.search = new URLSearchParams({
      template: "missing-icon.md",
      title: "missing icon — " + (packageId || value),
      body: ["**app name**", packageId || value, "**store link**", storeUrl,
        "**android package name (if known)**", packageId].join("\n\n")
    });
    return url.href;
  }

  function row(value, status, action, href) {
    const item = document.createElement("li");
    const label = document.createElement("strong");
    const state = document.createElement("span");
    const link = document.createElement("a");
    label.textContent = value;
    state.className = "technical";
    state.textContent = status;
    link.textContent = action;
    link.href = href;
    item.append(label, state, link);
    return item;
  }

  form.addEventListener("submit", async event => {
    event.preventDefault();
    const now = ++attempt;
    const lines = [...new Set(list.value.split(/\r?\n/).map(value => value.trim()).filter(Boolean))];
    if (!lines.length) {
      list.value = "";
      list.reportValidity();
      return;
    }
    const lookup = lines.map(value => {
      const packageId = packageFrom(value);
      const key = normalize(packageId || value);
      const app = packages.get(key);
      return { value, key, packageId, matches: app ? [app] : names.get(key) ?? storeVariants.get(key) ?? [] };
    });
    results.replaceChildren();
    let issues = [];
    let statusUnavailable = false;
    if (lookup.some(entry => !entry.matches.length)) {
      message.textContent = "checking github requests…";
      try {
        requests ??= getRequests();
        issues = await requests;
      } catch {
        requests = undefined;
        statusUnavailable = true;
      }
    }
    if (attempt !== now) return;
    message.textContent = statusUnavailable ? "github request status temporarily unavailable." : "";

    for (const { value, key, packageId, matches } of lookup) {
      if (matches.length) {
        const query = matches.length === 1 ? matches[0].packageName : value;
        const params = new URLSearchParams({ q: query, pack: selectedPack() });
        const variants = matches.length > 1 ? " · " + matches.length + " variants" : "";
        results.append(row(value, "available in all four editions" + variants,
          variants ? "view icons" : "view icon", "?" + params + "#gallery"));
        continue;
      }
      const issue = issues.find(item => item.label === key || item.packageId === key);
      results.append(issue
        ? row(value, issue.state === "open" ? "requested" : "request closed", "view issue", issue.html_url)
        : row(value, "missing from the catalog", "request on github", requestLink(value, packageId)));
    }
  });
  panel.hidden = false;
  for (const link of document.querySelectorAll("[data-compatibility-link]")) link.hidden = false;
}
