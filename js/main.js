/* ============================================================
   Page behaviour: loader, reveals, scroll choreography.
   ============================================================ */
(function () {
  "use strict";

  var $ = function (s, r) {
    return (r || document).querySelector(s);
  };
  var $$ = function (s, r) {
    return Array.prototype.slice.call((r || document).querySelectorAll(s));
  };
  var clamp = function (v, a, b) {
    return v < a ? a : v > b ? b : v;
  };
  var smooth = function (t) {
    t = clamp(t, 0, 1);
    return t * t * (3 - 2 * t);
  };
  var map = function (t, a, b) {
    return clamp((t - a) / (b - a), 0, 1);
  };

  var reduceMotion = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  var body = document.body;

  body.classList.add("is-loading");

  /* ---------------- preloader ---------------- */

  var loader = $("#loader");
  var bar = $("#loaderBar");
  var pctEl = $("#loaderPct");
  var CIRC = 2 * Math.PI * 69;

  function runLoader() {
    if (!loader) {
      body.classList.add("is-ready");
      body.classList.remove("is-loading");
      return;
    }
    var start = performance.now();
    var duration = reduceMotion ? 360 : 1700;
    var finished = false;

    /* 动画帧被节流（后台标签 / 无头渲染）时的兜底，避免停在 0% */
    function finish() {
      if (finished) return;
      finished = true;
      if (bar) bar.style.strokeDashoffset = "0";
      if (pctEl) pctEl.textContent = "100%";
      loader.classList.add("is-done");
      body.classList.remove("is-loading");
      body.classList.add("is-ready");
      setTimeout(function () {
        loader.style.display = "none";
      }, 900);
    }

    function tick(now) {
      if (finished) return;
      var p = clamp((now - start) / duration, 0, 1);
      var eased = 1 - Math.pow(1 - p, 3);
      if (bar) bar.style.strokeDashoffset = String(CIRC * (1 - eased));
      if (pctEl) pctEl.textContent = Math.round(eased * 100) + "%";
      if (p < 1) {
        requestAnimationFrame(tick);
      } else {
        setTimeout(finish, 180);
      }
    }
    requestAnimationFrame(tick);
    setTimeout(finish, duration + 600);
  }

  if (bar) {
    bar.style.strokeDasharray = CIRC;
    bar.style.strokeDashoffset = CIRC;
  }

  window.addEventListener("load", runLoader);
  setTimeout(function () {
    if (body.classList.contains("is-loading")) runLoader();
  }, 2600);

  /* ---------------- reveal on scroll ---------------- */

  var revealTargets = $$("[data-reveal]");
  // 末页文字由滚动进度直接驱动，跳过 IntersectionObserver，避免快速滚动时漏触发
  $$(".scene [data-reveal]").forEach(function (el) {
    el.classList.add("is-in");
  });

  if ("IntersectionObserver" in window) {
    var io = new IntersectionObserver(
      function (entries) {
        entries.forEach(function (entry) {
          if (!entry.isIntersecting) return;
          var el = entry.target;
          var parent = el.parentNode;
          var siblings = parent ? $$("[data-reveal]", parent) : [el];
          var idx = Math.min(siblings.indexOf(el), 4);
          el.style.transitionDelay = idx * 0.09 + "s";
          el.classList.add("is-in");
          io.unobserve(el);
        });
      },
      { rootMargin: "0px 0px -12% 0px", threshold: 0.15 }
    );
    revealTargets.forEach(function (el) {
      io.observe(el);
    });
  } else {
    revealTargets.forEach(function (el) {
      el.classList.add("is-in");
    });
  }

  /* disciplines list */

  var disciplines = $$("#disciplines li");
  if (disciplines.length && "IntersectionObserver" in window) {
    var dio = new IntersectionObserver(
      function (entries) {
        entries.forEach(function (entry) {
          if (!entry.isIntersecting) return;
          disciplines.forEach(function (li, i) {
            li.style.transitionDelay = 0.1 + i * 0.12 + "s";
            li.classList.add("is-in");
          });
          dio.disconnect();
        });
      },
      { threshold: 0.35 }
    );
    dio.observe($("#disciplines"));
  } else {
    disciplines.forEach(function (li) {
      li.classList.add("is-in");
    });
  }

  /* ---------------- testimonial: word highlight ---------------- */

  var quoteText = $("#quoteText");
  var words = [];
  if (quoteText) {
    var raw = quoteText.textContent.replace(/\s+/g, " ").trim();
    quoteText.textContent = "";

    /* 中文逐字切分：标点挂到前一个字上，避免行首出现标点；
       拉丁/数字串保持整体，不拆成单个字母 */
    var CJK_PUNCT = "，。、；：？！“”‘’（）《》〈〉【】「」『』—…·";
    var tokens = [];
    var latin = "";
    raw.split("").forEach(function (ch) {
      if (/\s/.test(ch)) {
        if (latin) {
          tokens.push(latin);
          latin = "";
        }
        return;
      }
      var isCJK = /[\u3400-\u9fff\uf900-\ufaff]/.test(ch);
      if (CJK_PUNCT.indexOf(ch) > -1 || isCJK) {
        if (latin) {
          tokens.push(latin);
          latin = "";
        }
        if (CJK_PUNCT.indexOf(ch) > -1 && tokens.length) {
          tokens[tokens.length - 1] += ch;
        } else {
          tokens.push(ch);
        }
        return;
      }
      latin += ch;
    });
    if (latin) tokens.push(latin);

    tokens.forEach(function (token, i) {
      var span = document.createElement("span");
      span.className = "word";
      span.textContent = token;
      quoteText.appendChild(span);
      var next = tokens[i + 1];
      if (next && /[A-Za-z0-9]$/.test(token) && /^[A-Za-z0-9]/.test(next)) {
        quoteText.appendChild(document.createTextNode(" "));
      }
      words.push(span);
    });
  }

  /* ---------------- counters ---------------- */

  var counters = $$("[data-count]");
  var countersDone = false;

  function animateCounter(el) {
    var target = parseFloat(el.getAttribute("data-count")) || 0;
    var suffix = el.getAttribute("data-suffix") || "";
    var decimals = parseInt(el.getAttribute("data-decimals") || "0", 10);
    var start = performance.now();
    var dur = 1700;

    function tick(now) {
      var p = clamp((now - start) / dur, 0, 1);
      var eased = 1 - Math.pow(1 - p, 4);
      var value = target * eased;
      el.textContent = value.toFixed(decimals) + suffix;
      if (p < 1) requestAnimationFrame(tick);
      else el.textContent = target.toFixed(decimals) + suffix;
    }
    requestAnimationFrame(tick);
  }

  if (counters.length && "IntersectionObserver" in window) {
    var cio = new IntersectionObserver(
      function (entries) {
        entries.forEach(function (entry) {
          if (!entry.isIntersecting || countersDone) return;
          countersDone = true;
          counters.forEach(function (el, i) {
            setTimeout(function () {
              animateCounter(el);
            }, i * 140);
          });
          cio.disconnect();
        });
      },
      { threshold: 0.4 }
    );
    cio.observe($(".stats__grid") || counters[0]);
  }

  /* ---------------- WebGL pearls ---------------- */

  var heroGl = $("#atmosphere");
  var sceneGl = $("#sceneGl");
  var sceneGlR = $("#sceneGlR");
  var scene3dCanvas = $("#scene3dCanvas");
  var heroHalo = $("#halo");
  var cursorOrb = $("#cursorOrb");
  if (cursorOrb && !reduceMotion) body.classList.add("has-orb-cursor");
  function createPearl(canvas, maxDpr) {
    if (!canvas) return null;
    var pearl = window.Sphere && window.Sphere.create(canvas, { maxDpr: maxDpr });
    if (canvas === sceneGlR) return pearl || null;
    var fallback = document.createElement("div");
    fallback.className = canvas.className + " pearl-fallback";
    fallback.setAttribute("aria-hidden", "true");
    canvas.after(fallback);

    var contextLost = false;
    canvas.addEventListener("webglcontextlost", function () {
      contextLost = true;
    });

    return {
      draw: function (pose) {
        if (pearl && !contextLost) {
          pearl.draw(pose);
          return;
        }
        fallback.style.opacity = pose.alpha;
        fallback.style.transform =
          "translate3d(" + (pose.cx - pose.r) + "px," +
          (pose.cy - pose.r) + "px,0) scale(" + (pose.r * 2) + ")";
      },
      clear: function () {
        if (pearl && !contextLost) pearl.clear();
        fallback.style.opacity = 0;
      },
    };
  }

  // 首页球体优先交给 three.js（js/hero3d.js）真渲染，取不到才回退到 2D shader
  var heroSphere = null;
  function fallbackHero() {
    if (heroSphere || window.__heroTaken) return;
    window.__heroTaken = true;
    heroSphere = createPearl(heroGl, 1.5);
  }
  function hero3d() {
    return window.Hero3D && window.Hero3D.ok ? window.Hero3D : null;
  }

  // 模块与资产是异步到达的，所以按状态轮询，而不是拍一个固定超时
  var heroT0 = Date.now();
  var heroPoll = setInterval(function () {
    var h = window.Hero3D;
    var waited = Date.now() - heroT0;
    // 3D 已就绪，或正在加载：都交给它，不再抢画布
    if (h && h.ok) {
      clearInterval(heroPoll);
      return;
    }
    if (h && h.error) {
      if (!window.__heroTaken) fallbackHero();
      clearInterval(heroPoll);
      return;
    }
    // Hero3D 压根没定义（模块禁用了或加载失败）才回退，给慢网络留足时间
    if (!h && waited > 6000) {
      clearInterval(heroPoll);
      fallbackHero();
      return;
    }
  }, 200);

  var sceneSphere = createPearl(sceneGl, 1.5);
  var sceneRefl = createPearl(sceneGlR, 1);
  // 真实 3D 末页场景（module scene3d.js 加载后可用），惰性创建
  var scene3d = null;
  function ensureScene3D() {
    if (scene3d) return scene3d;
    if (window.Scene3D && scene3dCanvas) {
      try { scene3d = window.Scene3D.create(scene3dCanvas, {}); } catch (e) { scene3d = null; }
    }
    return scene3d;
  }
  var hero = $("#hero");
  var about = $("#about");

  /* ---------------- scroll choreography ---------------- */

  var deckSection = $("#services");
  var deckCards = $$(".card");
  var diffSection = $("#difference");
  var diffList = $("#diffList");
  var diffViewport = $(".diff__viewport");
  var diffItems = $$(".diff__item");
  var sceneSection = $("#contact");
  var sceneWorld = $("#sceneWorld");
  var sceneCta = $(".scene .cta");
  var sceneFooter = $(".scene .footer");
  var statSection = $("#stats");

  var metrics = {};
  var mouse = { x: 0, y: 0, tx: 0, ty: 0 };

  /* ---------------- custom vertical scrollbar ---------------- */
  var scrollbarEl = $("#scrollbar");
  var scrollbarThumb = $("#scrollbarThumb");
  var scrollDrag = null; // { startY, startScroll }

  // 真实可滚动上限统一用 scrollingElement 的 scrollHeight - clientHeight，
  // 不用 innerHeight（移动端可视视口与布局视口不等时会导致滑块到底仍差一截）
  function scrollMax() {
    var se = document.scrollingElement || document.documentElement;
    return Math.max(0, se.scrollHeight - se.clientHeight);
  }

  function updateScrollbar() {
    if (!scrollbarEl || !scrollbarThumb) return;
    var se = document.scrollingElement || document.documentElement;
    var max = scrollMax();
    var trackH = scrollbarEl.clientHeight - 8; // 减去上下 padding
    var sy = window.scrollY || window.pageYOffset || 0;
    var thumbH = Math.max(
      36,
      max > 0 ? (se.clientHeight / se.scrollHeight) * trackH : trackH
    );
    var travel = Math.max(0, trackH - thumbH);
    // clamp 保证页面到底时滑块精确贴底，不会留一段空滚
    var y = max > 0 ? clamp(sy / max, 0, 1) * travel : 0;
    scrollbarThumb.style.height = thumbH.toFixed(1) + "px";
    scrollbarThumb.style.transform = "translateY(" + y.toFixed(1) + "px)";
  }

  function initScrollbar() {
    if (!scrollbarEl || !scrollbarThumb) return;

    function scrollFromPointer(clientY) {
      var se = document.scrollingElement || document.documentElement;
      var max = scrollMax();
      if (max <= 0) return;
      var rect = scrollbarEl.getBoundingClientRect();
      var trackH = scrollbarEl.clientHeight - 8;
      var thumbH = Math.max(36, (se.clientHeight / se.scrollHeight) * trackH);
      var travel = Math.max(0, trackH - thumbH);
      var t = clamp((clientY - rect.top - 4 - thumbH / 2) / travel, 0, 1);
      window.scrollTo({ top: t * max, behavior: "auto" });
    }

    scrollbarThumb.addEventListener("pointerdown", function (e) {
      e.preventDefault();
      scrollDrag = {
        pointerId: e.pointerId,
        grabOffset: e.clientY - scrollbarThumb.getBoundingClientRect().top,
      };
      scrollbarThumb.setPointerCapture(e.pointerId);
    });
    scrollbarThumb.addEventListener("pointermove", function (e) {
      if (!scrollDrag || e.pointerId !== scrollDrag.pointerId) return;
      var max = scrollMax();
      if (max <= 0) return;
      var rect = scrollbarEl.getBoundingClientRect();
      var trackH = scrollbarEl.clientHeight - 8;
      var thumbH = scrollbarThumb.getBoundingClientRect().height;
      var travel = Math.max(0, trackH - thumbH);
      var y = clamp(e.clientY - rect.top - 4 - scrollDrag.grabOffset, 0, travel);
      window.scrollTo({ top: (travel > 0 ? y / travel : 0) * max, behavior: "auto" });
    });
    function endDrag(e) {
      if (scrollDrag && e.pointerId === scrollDrag.pointerId) scrollDrag = null;
    }
    scrollbarThumb.addEventListener("pointerup", endDrag);
    scrollbarThumb.addEventListener("pointercancel", endDrag);

    // 点击轨道跳转到对应位置
    scrollbarEl.addEventListener("pointerdown", function (e) {
      if (e.target === scrollbarThumb) return;
      scrollFromPointer(e.clientY);
    });
  }

  function measure() {
    var vh = window.innerHeight;
    var sy = window.scrollY || window.pageYOffset;
    metrics.vh = vh;
    metrics.vw = window.innerWidth;
    metrics.deckTop = deckSection ? deckSection.offsetTop : 0;
    metrics.deckRange = deckSection
      ? Math.max(1, deckSection.offsetHeight - vh)
      : 1;
    metrics.diffTop = diffSection ? diffSection.offsetTop : 0;
    metrics.diffRange = diffSection ? Math.max(1, diffSection.offsetHeight) : 1;
    metrics.heroHeight = hero ? hero.offsetHeight : vh;
    metrics.aboutTop = about ? about.getBoundingClientRect().top + sy : 0;
    metrics.sceneTop = sceneSection ? sceneSection.offsetTop : 0;
    metrics.sceneRange = sceneSection
      ? Math.max(1, sceneSection.offsetHeight - vh)
      : 1;
    metrics.scroll = sy;
    updateScrollbar();
  }

  window.addEventListener("resize", measure);
  window.addEventListener(
    "mousemove",
    function (e) {
      mouse.tx = (e.clientX / window.innerWidth - 0.5) * 2;
      mouse.ty = (e.clientY / window.innerHeight - 0.5) * 2;
      if (cursorOrb) {
        cursorOrb.style.transform =
          "translate3d(" + e.clientX + "px," + e.clientY + "px,0)";
      }
    },
    { passive: true }
  );

  function renderHero(now) {
    var g3d = hero3d();
    if (!heroSphere && !g3d) return;
    var vh = metrics.vh;
    var vw = metrics.vw;
    var sy = metrics.scroll;
    var p = Math.max(0, sy) / metrics.heroHeight;
    var narrow = vw < 900;
    var heroEnd = narrow ? 1.48 : 1.75;
    var t = reduceMotion ? 0 : now / 1000;
    if (hero && !reduceMotion && p <= 1.1) {
      hero.style.setProperty("--hero-shift", Math.min(p, 1) * 90 + "px");
    }

    var draw = null;

    if (p < heroEnd) {
      var grow = smooth(p);
      var roll = reduceMotion ? 0 : grow;
      var alpha = narrow
        ? 1 - smooth(map(p, 0.72, 1.48))
        : 1 - smooth(map(p, 0.95, heroEnd));
      var r = vw * (0.212 + 0.29 * roll);
      r = Math.min(r, vh * 0.62 + vw * 0.12);
      draw = {
        cx: vw * (0.5 + 0.14 * roll) + mouse.x * 14,
        cy: vh * (0.5 - 0.19 * roll) + mouse.y * 10,
        r: r,
        alpha: alpha,
        time: t,
        seed: 1.7,
      };

      if (heroHalo) {
        var hr = r * 1.72;
        heroHalo.style.width = hr * 2 + "px";
        heroHalo.style.height = hr * 2 + "px";
        heroHalo.style.transform =
          "translate3d(" + (draw.cx - hr) + "px," + (draw.cy - hr) + "px,0)";
        heroHalo.style.opacity = alpha;
      }
    } else {
      if (heroHalo) heroHalo.style.opacity = 0;

      var span = metrics.aboutTop - vh * 0.8;
      var dp = (sy - span) / (vh * 1.6);
      if (about && !reduceMotion && dp > 0 && dp < 1.25) {
        var a = Math.min(smooth(map(dp, 0, 0.12)), 1 - smooth(map(dp, 0.95, 1.25)));
        draw = {
          cx: vw * ((narrow ? 0.335 : 0.352) - 0.02 * smooth(dp)),
          cy: vh * (0.2 + 0.62 * smooth(clamp(dp / 1.1, 0, 1))),
          r: vw * 0.05,
          alpha: a * 0.96,
          time: t,
          seed: 3.3,
        };
      }
    }

    if (g3d) {
      g3d.render(draw ? {
        ...draw,
        scrollBlend: smooth(map(p, 0, 0.4)),
        cursor: p < 0.95,
      } : { alpha: 0, cursor: false });
    } else if (draw) {
      heroSphere.draw(draw);
    } else {
      heroSphere.clear();
    }
  }

  function renderDeck() {
    if (!deckCards.length) return;
    var vh = metrics.vh;
    var vw = metrics.vw;
    var p = clamp((metrics.scroll - metrics.deckTop) / metrics.deckRange, 0, 1);
    var narrow = vw < 900;
    // 左 / 中 / 右三条轨道，错落叠放
    var lane = narrow ? [-0.13, 0, 0.13] : [-0.24, 0, 0.24];

    // 卡片出现后标题区整体淡出，只保留左上角品牌标
    var offerHead = $(".offer__head");
    if (offerHead) {
      var fade = 1 - smooth(map(p, 0.06, 0.34));
      offerHead.style.opacity = String(fade);
      offerHead.style.transform = "scale(" + (0.96 + 0.04 * fade) + ")";
      offerHead.style.transformOrigin = "left top";
      offerHead.style.pointerEvents = fade < 0.1 ? "none" : "auto";
    }

    deckCards.forEach(function (card, i) {
      var q = p - (0.18 + i * 0.18); // 每张错开 0.18 进度登场
      if (q < -0.02 || q > 0.64) {
        card.style.opacity = "0";
        card.style.visibility = "hidden";
        return;
      }

      var enter = smooth(map(q, 0, 0.07));
      var exit = smooth(map(q, 0.42, 0.58));
      // 相邻卡片垂直间距约 0.3 屏高，彼此部分叠压
      var y = vh * (0.5 - q * 1.7);
      var x = vw * (lane[i] + (1 - enter) * 0.05);
      // 入场时带倾斜角并逐渐回正，稳定后各卡保留轻微不同角度
      var restRot = [-2, 0.5, 4][i] || 0;
      var rot = restRot + (i === 1 ? 1 : -1) * 6 * (1 - enter) + 3 * exit;
      var opacity = Math.min(1, enter * 2.6) * (1 - exit);
      var z = 10 + i; // 后登场者压在前面

      // 表面光泽随滚动推进移动，每张卡片相位不同
      var glareX = 20 + 58 * smooth(map(q, 0, 0.5)) + i * 6;
      var glareY = 14 + 30 * Math.abs(Math.sin(q * 3.2 + i * 0.9));

      card.style.visibility = "visible";
      card.style.opacity = String(opacity);
      card.style.zIndex = String(z);
      card.style.setProperty("--glare-x", glareX + "%");
      card.style.setProperty("--glare-y", glareY + "%");
      card.style.transform =
        "translate(-50%, -50%) translate3d(" +
        x +
        "px," +
        y +
        "px,0) rotate(" +
        rot +
        "deg)";
    });
  }

  function renderDiff() {
    if (!diffList) return;
    var vh = metrics.vh;

    // 窄屏不做平移编排，交给原生滚动
    if (metrics.vw < 900) {
      diffList.style.transform = "none";
      diffItems.forEach(function (item) {
        item.classList.add("is-active");
      });
      return;
    }

    var p = clamp(
      (metrics.scroll - metrics.diffTop) / Math.max(1, metrics.diffRange - vh),
      0,
      1
    );
    var travel = Math.max(0, diffList.scrollHeight - (diffViewport ? diffViewport.clientHeight : vh));
    diffList.style.transform = "translate3d(0," + -p * travel + "px,0)";

    diffItems.forEach(function (item) {
      var rect = item.getBoundingClientRect();
      var center = rect.top + rect.height / 2;
      var active = center > vh * 0.12 && center < vh * 0.88;
      item.classList.toggle("is-active", active);
    });
  }

  function renderQuote() {
    if (!words.length) return;
    var rect = quoteText.getBoundingClientRect();
    var vh = metrics.vh;
    var p = clamp((vh * 0.82 - rect.top) / (rect.height + vh * 0.45), 0, 1);
    var lit = Math.round(p * words.length);
    for (var i = 0; i < words.length; i++) {
      words[i].classList.toggle("is-lit", i < lit);
    }
  }

  // 球「弹出」速率限制：滚动映射出的目标进度不再直接生效，
  // 而是按固定速率缓慢逼近，让球以恒定慢速升出水面（弹出速度再慢 10 倍）
  var riseAnim = 0;
  var lastRiseNow = 0;
  var sceneEntered = false; // 是否已进入末页（末页一屏无行程，靠它触发升起）
  var RISE_RATE = 0.32; // rise/秒，约 3.1 秒完成一次完整升起

  function renderScene(now) {
    var s3 = ensureScene3D();
    if (!s3 && !sceneSphere) return;
    var rect = sceneSection.getBoundingClientRect();
    if (rect.bottom < -vhMargin() || rect.top > metrics.vh + vhMargin()) {
      if (sceneSphere) sceneSphere.clear();
      if (sceneRefl) sceneRefl.clear();
      return;
    }

    var vw = metrics.vw;
    var vh = metrics.vh;

    // ① 场景直接铺满视口：无矩形窗、无放大动画
    var worldW = vw;
    var worldH = vh;

    // ② 球从水面升起：末页一屏、无 sticky 行程，滚到末页即文档底部。
    // 进入末页（顶部滑过视口 55%）就置目标为 1，随后由 RISE_RATE 时间轴慢速升起，
    // 不再依赖滚动距离——这样滚轮到底与画面定格完全同步，不会空滚。
    if (rect.top < vh * 0.55) sceneEntered = true;
    var riseTarget = sceneEntered ? 1 : 0;
    var dt = lastRiseNow ? Math.min(0.5, (now - lastRiseNow) / 1000) : 0;
    lastRiseNow = now;
    riseAnim += clamp(riseTarget - riseAnim, -RISE_RATE * dt, RISE_RATE * dt);
    var rise = riseAnim;
    var ballAlpha = smooth(map(riseAnim, 0, 0.05));

    if (s3) {
      // 真实 3D 场景：山 / 冰晶球 / 镜面湖水 / 倒影 全部由 WebGL 渲染
      s3.resize(worldW, worldH);
      s3.render({
        rise: rise,
        alpha: ballAlpha,
        time: reduceMotion ? 0 : now / 1000,
      });
      if (sceneSphere) sceneSphere.clear();
    } else {
      // 兜底：3D 未就绪时用原来的 2D 球
      var seaTop = worldH * 0.688;
      var cx = worldW * 0.5;
      var cy = worldH * (0.94 - 0.48 * rise) + (reduceMotion ? 0 : Math.sin(now / 2600) * 6 * rise);
      var baseR = Math.min(worldW * 0.108, worldH * 0.2);
      var r = baseR * (0.42 + 0.74 * rise);
      if (sceneSphere) sceneSphere.draw({
        cx: cx, cy: cy, r: r, alpha: ballAlpha,
        time: reduceMotion ? 0 : now / 1000, seed: 5.1,
      });
      if (sceneRefl) {
        var emerge = smooth(map(rise, 0.15, 0.7));
        sceneRefl.draw({
          cx: cx, cy: seaTop - cy, r: r * (1 - 0.08 * emerge),
          alpha: ballAlpha * emerge * 0.85,
          time: reduceMotion ? 0 : now / 1000, seed: 5.1,
        });
      }
    }

    // ③ 四周文字依次浮现：跟随球升起的进度，球升到位时文字也出现完整
    var ctaA = smooth(map(rise, 0.20, 0.62));
    var footA = smooth(map(rise, 0.42, 0.88));
    if (sceneCta) {
      sceneCta.style.opacity = String(ctaA);
      sceneCta.style.transform = "translate3d(0," + ((1 - ctaA) * 46).toFixed(1) + "px,0)";
    }
    if (sceneFooter) {
      sceneFooter.style.opacity = String(footA);
      sceneFooter.style.transform = "translate3d(0," + ((1 - footA) * 36).toFixed(1) + "px,0)";
    }
  }

  function vhMargin() {
    return 80;
  }

  /* 品牌标在首屏之外淡出，避免与正文大字叠压 */
  var topbar = $(".topbar");
  var topbarOut = false;

  function toggleTopbar(y) {
    if (!topbar) return;
    var sceneRect = sceneSection ? sceneSection.getBoundingClientRect() : null;
    var inScene = sceneRect && sceneRect.top < metrics.vh * 0.5 && sceneRect.bottom > metrics.vh * 0.5;
    var out = y > window.innerHeight * 0.72 && !inScene;
    if (out === topbarOut) return;
    topbarOut = out;
    topbar.classList.toggle("is-out", out);
  }

  function frame(now) {
    metrics.scroll = window.scrollY || window.pageYOffset;
    if (!reduceMotion) {
      mouse.x += (mouse.tx - mouse.x) * 0.06;
      mouse.y += (mouse.ty - mouse.y) * 0.06;
    }

    toggleTopbar(metrics.scroll);
    renderHero(now);
    renderDeck();
    renderDiff();
    renderQuote();
    renderScene(now);
    updateScrollbar();

    requestAnimationFrame(frame);
  }

  if (document.fonts && document.fonts.ready) {
    document.fonts.ready.then(measure);
  }

  initScrollbar();
  measure();
  window.addEventListener("load", measure);
  requestAnimationFrame(frame);

  /* ---------------- smooth anchors ---------------- */

  $$('a[href^="#"]').forEach(function (link) {
    link.addEventListener("click", function (e) {
      var id = link.getAttribute("href");
      if (!id || id === "#") return;
      var target = document.querySelector(id);
      if (!target) return;
      e.preventDefault();
      var top = target.getBoundingClientRect().top + window.scrollY;
      window.scrollTo({
        top: Math.max(0, top),
        behavior: reduceMotion ? "auto" : "smooth",
      });
    });
  });

  /* keyboard access for team cards */

  $$(".person").forEach(function (person) {
    person.addEventListener("focus", function () {
      person.scrollIntoView({ block: "nearest", behavior: reduceMotion ? "auto" : "smooth" });
    });
  });
})();
