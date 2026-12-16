// ============================================================================
// 是我小白龙 · 浮空微缩群岛 应用主控
// 统筹：3D 群岛推镜、空间锚点、画廊展签面板、总览抽屉、GitHub 自动同步与沉浸试玩舞台
// ============================================================================

(function () {
const { SITE_META, FALLBACK_REPOS, resolveArchipelagoData } = window.ARCHIPELAGO_DATA;
const ArchipelagoWorld = window.ArchipelagoWorld;
const AmbientSoundscape = window.AmbientSoundscape;

const { islands, works, videos } = resolveArchipelagoData();
const sound = new AmbientSoundscape();

let currentTheme = "day";
let currentIslandId = null;
let reposCache = [...FALLBACK_REPOS];
let activeStageWork = null;

// DOM 引用
const viewportEl = document.getElementById("viewport");
const markersEl = document.getElementById("markers");
const dockEl = document.getElementById("dock");
const placardEl = document.getElementById("placard");
const placardEyebrowEl = document.getElementById("placardEyebrow");
const placardTitleEl = document.getElementById("placardTitle");
const placardBodyEl = document.getElementById("placardBody");
const placardCloseBtn = document.getElementById("placardClose");

const themeBtn = document.getElementById("themeBtn");
const themeLabel = document.getElementById("themeLabel");
const soundBtn = document.getElementById("soundBtn");
const indexBtn = document.getElementById("indexBtn");
const aboutBtn = document.getElementById("aboutBtn");
const totalCountPill = document.getElementById("totalCountPill");

const drawerBackdrop = document.getElementById("drawerBackdrop");
const indexDrawer = document.getElementById("indexDrawer");
const drawerCloseBtn = document.getElementById("drawerClose");
const drawerTabsEl = document.getElementById("drawerTabs");
const catalogGridEl = document.getElementById("catalogGrid");

const aboutCard = document.getElementById("aboutCard");
const aboutCloseBtn = document.getElementById("aboutClose");

const stageBackdrop = document.getElementById("stageBackdrop");
const stageModal = document.getElementById("stageModal");
const stageTitleEl = document.getElementById("stageTitle");
const stageBadgeEl = document.getElementById("stageBadge");
const stageViewportEl = document.getElementById("stageViewport");
const stageModeTryBtn = document.getElementById("stageModeTry");
const stageModeVidBtn = document.getElementById("stageModeVid");
const stageExtLink = document.getElementById("stageExtLink");
const stageCloseBtn = document.getElementById("stageClose");

// 更新全局统计数字
totalCountPill.textContent = String(works.length + videos.length);
document.getElementById("aboutWorkCount").textContent = String(works.length);
document.getElementById("aboutFilmCount").textContent = String(videos.length);
document.getElementById("aboutIslandCount").textContent = String(islands.length);

// 1. 构建空间悬浮地标锚点与底部胶囊航点条
const markerDomMap = new Map();
const dockBtnMap = new Map();

function buildNavigationUI() {
  // 全景总览按钮
  const overviewBtn = document.createElement("button");
  overviewBtn.className = "dock-btn active";
  overviewBtn.type = "button";
  overviewBtn.textContent = "全景";
  overviewBtn.addEventListener("click", () => returnToOverview());
  dockEl.appendChild(overviewBtn);
  dockBtnMap.set("__overview__", overviewBtn);

  const div = document.createElement("span");
  div.className = "dock-divider";
  dockEl.appendChild(div);

  islands.forEach((isl) => {
    // 3D 空间悬浮标签
    const m = document.createElement("button");
    m.type = "button";
    m.className = "island-marker";
    m.innerHTML = `<span class="m-no">${isl.no}</span><span class="m-dot"></span><span class="m-name">${isl.name}</span>`;
    m.addEventListener("click", () => selectIsland(isl.id));
    markersEl.appendChild(m);
    markerDomMap.set(isl.id, m);

    // 底部航点按钮
    const b = document.createElement("button");
    b.type = "button";
    b.className = "dock-btn";
    b.innerHTML = `<span class="d-no">${isl.no}</span><span>${isl.name}</span>`;
    b.addEventListener("click", () => selectIsland(isl.id));
    dockEl.appendChild(b);
    dockBtnMap.set(isl.id, b);
  });
}

buildNavigationUI();

// 2. 启动 Three.js 建筑级浮空群岛引擎
const markerStateMap = new Map();
const world = new ArchipelagoWorld({
  container: viewportEl,
  islands,
  onSelectIsland: (id) => selectIsland(id),
  onMarkersUpdate: (projected) => {
    for (const item of projected) {
      const el = markerDomMap.get(item.id);
      if (!el) continue;
      let st = markerStateMap.get(item.id);
      if (!st) {
        st = { x: -9999, y: -9999, op: "", pe: "" };
        markerStateMap.set(item.id, st);
      }
      if (!item.visible) {
        if (st.op !== "0") {
          st.op = "0";
          el.style.opacity = "0";
        }
        if (st.pe !== "none") {
          st.pe = "none";
          el.style.pointerEvents = "none";
        }
      } else {
        const nextOp = currentIslandId && currentIslandId !== item.id ? "0.52" : "1";
        if (st.op !== nextOp) {
          st.op = nextOp;
          el.style.opacity = nextOp;
        }
        if (st.pe !== "auto") {
          st.pe = "auto";
          el.style.pointerEvents = "auto";
        }
        if (Math.abs(item.x - st.x) > 0.2 || Math.abs(item.y - st.y) > 0.2) {
          st.x = item.x;
          st.y = item.y;
          el.style.transform = `translate3d(${item.x.toFixed(1)}px, ${item.y.toFixed(1)}px, 0) translate(-50%, -100%)`;
        }
      }
    }
  }
});

// 3. 岛屿选择与右侧画廊展签渲染
function syncActiveNavState(islandId) {
  dockBtnMap.forEach((btn, key) => {
    btn.classList.toggle("active", islandId ? key === islandId : key === "__overview__");
  });
  markerDomMap.forEach((el, key) => {
    el.classList.toggle("active", key === islandId);
  });
}

function returnToOverview() {
  currentIslandId = null;
  placardEl.classList.remove("open");
  syncActiveNavState(null);
  world.flyToOverview();
}

function selectIsland(islandId) {
  const isl = islands.find((x) => x.id === islandId);
  if (!isl) return;
  currentIslandId = islandId;
  syncActiveNavState(islandId);
  world.flyToIsland(islandId);
  renderPlacard(isl);
  placardEl.classList.add("open");
}

function renderPlacard(isl) {
  placardEyebrowEl.textContent = `ISLAND ${isl.no} · ${isl.en}`;
  placardTitleEl.textContent = isl.name;
  placardBodyEl.scrollTop = 0;

  // A. 云端序厅（群岛导览总站 + 最新置顶代表作直达）
  if (isl.kind === "hub") {
    const latestFeatured = works.find((w) => w.island === "origin");
    placardBodyEl.innerHTML = `
      <span class="p-badge">ARCHIPELAGO OVERVIEW</span>
      <p class="p-desc">${SITE_META.bio}</p>
      ${
        latestFeatured
          ? `<div class="cluster-card" id="hubFeaturedCard" style="margin-top:14px">
              <div class="cc-thumb" style="background-image:url('posters/${latestFeatured.slug}-shot.jpg'),url('posters/${latestFeatured.slug}-intro.jpg')"></div>
              <div class="cc-meta">
                <div class="cc-top">
                  <span class="cc-title">${latestFeatured.name}</span>
                  <span class="cc-tag">${latestFeatured.badge || "新作"}</span>
                </div>
                <p class="cc-desc">${latestFeatured.desc}</p>
              </div>
            </div>`
          : ""
      }
      <ul class="p-feats">
        <li>微缩代表作专岛：《樱花树下》《玻璃微景观》《雨夜便利店》《临汛》</li>
        <li>小智工坊岛收录 ${works.filter((w) => w.island === "workshop").length} 款领域智能体与效率工具</li>
        <li>星光影院岛展映 ${videos.length} 部代码与 AI 协同创作的短片（含新作《春枝》《丰都》）</li>
      </ul>
      <div class="p-actions">
        <button class="btn-pri" type="button" data-jump="sakura">开始巡岛导览 →</button>
        <button class="btn-sec" type="button" data-action="toggle-night">${currentTheme === "day" ? "切至星夜灯光" : "切回白昼晨光"}</button>
        <button class="btn-sec" type="button" data-action="open-index">全部作品总览</button>
      </div>
    `;
    const featEl = document.getElementById("hubFeaturedCard");
    if (featEl && latestFeatured) {
      featEl.addEventListener("click", () => openWorkStage(latestFeatured, "try"));
    }
    placardBodyEl.querySelector("[data-jump]").addEventListener("click", () => selectIsland("sakura"));
    placardBodyEl.querySelector('[data-action="toggle-night"]').addEventListener("click", () => toggleTheme());
    placardBodyEl.querySelector('[data-action="open-index"]').addEventListener("click", () => openIndexDrawer("all"));
    return;
  }

  // B. 单件重磅代表作专岛 / 动态 3D 卫星岛
  if (isl.kind === "flagship" || isl.kind === "satellite") {
    const w = works.find((x) => x.slug === isl.workSlug) || works.find((x) => x.island === isl.id);
    if (!w) return;
    const workUrl = w.url || `works/${w.slug}/index.html`;
    placardBodyEl.innerHTML = `
      <div class="p-cover" style="background-image:url('posters/${w.slug}-shot.jpg'),url('posters/${w.slug}-intro.jpg')"></div>
      <span class="p-badge">${w.cat}</span>
      <p class="p-desc">${w.long || w.desc}</p>
      <ul class="p-feats">
        ${(w.feats || []).map((f) => `<li>${f}</li>`).join("")}
      </ul>
      <div class="p-actions">
        <button class="btn-pri" type="button" id="pTryWork">站内沉浸试玩</button>
        <button class="btn-sec" type="button" id="pWatchIntro">讲解短片</button>
        <a class="btn-sec" href="${workUrl}" target="_blank" rel="noopener" title="新标签页全屏打开">新窗口 ↗</a>
      </div>
    `;
    document.getElementById("pTryWork").addEventListener("click", () => openWorkStage(w, "try"));
    document.getElementById("pWatchIntro").addEventListener("click", () => openWorkStage(w, "video"));
    return;
  }

  // C. 小智工坊聚落岛（AI 智能体家族 + 实用工具）
  if (isl.kind === "cluster-works") {
    const clusterWorks = works.filter((w) => w.island === isl.id);
    placardBodyEl.innerHTML = `
      <p class="cluster-intro">${isl.summary}点击任意条目即可直接在站内视窗打开体验。</p>
      <div class="cluster-list">
        ${clusterWorks
          .map(
            (w) => `
          <div class="cluster-card" data-wslug="${w.slug}">
            <div class="cc-thumb" style="background-image:url('posters/${w.slug}-shot.jpg'),url('posters/${w.slug}-intro.jpg')"></div>
            <div class="cc-meta">
              <div class="cc-top">
                <span class="cc-title">${w.name}</span>
                <span class="cc-tag">${w.badge || "工具"}</span>
              </div>
              <p class="cc-desc">${w.desc}</p>
            </div>
          </div>`
          )
          .join("")}
      </div>
    `;
    placardBodyEl.querySelectorAll("[data-wslug]").forEach((el) => {
      el.addEventListener("click", () => {
        const w = works.find((x) => x.slug === el.dataset.wslug);
        if (w) openWorkStage(w, "try");
      });
    });
    return;
  }

  // D. 星光露天影院岛（科普短片展映）
  if (isl.kind === "cinema") {
    placardBodyEl.innerHTML = `
      <p class="cluster-intro">${isl.summary}共 ${videos.length} 部短片，点击即刻在沉浸银幕放映。</p>
      <div class="cluster-list">
        ${videos
          .map(
            (v, idx) => `
          <div class="cluster-card" data-vidx="${idx}">
            <div class="cc-thumb" style="background-image:url('posters/${v.file}.jpg')">
              <span class="cc-dur">${v.dur}</span>
            </div>
            <div class="cc-meta">
              <div class="cc-top">
                <span class="cc-title">${v.title}</span>
                <span class="cc-tag">放映 ▶</span>
              </div>
              <p class="cc-desc">${v.line}</p>
            </div>
          </div>`
          )
          .join("")}
      </div>
    `;
    placardBodyEl.querySelectorAll("[data-vidx]").forEach((el) => {
      el.addEventListener("click", () => {
        const v = videos[Number(el.dataset.vidx)];
        if (v) openFilmStage(v);
      });
    });
    return;
  }

  // E. 开源灯塔岛（GitHub 公开代码仓库）
  if (isl.kind === "github") {
    placardBodyEl.innerHTML = `
      <p class="cluster-intro">${isl.summary}</p>
      <div class="cluster-list">
        ${reposCache
          .map(
            (r) => `
          <a class="cluster-card" href="${r.html_url}" target="_blank" rel="noopener">
            <div class="cc-meta">
              <div class="cc-top">
                <span class="cc-title">${r.name}</span>
                <span class="cc-tag">${r.language || "Web"} · ↗</span>
              </div>
              <p class="cc-desc">${r.desc}</p>
            </div>
          </a>`
          )
          .join("")}
      </div>
      <div class="p-actions">
        <a class="btn-pri" href="${SITE_META.githubUrl}" target="_blank" rel="noopener">访问 GitHub 主页 ↗</a>
      </div>
    `;
  }
}

placardCloseBtn.addEventListener("click", () => returnToOverview());
document.getElementById("brandHome").addEventListener("click", () => returnToOverview());

// 4. 昼 / 夜光影与环境声景控制
function toggleTheme() {
  currentTheme = currentTheme === "day" ? "night" : "day";
  document.documentElement.setAttribute("data-theme", currentTheme);
  themeLabel.textContent = currentTheme === "day" ? "白昼" : "星夜";
  themeBtn.classList.toggle("is-on", currentTheme === "night");
  world.setTheme(currentTheme);
  sound.setNightMode(currentTheme === "night");
  if (currentIslandId === "origin") {
    renderPlacard(islands.find((x) => x.id === "origin"));
  }
}

themeBtn.addEventListener("click", toggleTheme);

soundBtn.addEventListener("click", () => {
  const on = sound.toggle();
  soundBtn.classList.toggle("is-on", on);
  document.getElementById("soundLabel").textContent = on ? "声景 · 开" : "声景";
});

// 5. 站内沉浸试玩 / 短片放映舞台（自动暂停底层 3D WebGL 省显卡）
function openWorkStage(work, mode = "try") {
  activeStageWork = work;
  const workUrl = work.url || `works/${work.slug}/index.html`;
  stageTitleEl.textContent = work.name;
  stageBadgeEl.textContent = work.cat;
  stageExtLink.href = workUrl;
  stageExtLink.style.display = "";
  stageModeTryBtn.style.display = "";
  stageModeVidBtn.style.display = "";

  setWorkStageMode(mode);
  showStageModal();
}

function setWorkStageMode(mode) {
  if (!activeStageWork) return;
  const workUrl = activeStageWork.url || `works/${activeStageWork.slug}/index.html`;
  const videoUrl = `videos/${activeStageWork.slug}-intro.mp4`;

  stageModeTryBtn.classList.toggle("active", mode === "try");
  stageModeVidBtn.classList.toggle("active", mode === "video");

  if (mode === "try") {
    stageViewportEl.innerHTML = `<iframe src="${workUrl}" allow="autoplay; fullscreen" title="${activeStageWork.name}"></iframe>`;
  } else {
    stageViewportEl.innerHTML = `<video src="${videoUrl}" poster="posters/${activeStageWork.slug}-shot.jpg" controls autoplay playsinline></video>`;
  }
}

stageModeTryBtn.addEventListener("click", () => setWorkStageMode("try"));
stageModeVidBtn.addEventListener("click", () => setWorkStageMode("video"));

function openFilmStage(film) {
  activeStageWork = null;
  stageTitleEl.textContent = film.title;
  stageBadgeEl.textContent = `AI 科普短片 · ${film.dur}`;
  stageModeTryBtn.style.display = "none";
  stageModeVidBtn.style.display = "none";
  stageExtLink.style.display = "none";
  stageViewportEl.innerHTML = `<video src="videos/${film.file}.mp4" poster="posters/${film.file}.jpg" controls autoplay playsinline></video>`;
  showStageModal();
}

function showStageModal() {
  closeDrawers();
  world.setPaused(true);
  sound.setTempMuted(true);
  stageBackdrop.classList.add("open");
  stageModal.classList.add("open");
}

function closeStageModal() {
  if (!stageModal.classList.contains("open")) return;
  stageModal.classList.remove("open");
  stageBackdrop.classList.remove("open");
  stageViewportEl.innerHTML = "";
  activeStageWork = null;
  world.setPaused(false);
  sound.setTempMuted(false);
}

stageCloseBtn.addEventListener("click", closeStageModal);
stageBackdrop.addEventListener("click", closeStageModal);

// 6. 全部作品总览抽屉 & 关于创作者名片
let currentDrawerFilter = "all";

function openIndexDrawer(filter = "all") {
  aboutCard.classList.remove("open");
  currentDrawerFilter = filter;
  renderCatalogGrid();
  drawerBackdrop.classList.add("open");
  indexDrawer.classList.add("open");
}

function openAboutCard() {
  indexDrawer.classList.remove("open");
  drawerBackdrop.classList.add("open");
  aboutCard.classList.add("open");
}

function closeDrawers() {
  indexDrawer.classList.remove("open");
  aboutCard.classList.remove("open");
  drawerBackdrop.classList.remove("open");
}

indexBtn.addEventListener("click", () => openIndexDrawer("all"));
aboutBtn.addEventListener("click", openAboutCard);
drawerCloseBtn.addEventListener("click", closeDrawers);
aboutCloseBtn.addEventListener("click", closeDrawers);
drawerBackdrop.addEventListener("click", closeDrawers);

drawerTabsEl.querySelectorAll("[data-filter]").forEach((btn) => {
  btn.addEventListener("click", () => {
    currentDrawerFilter = btn.dataset.filter;
    drawerTabsEl.querySelectorAll("[data-filter]").forEach((x) => x.classList.toggle("active", x === btn));
    renderCatalogGrid();
  });
});

function renderCatalogGrid() {
  drawerTabsEl.querySelectorAll("[data-filter]").forEach((x) => {
    x.classList.toggle("active", x.dataset.filter === currentDrawerFilter);
  });

  const cards = [];

  if (currentDrawerFilter === "all" || currentDrawerFilter === "3d" || currentDrawerFilter === "ai") {
    works.forEach((w) => {
      const is3d = /3D|WEBGL|DIORAMA|SIMULATION/i.test(w.cat);
      if (currentDrawerFilter === "3d" && !is3d) return;
      if (currentDrawerFilter === "ai" && is3d) return;
      cards.push(`
        <article class="cat-card" data-kind="work" data-slug="${w.slug}">
          <div class="cat-shot" style="background-image:url('posters/${w.slug}-shot.jpg'),url('posters/${w.slug}-intro.jpg')"></div>
          <div class="cat-body">
            <span class="cat-kicker">${w.cat}</span>
            <h4 class="cat-title">${w.name}</h4>
            <p class="cat-desc">${w.desc}</p>
            <div class="cat-foot">
              <span>站内试玩 →</span>
              <span data-fly="${w.island}" style="color:var(--text-muted)">飞往所在岛 ⌖</span>
            </div>
          </div>
        </article>
      `);
    });
  }

  if (currentDrawerFilter === "all" || currentDrawerFilter === "films") {
    videos.forEach((v, idx) => {
      cards.push(`
        <article class="cat-card" data-kind="film" data-vidx="${idx}">
          <div class="cat-shot" style="background-image:url('posters/${v.file}.jpg')">
            <span class="cc-dur">${v.dur}</span>
          </div>
          <div class="cat-body">
            <span class="cat-kicker">SHORT FILM · 科普短片</span>
            <h4 class="cat-title">${v.title}</h4>
            <p class="cat-desc">${v.line}</p>
            <div class="cat-foot">
              <span>立即放映 ▶</span>
              <span data-fly="cinema" style="color:var(--text-muted)">星光影院岛 ⌖</span>
            </div>
          </div>
        </article>
      `);
    });
  }

  if (currentDrawerFilter === "repos") {
    reposCache.forEach((r) => {
      cards.push(`
        <a class="cat-card" href="${r.html_url}" target="_blank" rel="noopener">
          <div class="cat-body">
            <span class="cat-kicker">GITHUB · ${r.language || "WEB"}</span>
            <h4 class="cat-title">${r.name}</h4>
            <p class="cat-desc">${r.desc}</p>
            <div class="cat-foot">
              <span>查看源码 ↗</span>
            </div>
          </div>
        </a>
      `);
    });
  }

  catalogGridEl.innerHTML = cards.join("");

  catalogGridEl.querySelectorAll("[data-kind]").forEach((card) => {
    card.addEventListener("click", (e) => {
      const flyBtn = e.target.closest("[data-fly]");
      if (flyBtn) {
        e.stopPropagation();
        closeDrawers();
        selectIsland(flyBtn.dataset.fly);
        return;
      }
      if (card.dataset.kind === "work") {
        const w = works.find((x) => x.slug === card.dataset.slug);
        if (w) openWorkStage(w, "try");
      } else if (card.dataset.kind === "film") {
        const v = videos[Number(card.dataset.vidx)];
        if (v) openFilmStage(v);
      }
    });
  });
}

// 键盘快捷键：Esc 依次退出试玩舞台 / 抽屉 / 退回全景
document.addEventListener("keydown", (e) => {
  if (e.key !== "Escape") return;
  if (stageModal.classList.contains("open")) {
    closeStageModal();
  } else if (indexDrawer.classList.contains("open") || aboutCard.classList.contains("open")) {
    closeDrawers();
  } else if (currentIslandId) {
    returnToOverview();
  }
});

// 7. 后台静默同步 GitHub 精选白名单公开代码仓库（只展示选定的 11 个精选仓库）
(async function syncGitHubRepos() {
  try {
    const res = await fetch(`https://api.github.com/users/${SITE_META.githubUser}/repos?per_page=100&sort=updated`);
    if (!res.ok) return;
    const selected = new Set([
      "ChromeSwitch",
      "pic2line",
      "TRAE-qiuzhao-cockpit",
      "linxun",
      "sakura-isle",
      "glass-diorama",
      "rainy-night-konbini-diorama",
      "editorial-felt-portfolio-template",
      "shiwoxiaobailong0828-maker.github.io",
      "yiyeqiuzhao-",
      "guiyang-travel-guide"
    ]);
    const raw = (await res.json()).filter((x) => selected.has(x.name));
    if (!raw.length) return;
    reposCache = raw.map((x) => ({
      name: x.name,
      language: x.language || "Web",
      homepage: x.homepage || "",
      html_url: x.html_url,
      desc: (x.description || "开源代码仓库").replace(/^【[^】]+】\s*/, "")
    }));
    if (currentIslandId === "lighthouse") {
      renderPlacard(islands.find((x) => x.id === "lighthouse"));
    }
  } catch (_) {
    // 离线或限流时平滑使用内置精选兜底列表
  }
})();
})();
