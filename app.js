/* ============================================================
   Dark Empire Source Code Extracter — Core Application Logic
   ============================================================ */
(function () {
  const CFG = window.DARK_EMPIRE_CONFIG;
  const I18N = window.DARK_EMPIRE_I18N;
  const STORAGE_HISTORY = "dark_empire_history_v2";
  const STORAGE_THEME = "dark_empire_theme_v2";
  const STORAGE_LANG = "dark_empire_lang_v2";

  const AI_PROMPTS = [
    {
      id: "redesign",
      title: "Modern Portfolio Redesign",
      desc: "Turn the extracted HTML into a cleaner, modern, responsive dark portfolio layout.",
      prompt: "Analyze this extracted frontend HTML. Redesign it into a modern, ultra-clean, mobile-responsive single-file HTML/CSS portfolio website with improved typography, spacing, smooth animations, and accessible contrast. Keep the layout structure inspired by the original but make it original and production-ready."
    },
    {
      id: "react",
      title: "Convert HTML to React + Tailwind",
      desc: "Refactor static markup into reusable React functional components with Tailwind CSS.",
      prompt: "Convert the following extracted HTML structure into clean, modular React functional components styled with Tailwind CSS. Split logical sections (Header, Hero, Features, Cards, Footer) into separate reusable components and preserve responsiveness."
    },
    {
      id: "explain",
      title: "Explain Code for Students",
      desc: "Get a beginner-friendly breakdown of the layout, sections, CSS, and key tags.",
      prompt: "Explain this extracted website HTML clearly for a beginner web development student. Break down the semantic sections, navigation structure, responsive techniques, linked assets, and 3 best practices worth learning from this page."
    },
    {
      id: "mobile",
      title: "Fix Mobile Responsiveness",
      desc: "Upgrade spacing, grids, typography, and menus so the page shines on phones.",
      prompt: "Review this HTML layout for mobile usability issues (overflow, cramped text, broken grids, small tap targets). Return an improved version with responsive Flexbox/Grid layouts and clean mobile navigation."
    },
    {
      id: "security",
      title: "Frontend Security Audit",
      desc: "Inspect exposed APIs, inline scripts, headers, and potential privacy/security risks.",
      prompt: "Perform an educational frontend security review on this extracted HTML. Highlight any exposed API endpoints, third-party scripts, inline event handlers, or missing security best practices, and explain step-by-step how a developer should harden this website (backend env vars, CSP, CORS, rate limiting)."
    }
  ];

  const state = {
    lang: CFG.defaultLanguage || "en",
    theme: CFG.defaultTheme || "black-red",
    deep: true,
    wrap: true,
    highlight: true,
    activeTab: "source",
    assetFilter: "all",
    jsonMode: "summary",
    latestHtml: "",
    latestBaseUrl: "",
    latestData: null,
    apis: [],
    cssAssets: [],
    jsAssets: [],
    logos: [],
    socials: [],
    loadingTimer: null,
    selectedPromptId: "redesign",
    tallPreview: false
  };

  // Three.js scene refs so theme switches recolor 3D background dynamically
  const bg3d = {
    renderer: null,
    scene: null,
    camera: null,
    wireMat: null,
    torusMat: null,
    partMat: null
  };

  const el = {};
  function cacheEls() {
    [
      "apiBase", "targetUrl", "deepToggleBtn", "deepDot", "deepText",
      "runBtn", "runBtnText", "toggleSettingsBtn", "settingsPanel", "resetApiBtn",
      "apiStatusLabel", "statusBar", "loadingBanner", "loadingStepText",
      "errorBanner", "errorText", "historyRow", "historyChips", "clearHistoryBtn",
      "kpiStatus", "kpiTime", "kpiSize", "kpiApis", "kpiAssets", "kpiMedia",
      "techHintsRow", "techHintsContainer",
      "tabApiBadge", "tabAssetBadge", "tabMediaBadge",
      "sourceOutput", "splitCodeOutput", "codeSearchInput", "codeMatchCount", "codeLinesMeta",
      "beautifyBtn", "wrapToggleBtn", "highlightToggleBtn",
      "previewFrame", "splitPreviewFrame", "fullscreenFrame", "previewUrlLabel",
      "reloadPreviewBtn", "fullscreenBtn", "fullscreenModal", "closeFullscreenBtn",
      "apiList", "apiFilterInput", "copyAllApisBtn",
      "assetList", "assetSearchInput",
      "logosContainer", "socialsContainer", "logoCountLabel", "socialCountLabel",
      "metaOutput", "copyCodeBtn", "downloadHtmlBtn", "downloadZipBtn", "downloadJsonBtn", "copyJsonBtn",
      "themeDropBtn", "themeDropMenu", "currentThemeSwatch", "currentThemeLabel", "langDropBtn", "langDropMenu", "currentLangLabel", "brandLogoImg", "faviconLink", "appleIconLink", "tallPreviewBtn", "openOriginalLink", "aiPromptGrid", "selectedPromptText", "copyPromptCodeBtn", "copyPromptOnlyBtn",
      "secExposedList", "quickTargetsContainer", "toast", "heroTagline", "footerQuoteText"
    ].forEach((id) => { el[id] = document.getElementById(id); });
  }

  function t(key) {
    const dict = I18N[state.lang] || I18N.en;
    return dict[key] || I18N.en[key] || key;
  }

  function escapeHtml(str) {
    return String(str ?? "")
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;");
  }

  function escapeAttr(str) {
    return escapeHtml(str).replace(/'/g, "&#39;");
  }

  function brandify(text) {
    return escapeHtml(text).replace(/\b(Dark Empire|DARK EMPIRE|Empire|EMPIRE)\b/g, '<span class="empire-brand-token">$1</span>');
  }

  let toastTimer = null;
  function showToast(msg) {
    el.toast.textContent = msg;
    el.toast.classList.remove("hidden");
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => el.toast.classList.add("hidden"), 2500);
  }

  async function copyText(text, label = "Copied to clipboard") {
    if (!text) {
      showToast("Nothing to copy yet");
      return;
    }
    try {
      await navigator.clipboard.writeText(text);
      showToast(label);
    } catch {
      const ta = document.createElement("textarea");
      ta.value = text;
      ta.style.position = "fixed";
      ta.style.opacity = "0";
      document.body.appendChild(ta);
      ta.select();
      try {
        document.execCommand("copy");
        showToast(label);
      } catch {
        showToast("Clipboard blocked");
      }
      ta.remove();
    }
  }

  function normalizeUrl(raw) {
    const trimmed = String(raw || "").trim();
    if (!trimmed) return "";
    return /^https?:\/\//i.test(trimmed) ? trimmed : `https://${trimmed}`;
  }

  function getDomainSlug(urlStr) {
    try {
      return new URL(urlStr).hostname.replace(/[^a-z0-9.-]/gi, "_");
    } catch {
      return "extracted-site";
    }
  }

  /* ------------------ 3D Background (Three.js) ------------------ */
  function init3DBackground() {
    const canvas = document.getElementById("bg3d");
    if (!canvas || !window.THREE) return;
    try {
      const THREE = window.THREE;
      const renderer = new THREE.WebGLRenderer({ canvas, alpha: true, antialias: true });
      renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
      renderer.setSize(window.innerWidth, window.innerHeight);

      const scene = new THREE.Scene();
      const camera = new THREE.PerspectiveCamera(60, window.innerWidth / window.innerHeight, 0.1, 100);
      camera.position.z = 9;

      const styles = getComputedStyle(document.documentElement);
      const c1 = new THREE.Color(styles.getPropertyValue("--accent").trim() || "#ff2442");
      const c2 = new THREE.Color(styles.getPropertyValue("--empire-color").trim() || "#ffd166");

      const icoGeo = new THREE.IcosahedronGeometry(3.2, 1);
      const wireMat = new THREE.MeshBasicMaterial({ color: c1, wireframe: true, transparent: true, opacity: 0.22 });
      const ico = new THREE.Mesh(icoGeo, wireMat);
      ico.position.set(3.2, 0.4, -2);
      scene.add(ico);

      const torusGeo = new THREE.TorusGeometry(2.1, 0.08, 12, 60);
      const torusMat = new THREE.MeshBasicMaterial({ color: c2, wireframe: true, transparent: true, opacity: 0.24 });
      const torus = new THREE.Mesh(torusGeo, torusMat);
      torus.position.set(-4.2, -1.2, -3);
      scene.add(torus);

      const count = 180;
      const pos = new Float32Array(count * 3);
      for (let i = 0; i < count; i++) {
        pos[i * 3] = (Math.random() - 0.5) * 26;
        pos[i * 3 + 1] = (Math.random() - 0.5) * 18;
        pos[i * 3 + 2] = (Math.random() - 0.5) * 14 - 3;
      }
      const pGeo = new THREE.BufferGeometry();
      pGeo.setAttribute("position", new THREE.BufferAttribute(pos, 3));
      const partMat = new THREE.PointsMaterial({ color: c1, size: 0.08, transparent: true, opacity: 0.65 });
      const particles = new THREE.Points(pGeo, partMat);
      scene.add(particles);

      bg3d.renderer = renderer;
      bg3d.scene = scene;
      bg3d.camera = camera;
      bg3d.wireMat = wireMat;
      bg3d.torusMat = torusMat;
      bg3d.partMat = partMat;

      let mx = 0, my = 0;
      window.addEventListener("mousemove", (e) => {
        mx = (e.clientX / window.innerWidth - 0.5) * 1.4;
        my = (e.clientY / window.innerHeight - 0.5) * 0.9;
      });
      window.addEventListener("resize", () => {
        camera.aspect = window.innerWidth / window.innerHeight;
        camera.updateProjectionMatrix();
        renderer.setSize(window.innerWidth, window.innerHeight);
      });

      function animate() {
        requestAnimationFrame(animate);
        ico.rotation.y += 0.0028;
        ico.rotation.x += 0.0014;
        torus.rotation.x += 0.004;
        torus.rotation.y -= 0.002;
        particles.rotation.y += 0.0007;
        camera.position.x += (mx - camera.position.x) * 0.03;
        camera.position.y += (-my - camera.position.y) * 0.03;
        camera.lookAt(0, 0, 0);
        renderer.render(scene, camera);
      }
      animate();
    } catch {
      // Fallback gracefully if WebGL is disabled
    }
  }

  function update3DColors() {
    if (!bg3d.wireMat || !window.THREE) return;
    const styles = getComputedStyle(document.documentElement);
    const c1 = new window.THREE.Color(styles.getPropertyValue("--accent").trim() || "#ff2442");
    const c2 = new window.THREE.Color(styles.getPropertyValue("--empire-color").trim() || "#ffd166");
    bg3d.wireMat.color.copy(c1);
    bg3d.torusMat.color.copy(c2);
    bg3d.partMat.color.copy(c1);
  }

  /* ------------------ Themes & Languages ------------------ */
  function applyTheme(themeId) {
    state.theme = themeId;
    document.documentElement.setAttribute("data-theme", themeId);
    document.querySelectorAll(".theme-option").forEach((btn) => {
      const isAct = btn.dataset.theme === themeId;
      btn.classList.toggle("active", isAct);
      if (isAct && el.currentThemeLabel && el.currentThemeSwatch) {
        el.currentThemeLabel.textContent = btn.dataset.label || "Themes";
        el.currentThemeSwatch.style.background = btn.dataset.swatch;
      }
    });
    try { localStorage.setItem(STORAGE_THEME, themeId); } catch {}
    setTimeout(update3DColors, 30);
  }

  function applyLanguage(lang) {
    state.lang = I18N[lang] ? lang : "en";
    const dict = I18N[state.lang];
    document.documentElement.dir = dict.dir || "ltr";
    document.body.classList.toggle("rtl-mode", dict.dir === "rtl");
    document.querySelectorAll(".lang-option").forEach((btn) => {
      const isAct = btn.dataset.lang === state.lang;
      btn.classList.toggle("active", isAct);
      if (isAct && el.currentLangLabel) {
        el.currentLangLabel.textContent = btn.dataset.label || "English";
      }
    });

    document.querySelectorAll("[data-i18n]").forEach((node) => {
      const key = node.getAttribute("data-i18n");
      if (dict[key]) {
        const val = dict[key];
        if (val.includes("Empire") || val.includes("EMPIRE")) {
          node.innerHTML = brandify(val);
        } else {
          node.textContent = val;
        }
      }
    });
    document.querySelectorAll("[data-i18n-placeholder]").forEach((node) => {
      const key = node.getAttribute("data-i18n-placeholder");
      if (dict[key]) node.setAttribute("placeholder", dict[key]);
    });

    el.deepText.textContent = state.deep ? t("deepOn") : t("deepOff");
    el.wrapToggleBtn.textContent = state.wrap ? t("wrapOn") : t("wrapOff");
    el.highlightToggleBtn.textContent = state.highlight ? t("highlightOn") : t("highlightOff");
    if (!state.latestData) {
      el.statusBar.textContent = t("readyStatus");
    }
    try { localStorage.setItem(STORAGE_LANG, state.lang); } catch {}
  }

  /* ------------------ HTML Highlight & Beautify ------------------ */
  function highlightHtmlCode(code) {
    let safe = escapeHtml(code);
    safe = safe.replace(/(&lt;!--[\s\S]*?--&gt;)/g, '<span class="tok-com">$1</span>');
    safe = safe.replace(/(&lt;\/?)([a-zA-Z0-9:-]+)([\s\S]*?)(\/?&gt;)/g, (m, open, tag, attrs, close) => {
      const coloredAttrs = attrs.replace(/([a-zA-Z0-9:_-]+)(\s*=\s*)(&quot;[^&]*&quot;|&#39;[^']*&#39;)/g,
        '<span class="tok-attr">$1</span><span class="tok-punc">$2</span><span class="tok-str">$3</span>');
      return `<span class="tok-punc">${open}</span><span class="tok-tag">${tag}</span>${coloredAttrs}<span class="tok-punc">${close}</span>`;
    });
    return safe;
  }

  function beautifyHtml(html) {
    const voidTags = new Set(["area","base","br","col","embed","hr","img","input","link","meta","param","source","track","wbr"]);
    const tokens = html.replace(/>\s+</g, "><").split(/(<[^>]+>)/g).filter((s) => s.trim().length > 0);
    let indent = 0;
    const out = [];
    for (const token of tokens) {
      if (token.startsWith("</")) {
        indent = Math.max(0, indent - 1);
        out.push("  ".repeat(indent) + token);
      } else if (token.startsWith("<") && !token.startsWith("<!") && !token.endsWith("/>")) {
        const tagMatch = token.match(/^<([a-zA-Z0-9-]+)/);
        const tagName = tagMatch ? tagMatch[1].toLowerCase() : "";
        out.push("  ".repeat(indent) + token);
        if (tagName && !voidTags.has(tagName)) indent++;
      } else {
        out.push("  ".repeat(indent) + token.trim());
      }
    }
    return out.join("\n");
  }

  /* ------------------ Renderers ------------------ */
  function renderSourceCode() {
    const code = state.latestHtml;
    if (!code) {
      el.sourceOutput.textContent = '// Enter a target website URL above and click "Extract Code".';
      el.splitCodeOutput.textContent = '// Extracted source code will appear here in Split View.';
      el.codeLinesMeta.textContent = "0 lines";
      el.codeMatchCount.textContent = "";
      return;
    }

    const lines = code.split(/\r?\n/).length;
    el.codeLinesMeta.textContent = `${lines.toLocaleString()} lines`;
    el.sourceOutput.className = `code-viewer ${state.wrap ? "code-wrap" : "code-nowrap"}`;
    el.splitCodeOutput.textContent = code;

    const query = el.codeSearchInput.value.trim();
    if (query) {
      let count = 0, idx = 0;
      const lowerC = code.toLowerCase(), lowerQ = query.toLowerCase();
      while ((idx = lowerC.indexOf(lowerQ, idx)) !== -1) {
        count++;
        idx += lowerQ.length;
      }
      el.codeMatchCount.textContent = `${count} match${count === 1 ? "" : "es"}`;
      const escQ = query.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
      el.sourceOutput.innerHTML = escapeHtml(code).replace(
        new RegExp(`(${escQ})`, "gi"),
        '<mark style="background:#f59e0b;color:#111;border-radius:2px;padding:0 2px;">$1</mark>'
      );
      return;
    }

    el.codeMatchCount.textContent = "";
    if (state.highlight && code.length <= 160000) {
      el.sourceOutput.innerHTML = highlightHtmlCode(code);
    } else {
      el.sourceOutput.textContent = code;
    }
  }

  function buildPreviewDoc(html, baseUrl) {
    const cleanHtml = String(html || "")
      .replace(/<script\b[^>]*>[\s\S]*?<\/script>/gi, "")
      .replace(/<script\b[^>]*\/>/gi, "");
    const baseTag = baseUrl ? `<base href="${escapeAttr(baseUrl)}">` : "";
    const scrollFix = `<style id="de-scroll-fix">html, body { height: auto !important; min-height: 100% !important; overflow-y: auto !important; overflow-x: auto !important; } body { display: block !important; opacity: 1 !important; visibility: visible !important; }</style>`;
    return /<head[^>]*>/i.test(cleanHtml)
      ? cleanHtml.replace(/<head([^>]*)>/i, `<head$1>${baseTag}${scrollFix}`)
      : `${baseTag}${scrollFix}${cleanHtml}`;
  }

  function renderPreview() {
    const doc = buildPreviewDoc(state.latestHtml, state.latestBaseUrl);
    el.previewFrame.srcdoc = doc;
    el.splitPreviewFrame.srcdoc = doc;
    el.fullscreenFrame.srcdoc = doc;
    el.previewUrlLabel.textContent = state.latestBaseUrl || "No preview loaded";
    if (el.openOriginalLink && state.latestBaseUrl) {
      el.openOriginalLink.href = state.latestBaseUrl;
    }
  }

  function renderApis() {
    const filter = el.apiFilterInput.value.trim().toLowerCase();
    const list = state.apis.filter((u) => String(u).toLowerCase().includes(filter));
    if (!list.length) {
      el.apiList.innerHTML = `<li style="padding:20px;text-align:center;color:var(--muted);font-size:0.84rem;">${state.apis.length ? "No matching APIs." : "No API endpoints detected yet."}</li>`;
      return;
    }
    el.apiList.innerHTML = list.map((u) => `
      <li style="padding:10px 14px;border-bottom:1px solid var(--border);display:flex;justify-content:space-between;align-items:center;gap:10px;">
        <a href="${escapeAttr(u)}" target="_blank" rel="noopener noreferrer" style="color:var(--accent-2);font-family:'JetBrains Mono',monospace;font-size:0.78rem;word-break:break-all;text-decoration:none;">${escapeHtml(u)}</a>
        <button type="button" class="tab-btn copy-item-btn" data-copy="${escapeAttr(u)}">Copy</button>
      </li>
    `).join("");
  }

  function renderAssets() {
    const q = el.assetSearchInput.value.trim().toLowerCase();
    const rows = [];
    if (state.assetFilter === "all" || state.assetFilter === "css") state.cssAssets.forEach((url) => rows.push({ type: "CSS", url }));
    if (state.assetFilter === "all" || state.assetFilter === "js") state.jsAssets.forEach((url) => rows.push({ type: "JS", url }));
    const filtered = rows.filter((r) => r.url.toLowerCase().includes(q));
    if (!filtered.length) {
      el.assetList.innerHTML = `<li style="padding:20px;text-align:center;color:var(--muted);font-size:0.84rem;">No CSS/JS assets found.</li>`;
      return;
    }
    el.assetList.innerHTML = filtered.map((item) => `
      <li style="padding:10px 14px;border-bottom:1px solid var(--border);display:flex;justify-content:space-between;align-items:center;gap:10px;">
        <div style="display:flex;align-items:center;gap:8px;min-width:0;">
          <span style="padding:2px 7px;font-size:0.68rem;font-family:'JetBrains Mono',monospace;font-weight:700;background:var(--bg-card);border:1px solid var(--accent);color:var(--accent);">${item.type}</span>
          <a href="${escapeAttr(item.url)}" target="_blank" rel="noopener noreferrer" style="color:var(--text);font-family:'JetBrains Mono',monospace;font-size:0.77rem;word-break:break-all;text-decoration:none;">${escapeHtml(item.url)}</a>
        </div>
        <button type="button" class="tab-btn copy-item-btn" data-copy="${escapeAttr(item.url)}">Copy</button>
      </li>
    `).join("");
  }

  function renderMedia() {
    el.logoCountLabel.textContent = String(state.logos.length);
    el.socialCountLabel.textContent = String(state.socials.length);

    el.logosContainer.innerHTML = state.logos.length
      ? state.logos.map((l) => `
        <div class="empire-subcard" style="padding:10px;display:flex;flex-direction:column;gap:8px;">
          <div style="display:flex;justify-content:space-between;align-items:center;">
            <span style="font-size:0.68rem;font-family:'JetBrains Mono',monospace;color:var(--empire-color);text-transform:uppercase;">${escapeHtml(l.type || "icon")}</span>
            <button type="button" class="tab-btn copy-item-btn" style="padding:3px 8px;font-size:0.68rem;" data-copy="${escapeAttr(l.url)}">Copy</button>
          </div>
          <div style="height:56px;background:rgba(255,255,255,0.06);display:flex;align-items:center;justify-content:center;padding:6px;">
            <img src="${escapeAttr(l.url)}" alt="${escapeAttr(l.type || "logo")}" style="max-height:42px;max-width:100%;object-fit:contain;" onerror="this.style.display='none';this.nextElementSibling.style.display='block';" />
            <span style="display:none;font-size:0.7rem;color:var(--muted);">Preview N/A</span>
          </div>
          <a href="${escapeAttr(l.url)}" target="_blank" rel="noopener noreferrer" style="font-size:0.68rem;color:var(--accent-2);overflow:hidden;text-overflow:ellipsis;white-space:nowrap;">${escapeHtml(l.url)}</a>
        </div>
      `).join("")
      : `<p style="grid-column:1/-1;text-align:center;color:var(--muted);padding:18px;font-size:0.84rem;">No logos detected yet.</p>`;

    el.socialsContainer.innerHTML = state.socials.length
      ? state.socials.map((s) => `
        <li style="padding:10px 14px;border-bottom:1px solid var(--border);display:flex;justify-content:space-between;align-items:center;gap:10px;">
          <div style="display:flex;align-items:center;gap:8px;min-width:0;">
            <span style="padding:2px 8px;font-size:0.7rem;font-family:'JetBrains Mono',monospace;background:var(--bg-card);border:1px solid var(--border);color:var(--empire-color);">${escapeHtml(s.platform || "Social")}</span>
            <a href="${escapeAttr(s.url)}" target="_blank" rel="noopener noreferrer" style="font-family:'JetBrains Mono',monospace;font-size:0.76rem;color:var(--text);word-break:break-all;text-decoration:none;">${escapeHtml(s.url)}</a>
          </div>
          <button type="button" class="tab-btn copy-item-btn" data-copy="${escapeAttr(s.url)}">Copy</button>
        </li>
      `).join("")
      : `<li style="padding:20px;text-align:center;color:var(--muted);font-size:0.84rem;">No social links detected yet.</li>`;
  }

  function renderSecurityReport() {
    const html = state.latestHtml || "";
    const isHttps = /^https:\/\//i.test(state.latestBaseUrl || el.targetUrl.value);
    const hasForm = /<form\b/i.test(html);
    const inlineScripts = (html.match(/<script\b[^>]*>/gi) || []).length;
    const exposedComments = (html.match(/<!--[\s\S]*?-->/g) || []).length;

    const items = [
      { label: "Transport Protocol", val: isHttps ? "HTTPS (Encrypted)" : "HTTP (Not Encrypted)", ok: isHttps },
      { label: "Exposed API Endpoints", val: `${state.apis.length} found`, ok: state.apis.length === 0 },
      { label: "External CSS / JS Assets", val: `${state.cssAssets.length} CSS / ${state.jsAssets.length} JS`, ok: true },
      { label: "Script Tags in HTML", val: `${inlineScripts} tags`, ok: inlineScripts < 10 },
      { label: "HTML Comments Visible", val: `${exposedComments} comments`, ok: exposedComments === 0 },
      { label: "Interactive Forms Found", val: hasForm ? "Yes (validate server-side!)" : "None", ok: !hasForm }
    ];

    el.secExposedList.innerHTML = items.map((i) => `
      <div class="empire-subcard" style="padding:12px;display:flex;justify-content:space-between;align-items:center;gap:8px;">
        <span style="font-size:0.8rem;color:var(--muted);">${escapeHtml(i.label)}</span>
        <span style="font-size:0.78rem;font-family:'JetBrains Mono',monospace;font-weight:700;color:${i.ok ? "var(--success)" : "var(--warn)"};">${escapeHtml(i.val)}</span>
      </div>
    `).join("");
  }

  function renderAiPrompts() {
    el.aiPromptGrid.innerHTML = AI_PROMPTS.map((p) => {
      const active = p.id === state.selectedPromptId;
      return `
        <button type="button" data-prompt-id="${p.id}" class="ai-prompt-card empire-subcard" style="text-align:left;padding:12px;cursor:pointer;border-color:${active ? "var(--accent)" : "var(--border)"};box-shadow:${active ? "0 0 14px var(--glow)" : "none"};">
          <div style="font-weight:700;font-size:0.84rem;color:${active ? "var(--empire-color)" : "var(--text)"};">${escapeHtml(p.title)}</div>
          <div style="font-size:0.74rem;color:var(--muted);margin-top:4px;line-height:1.4;">${escapeHtml(p.desc)}</div>
        </button>
      `;
    }).join("");
    const activeObj = AI_PROMPTS.find((p) => p.id === state.selectedPromptId) || AI_PROMPTS[0];
    el.selectedPromptText.textContent = activeObj.prompt;
  }

  function renderMeta() {
    if (!state.latestData) {
      el.metaOutput.textContent = "// Metadata & JSON summary will appear here after extraction.";
      return;
    }
    if (state.jsonMode === "raw") {
      el.metaOutput.textContent = JSON.stringify(state.latestData, null, 2);
    } else {
      const d = state.latestData;
      el.metaOutput.textContent = JSON.stringify({
        target: d.target || null,
        meta: d.meta || null,
        tech_hints: d.tech_hints || [],
        stats: d.stats || null,
        branding: d.branding || null
      }, null, 2);
    }
  }

  /* ------------------ History ------------------ */
  function loadHistory() {
    try { return JSON.parse(localStorage.getItem(STORAGE_HISTORY) || "[]"); } catch { return []; }
  }
  function saveHistory(url, statusCode) {
    try {
      const next = [{ url, statusCode }, ...loadHistory().filter((i) => i.url !== url)].slice(0, CFG.maxHistoryItems || 6);
      localStorage.setItem(STORAGE_HISTORY, JSON.stringify(next));
    } catch {}
    renderHistory();
  }
  function renderHistory() {
    const list = loadHistory();
    el.historyRow.classList.toggle("hidden", !list.length);
    el.historyChips.innerHTML = list.map((item) => `
      <button type="button" class="tab-btn history-chip" style="padding:4px 10px;font-size:0.72rem;" data-url="${escapeAttr(item.url)}">
        ${escapeHtml(getDomainSlug(item.url))} <span style="color:var(--success);margin-left:4px;">${escapeHtml(item.statusCode)}</span>
      </button>
    `).join("");
  }

  function switchTab(tab) {
    state.activeTab = tab;
    document.querySelectorAll("[data-tab]").forEach((b) => b.classList.toggle("active", b.dataset.tab === tab));
    document.querySelectorAll(".tab-panel").forEach((p) => p.classList.toggle("hidden", p.id !== `tab-${tab}`));
  }

  /* ------------------ API Call ------------------ */
  async function runInspection() {
    const apiBase = el.apiBase.value.trim();
    const targetUrl = normalizeUrl(el.targetUrl.value);
    el.targetUrl.value = targetUrl;
    if (!apiBase || !targetUrl) {
      showToast("Enter both API URL and target URL");
      return;
    }

    el.errorBanner.classList.add("hidden");
    el.loadingBanner.classList.remove("hidden");
    el.runBtn.disabled = true;
    el.runBtnText.textContent = t("scanningBtn");
    el.apiStatusLabel.textContent = t("apiScanning");

    const steps = [
      "Establishing Dark Empire sensor link...",
      `Extracting frontend markup from ${getDomainSlug(targetUrl)}...`,
      "Mapping APIs, CSS, JS, logos & social nodes...",
      "Rendering live preview & security audit..."
    ];
    let step = 0;
    el.loadingStepText.textContent = steps[0];
    clearInterval(state.loadingTimer);
    state.loadingTimer = setInterval(() => {
      step = (step + 1) % steps.length;
      el.loadingStepText.textContent = steps[step];
    }, 1200);

    try {
      const sep = apiBase.includes("?") ? "&" : "?";
      const url = `${apiBase}${sep}url=${encodeURIComponent(targetUrl)}&mode=full&deep=${encodeURIComponent(String(state.deep))}`;
      const res = await fetch(url);
      const ctype = res.headers.get("content-type") || "";
      const data = ctype.includes("application/json") ? await res.json() : { success: false, error: await res.text() };

      if (!res.ok || !data.success) {
        throw new Error(data.error || `HTTP ${res.status}`);
      }

      state.latestData = data;
      state.latestHtml = data.source_code || "";
      state.latestBaseUrl = (data.target && data.target.final_url) || targetUrl;
      state.apis = (data.web_apis && Array.isArray(data.web_apis.list)) ? data.web_apis.list : [];
      state.cssAssets = (data.assets && Array.isArray(data.assets.stylesheets)) ? data.assets.stylesheets : [];
      state.jsAssets = (data.assets && Array.isArray(data.assets.scripts)) ? data.assets.scripts : [];
      state.logos = (data.logos && Array.isArray(data.logos.list)) ? data.logos.list : [];
      state.socials = (data.social_links && Array.isArray(data.social_links.list)) ? data.social_links.list : [];

      const statusCode = (data.target && data.target.status_code) || 200;
      const ms = data.target && data.target.response_time_ms ? `${data.target.response_time_ms} ms` : "—";
      const kb = state.latestHtml ? `${(new Blob([state.latestHtml]).size / 1024).toFixed(1)} KB` : "0 KB";
      const assetCount = state.cssAssets.length + state.jsAssets.length;
      const mediaCount = state.logos.length + state.socials.length;

      el.kpiStatus.textContent = `HTTP ${statusCode}`;
      el.kpiStatus.style.color = statusCode >= 200 && statusCode < 400 ? "var(--success)" : "var(--danger)";
      el.kpiTime.textContent = ms;
      el.kpiSize.textContent = kb;
      el.kpiApis.textContent = String(state.apis.length);
      el.kpiAssets.textContent = String(assetCount);
      el.kpiMedia.textContent = String(mediaCount);

      el.tabApiBadge.textContent = String(state.apis.length);
      el.tabAssetBadge.textContent = String(assetCount);
      el.tabMediaBadge.textContent = String(mediaCount);

      const hints = Array.isArray(data.tech_hints) ? data.tech_hints : [];
      el.techHintsRow.classList.toggle("hidden", !hints.length);
      el.techHintsContainer.innerHTML = hints.map((h) => `
        <span style="padding:3px 10px;font-size:0.72rem;font-family:'JetBrains Mono',monospace;background:var(--bg-card);border:1px solid var(--accent);color:var(--empire-color);">${escapeHtml(h)}</span>
      `).join("");

      renderSourceCode();
      renderPreview();
      renderApis();
      renderAssets();
      renderMedia();
      renderSecurityReport();
      renderMeta();
      saveHistory(state.latestBaseUrl, statusCode);

      el.apiStatusLabel.textContent = t("apiReady");
      el.statusBar.textContent = `Done: ${state.latestBaseUrl} • ${ms} • ${kb}`;
      showToast(`Extracted ${kb} successfully`);
    } catch (err) {
      el.errorText.textContent = err.message || "Request failed";
      el.errorBanner.classList.remove("hidden");
      el.kpiStatus.textContent = "ERR";
      el.kpiStatus.style.color = "var(--danger)";
      el.apiStatusLabel.textContent = t("apiError");
      el.statusBar.textContent = `Error: ${err.message}`;
    } finally {
      clearInterval(state.loadingTimer);
      el.loadingBanner.classList.add("hidden");
      el.runBtn.disabled = false;
      el.runBtnText.textContent = t("extractBtn");
    }
  }

  function downloadFile(content, filename, mime) {
    if (!content) { showToast("Extract a website first"); return; }
    const blob = new Blob([content], { type: mime });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = filename;
    document.body.appendChild(a);
    a.click();
    a.remove();
    URL.revokeObjectURL(url);
    showToast(`Saved ${filename}`);
  }

  async function downloadZipBundle() {
    if (!state.latestHtml || !state.latestData) {
      showToast("Extract a website first");
      return;
    }
    if (!window.JSZip) {
      downloadFile(state.latestHtml, `${getDomainSlug(state.latestBaseUrl)}-source.html`, "text/html;charset=utf-8");
      return;
    }
    const zip = new window.JSZip();
    const slug = getDomainSlug(state.latestBaseUrl);
    zip.file("index.html", state.latestHtml);
    zip.file("apis.txt", state.apis.join("\n") || "No APIs detected.");
    zip.file("assets.txt", [
      "=== STYLESHEETS ===",
      ...state.cssAssets,
      "",
      "=== SCRIPTS ===",
      ...state.jsAssets
    ].join("\n"));
    zip.file("metadata.json", JSON.stringify(state.latestData, null, 2));
    zip.file("README.txt", [
      "Dark Empire Source Code Extracter",
      CFG.tagline,
      "",
      `Source URL: ${state.latestBaseUrl}`,
      "Extracted for educational AI redesign & frontend security learning.",
      "",
      CFG.footerQuote
    ].join("\n"));
    const blob = await zip.generateAsync({ type: "blob" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `${slug}-dark-empire-bundle.zip`;
    document.body.appendChild(a);
    a.click();
    a.remove();
    URL.revokeObjectURL(url);
    showToast(`Saved ${slug}-dark-empire-bundle.zip`);
  }

  /* ------------------ Init ------------------ */
  function init() {
    cacheEls();
    el.apiBase.value = CFG.apiEndpoint;
    if (CFG.logoUrl) {
      if (el.brandLogoImg) el.brandLogoImg.src = CFG.logoUrl;
      if (el.faviconLink) el.faviconLink.href = CFG.logoUrl;
      if (el.appleIconLink) el.appleIconLink.href = CFG.logoUrl;
    }
    el.heroTagline.innerHTML = brandify(CFG.tagline);
    el.footerQuoteText.innerHTML = brandify(CFG.footerQuote);

    el.quickTargetsContainer.innerHTML = (CFG.quickTargets || []).map((q) => `
      <button type="button" class="tab-btn quick-target" style="padding:4px 10px;font-size:0.72rem;" data-url="${escapeAttr(q.url)}">${escapeHtml(q.label)}</button>
    `).join("");

    // Restore theme & language
    let savedTheme = CFG.defaultTheme;
    let savedLang = CFG.defaultLanguage;
    try {
      savedTheme = localStorage.getItem(STORAGE_THEME) || CFG.defaultTheme;
      savedLang = localStorage.getItem(STORAGE_LANG) || CFG.defaultLanguage;
    } catch {}

    applyTheme(savedTheme);
    applyLanguage(savedLang);
    renderAiPrompts();
    renderSecurityReport();
    renderHistory();
    init3DBackground();

    // Events
    function closeAllDrops() {
      if (el.themeDropMenu) el.themeDropMenu.classList.add("hidden");
      if (el.langDropMenu) el.langDropMenu.classList.add("hidden");
      if (el.themeDropBtn) el.themeDropBtn.setAttribute("aria-expanded", "false");
      if (el.langDropBtn) el.langDropBtn.setAttribute("aria-expanded", "false");
    }
    el.themeDropBtn.addEventListener("click", (e) => {
      e.stopPropagation();
      const willOpen = el.themeDropMenu.classList.contains("hidden");
      closeAllDrops();
      if (willOpen) {
        el.themeDropMenu.classList.remove("hidden");
        el.themeDropBtn.setAttribute("aria-expanded", "true");
      }
    });
    el.langDropBtn.addEventListener("click", (e) => {
      e.stopPropagation();
      const willOpen = el.langDropMenu.classList.contains("hidden");
      closeAllDrops();
      if (willOpen) {
        el.langDropMenu.classList.remove("hidden");
        el.langDropBtn.setAttribute("aria-expanded", "true");
      }
    });
    document.querySelectorAll(".theme-option").forEach((b) => {
      b.addEventListener("click", () => {
        applyTheme(b.dataset.theme);
        closeAllDrops();
        showToast(`Theme: ${b.dataset.label}`);
      });
    });
    document.querySelectorAll(".lang-option").forEach((b) => {
      b.addEventListener("click", () => {
        applyLanguage(b.dataset.lang);
        closeAllDrops();
        showToast(`Language: ${b.dataset.label}`);
      });
    });
    document.addEventListener("click", closeAllDrops);
    el.tallPreviewBtn.addEventListener("click", () => {
      state.tallPreview = !state.tallPreview;
      el.previewFrame.style.height = state.tallPreview ? "1200px" : "700px";
      el.tallPreviewBtn.textContent = state.tallPreview ? "Normal: 700px" : "Tall: 1200px";
    });
        if (el.toggleSettingsBtn && el.settingsPanel) {
      el.toggleSettingsBtn.addEventListener("click", () => el.settingsPanel.classList.toggle("hidden"));
        }
     
    el.resetApiBtn.addEventListener("click", () => { el.apiBase.value = CFG.apiEndpoint; showToast("API endpoint reset"); });
    el.deepToggleBtn.addEventListener("click", () => {
      state.deep = !state.deep;
      el.deepText.textContent = state.deep ? t("deepOn") : t("deepOff");
      el.deepDot.style.background = state.deep ? "var(--accent-2)" : "var(--muted)";
    });
    el.runBtn.addEventListener("click", runInspection);
    el.targetUrl.addEventListener("keydown", (e) => { if (e.key === "Enter" || (e.ctrlKey && e.key === "Enter")) runInspection(); });

    el.quickTargetsContainer.addEventListener("click", (e) => {
      const btn = e.target.closest(".quick-target");
      if (btn) { el.targetUrl.value = btn.dataset.url; runInspection(); }
    });
    el.historyChips.addEventListener("click", (e) => {
      const chip = e.target.closest(".history-chip");
      if (chip) { el.targetUrl.value = chip.dataset.url; runInspection(); }
    });
    el.clearHistoryBtn.addEventListener("click", () => {
      try { localStorage.removeItem(STORAGE_HISTORY); } catch {}
      renderHistory();
      showToast("History cleared");
    });

    document.querySelectorAll("[data-tab]").forEach((btn) => btn.addEventListener("click", () => switchTab(btn.dataset.tab)));

    el.codeSearchInput.addEventListener("input", renderSourceCode);
    el.beautifyBtn.addEventListener("click", () => {
      if (!state.latestHtml) { showToast("Extract a site first"); return; }
      state.latestHtml = beautifyHtml(state.latestHtml);
      renderSourceCode();
      showToast("HTML beautified");
    });
    el.wrapToggleBtn.addEventListener("click", () => {
      state.wrap = !state.wrap;
      el.wrapToggleBtn.textContent = state.wrap ? t("wrapOn") : t("wrapOff");
      renderSourceCode();
    });
    el.highlightToggleBtn.addEventListener("click", () => {
      state.highlight = !state.highlight;
      el.highlightToggleBtn.textContent = state.highlight ? t("highlightOn") : t("highlightOff");
      renderSourceCode();
    });

    document.querySelectorAll(".vp-btn").forEach((b) => {
      b.addEventListener("click", () => {
        document.querySelectorAll(".vp-btn").forEach((x) => x.classList.remove("active"));
        b.classList.add("active");
        el.previewFrame.style.width = b.dataset.vp;
      });
    });
    el.reloadPreviewBtn.addEventListener("click", () => { if (state.latestHtml) { renderPreview(); showToast("Preview reloaded"); } });
    el.fullscreenBtn.addEventListener("click", () => el.fullscreenModal.classList.remove("hidden"));
    el.closeFullscreenBtn.addEventListener("click", () => el.fullscreenModal.classList.add("hidden"));

    el.aiPromptGrid.addEventListener("click", (e) => {
      const card = e.target.closest(".ai-prompt-card");
      if (!card) return;
      state.selectedPromptId = card.dataset.promptId;
      renderAiPrompts();
    });
    el.copyPromptOnlyBtn.addEventListener("click", () => copyText(el.selectedPromptText.textContent, "AI Prompt copied"));
    el.copyPromptCodeBtn.addEventListener("click", () => {
      if (!state.latestHtml) { showToast("Extract a website first"); return; }
      const combined = `${el.selectedPromptText.textContent}\n\nTarget URL: ${state.latestBaseUrl}\n\n\`\`\`html\n${state.latestHtml}\n\`\`\``;
      copyText(combined, "AI Prompt + HTML Code copied!");
    });

    el.apiFilterInput.addEventListener("input", renderApis);
    el.copyAllApisBtn.addEventListener("click", () => copyText(state.apis.join("\n"), `Copied ${state.apis.length} APIs`));

    document.querySelectorAll(".asset-filter-btn").forEach((b) => {
      b.addEventListener("click", () => {
        state.assetFilter = b.dataset.assetFilter;
        document.querySelectorAll(".asset-filter-btn").forEach((x) => x.classList.toggle("active", x.dataset.assetFilter === state.assetFilter));
        renderAssets();
      });
    });
    el.assetSearchInput.addEventListener("input", renderAssets);

    document.querySelectorAll(".json-mode-btn").forEach((b) => {
      b.addEventListener("click", () => {
        state.jsonMode = b.dataset.jsonMode;
        document.querySelectorAll(".json-mode-btn").forEach((x) => x.classList.toggle("active", x.dataset.jsonMode === state.jsonMode));
        renderMeta();
      });
    });

    el.copyCodeBtn.addEventListener("click", () => copyText(state.latestHtml, "HTML source copied"));
    el.copyJsonBtn.addEventListener("click", () => copyText(el.metaOutput.textContent, "JSON copied"));
    el.downloadHtmlBtn.addEventListener("click", () => downloadFile(state.latestHtml, `${getDomainSlug(state.latestBaseUrl)}-source.html`, "text/html;charset=utf-8"));
    el.downloadZipBtn.addEventListener("click", downloadZipBundle);
    el.downloadJsonBtn.addEventListener("click", () => {
      if (!state.latestData) { showToast("Extract a site first"); return; }
      downloadFile(JSON.stringify(state.latestData, null, 2), `${getDomainSlug(state.latestBaseUrl)}-inspect.json`, "application/json;charset=utf-8");
    });

    document.addEventListener("click", (e) => {
      const copyBtn = e.target.closest(".copy-item-btn");
      if (copyBtn && copyBtn.dataset.copy) copyText(copyBtn.dataset.copy, "URL copied");
    });
  }

  document.addEventListener("DOMContentLoaded", init);
})();
