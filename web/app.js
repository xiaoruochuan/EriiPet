/* EriiPet v2 — CrossPet-grade Interactive Stage, 4-Stage Shake Anger, Reminders & 60fps Particle Engine */
(function () {
  "use strict";

  const stage = document.getElementById("stage");
  const bubble = document.getElementById("bubble");
  const bubbleTag = document.getElementById("bubble-tag");
  const bubbleText = document.getElementById("bubble-text");
  const petWrap = document.getElementById("pet-wrap");
  const petBody = document.getElementById("pet-body");
  const glow = document.getElementById("glow");
  const nameplate = document.getElementById("nameplate");
  const npName = document.getElementById("np-name");
  const npBond = document.getElementById("np-bond");
  const canvas = document.getElementById("fx-canvas");
  const ctx = canvas.getContext("2d");

  const isWinWebView = !!(window.chrome && window.chrome.webview);

  let config = {
    scale: 1.0,
    text_scale: 1.0,
    custom_name: "",
    sakura: true,
    glow: true,
    nameplate: false, // Default OFF per user request
    power_save: false,
    edge_dock: true,
    auto_idle: true,
    no_sleep: false,
    shake_anger: true,
    sit_remind: false,
    sit_every: 45,
    water_remind: false,
    water_every: 60,
    time_greet: true,
    holiday_greet: true,
    stats: { pats: 0, pokes: 0, feeds: 0, games: 0, golden_eyes: 0, shakes: 0, forgiven: 0, minutes: 0 }
  };

  let currentPose = "idle";
  let pokeStreak = 0;
  let pokeResetTimer = null;
  let bubbleTimer = null;
  let poseTimer = null;
  let lastInteraction = Date.now();
  let isSleeping = false;
  let isFarewell = false;
  let dockedSide = null;
  let dockPeek = false;
  let dockHoverTimer = null;

  // Reliable DOM-level hover-peek when docked (works on Ubuntu GNOME, Wayland, X11, and Windows!)
  petBody.addEventListener("mouseenter", () => {
    if (!dockedSide) return;
    clearTimeout(dockHoverTimer);
    dockHoverTimer = setTimeout(() => {
      if (dockedSide) window.EriiAPI.setPeek(true);
    }, 110);
  });
  petBody.addEventListener("mouseleave", () => {
    if (!dockedSide) return;
    clearTimeout(dockHoverTimer);
    dockHoverTimer = setTimeout(() => {
      if (dockedSide) window.EriiAPI.setPeek(false);
    }, 260);
  });

  // CrossPet-style 4-stage shake-anger state: 0=calm, 1=dizzy, 2=puffed, 3=redhot, 4=sulking
  let angerLevel = 0;
  let angerCoolTimer = null;

  // Break reminder trackers
  let lastSitAt = Date.now();
  let lastWaterAt = Date.now();

  const QUOTES = {
    pat: [
      "暖呼呼的…最喜欢摸摸头了！",
      "Sakura的手好温暖呀~",
      "唔嗯…小黄鸭也在蹭你哦！",
      "再摸一下嘛，绘梨衣很乖的。",
      "绘梨衣の专属摸头权！"
    ],
    forgiven: [
      "哼…看在摸摸头这么温柔的份上，原谅你啦 ♥",
      "好吧好吧…下次不许再甩绘梨衣和小黄鸭了哦！",
      "唔…原谅你了，Sakura最好了。"
    ],
    poke: [
      "唔…戳绘梨衣干嘛呀？",
      "痒痒的…小黄鸭要歪掉啦！",
      "不要一直戳啦，绘梨衣会记在小本子上的哦。",
      "唔！(鼓脸) 再戳就要生气啦…"
    ],
    dizzy: [
      "呜哇…天旋地转啦，小黄鸭快掉下来了！",
      "晕乎乎的…慢一点慢一点 >_<"
    ],
    puffed: [
      "唔！(鼓脸) 不要再摇绘梨衣了啦！",
      "小黄鸭都被晃晕了，绘梨衣要生气了哦！"
    ],
    redhot: [
      "红温了！！再摇真的要放言灵·审判了哦！！",
      "呼——冒蒸汽啦！绘梨衣真的生气啦！！"
    ],
    sulk: [
      "（背过身赌气）……不理你了，摸摸头才哄得好。",
      "哼…小怪兽生气了，快摸摸头哄哄绘梨衣…"
    ],
    notebook: [
      "04.24，和Sakura去东京天空树，世界上最暖和的地方在天空树的顶上。",
      "我们都是小怪兽，有一天会被正义的奥特曼杀死。",
      "Sakura最好了。",
      "如果要离开，Sakura在哪儿，绘梨衣就在哪儿。",
      "这是绘梨衣の电脑，绘梨衣の桌面，绘梨衣の你！",
      "世界很温柔，因为有你陪着绘梨衣。"
    ],
    gaming: [
      "打Switch中…这一关小怪兽一定能过！",
      "滴滴答答~ 要不要一起双人联机？",
      "好耶！又刷新最高分啦！"
    ],
    ducky: [
      "小黄鸭软绵绵的，最喜欢抱着它了~",
      "嘎嘎~ 小黄鸭说今天也很开心！",
      "泡澡的时候也要带着小黄鸭哦。"
    ],
    sakura: [
      "樱花飘下来了…像东京塔那天的风一样。",
      "接住一片花瓣，许个愿吧 ❀",
      "樱花雨好漂亮，想和你一直看下去。"
    ],
    sleep: [
      "呼…小黄鸭…晚安…",
      "Zzz…梦到天空树和棉花糖了…"
    ],
    golden_eyes: [
      "言灵·审判！……开玩笑的，绘梨衣才舍不得凶你。",
      "黄金瞳亮起来了！如果世界不喜欢你，那世界就是我的敌人！"
    ],
    sit_remind: [
      "坐了好久啦！站起来伸个懒腰，和小黄鸭一起活动一下吧~",
      "久坐提醒：起身走两步，看看窗外吧，绘梨衣在这里等你哦！"
    ],
    water_remind: [
      "咕嘟咕嘟~ 该喝口水啦！不要忘记补充水分哦~",
      "喝水时间到！绘梨衣举小本子提醒你喝一杯温水~"
    ],
    foods: {
      takoyaki: "是热乎乎的章鱼烧！啊呜——好好吃！",
      daifuku: "草莓大福甜甜的，绘梨衣最喜欢了~",
      milk: "咕嘟咕嘟…热牛奶暖到心里啦！",
      cotton_candy: "像云朵一样的樱花棉花糖，入口即化~"
    }
  };

  function pick(arr) {
    return arr[Math.floor(Math.random() * arr.length)];
  }

  function postToHost(obj) {
    try {
      if (window.webkit && window.webkit.messageHandlers && window.webkit.messageHandlers.erii) {
        window.webkit.messageHandlers.erii.postMessage(obj);
      } else if (window.chrome && window.chrome.webview) {
        window.chrome.webview.postMessage(obj);
      }
    } catch (_) {}
  }

  // ---- CrossPet-style Pointer Bridge for Windows DirectHost ----
  if (isWinWebView) {
    let down = null;
    let clickTimer = null;

    document.addEventListener("contextmenu", (e) => {
      e.preventDefault();
      postToHost({ type: "pointer", pointer: "menu" });
    });

    petWrap.addEventListener("mousedown", (e) => {
      if (e.button !== 0) return;
      down = { x: e.screenX, y: e.screenY };
    });

    window.addEventListener("mousemove", (e) => {
      if (!down) return;
      if (Math.abs(e.screenX - down.x) > 4 || Math.abs(e.screenY - down.y) > 4) {
        down = null;
        if (clickTimer) { clearTimeout(clickTimer); clickTimer = null; }
        // Hand off directly to native Win32 DragMove()!
        postToHost({ type: "pointer", pointer: "drag" });
      }
    });

    window.addEventListener("mouseup", (e) => {
      if (e.button !== 0 || !down) return;
      down = null;
      if (clickTimer) {
        clearTimeout(clickTimer);
        clickTimer = null;
        postToHost({ type: "pointer", pointer: "dblclick" });
      } else {
        clickTimer = setTimeout(() => {
          clickTimer = null;
          postToHost({ type: "pointer", pointer: "click" });
        }, 220);
      }
    });
  }

  function incStat(key, delta = 1) {
    if (!config.stats) config.stats = {};
    config.stats[key] = (config.stats[key] || 0) + delta;
    updateBondBadge();
    postToHost({ type: "stat", key, delta });
  }

  function updateBondBadge() {
    const s = config.stats || {};
    const score = (s.pats || 0) * 2 + (s.feeds || 0) * 3 + (s.games || 0) * 2 + Math.floor((s.minutes || 0) / 5);
    let lvl = 1;
    if (score >= 40) lvl = 5;
    else if (score >= 22) lvl = 4;
    else if (score >= 10) lvl = 3;
    else if (score >= 3) lvl = 2;
    npBond.textContent = "♥".repeat(lvl);
    npName.textContent = config.custom_name || "上杉绘梨衣";
  }

  function renderPose(pose) {
    currentPose = pose;
    if (window.EriiArt && window.EriiArt.render) {
      window.EriiArt.render(petBody, pose);
    }
  }

  function setAnim(cls) {
    petBody.className = cls || "";
  }

  function say(text, tag = "绘梨衣の小本子", duration = 5200, isGolden = false) {
    bubbleTag.textContent = tag;
    bubbleText.textContent = text;
    bubble.classList.toggle("golden", !!isGolden);
    bubble.classList.add("show");
    clearTimeout(bubbleTimer);
    bubbleTimer = setTimeout(() => {
      bubble.classList.remove("show");
      setTimeout(reportHitRects, 260);
    }, duration);
    setTimeout(reportHitRects, 50);
  }

  function resetToIdleAfter(ms) {
    clearTimeout(poseTimer);
    poseTimer = setTimeout(() => {
      if (isFarewell || angerLevel >= 4) return;
      isSleeping = false;
      glow.classList.remove("golden");
      setAnim("");
      renderPose("idle");
    }, ms);
  }

  function getHolidayGreeting() {
    if (!config.holiday_greet) return null;
    const d = new Date();
    const mmdd = `${d.getMonth() + 1}-${d.getDate()}`;
    const map = {
      "1-1": "元旦快乐！新的一年，Sakura在哪儿，绘梨衣就在哪儿~",
      "4-24": "今天是 04.24！和Sakura去东京天空树的纪念日，世界最暖和的地方在天空树顶上。",
      "10-1": "国庆节快乐！今天可以一整天和绘梨衣一起打Switch啦~",
      "10-31": "万圣节快乐！不给章鱼烧的话，小怪兽就要捣蛋啦~",
      "12-25": "圣诞快乐！小黄鸭戴上了圣诞帽，绘梨衣把最甜的大福分给你~"
    };
    return map[mmdd] || null;
  }

  function getTimeGreeting() {
    const h = new Date().getHours();
    if (h < 5) return "凌晨啦…夜深人静，绘梨衣和小黄鸭陪着你，早点睡哦~";
    if (h < 9) return "早安！新的一天，和小黄鸭一起出发吧~";
    if (h < 12) return "上午好！绘梨衣の桌面元气满满~";
    if (h < 14) return "中午啦，午饭吃章鱼烧还是草莓大福好呢？";
    if (h < 18) return "下午好~ 阳光暖呼呼的，要不要陪绘梨衣打一局Switch？";
    if (h < 22) return "晚上好，今天辛苦啦！摸摸头充充电吧~";
    return "夜深啦，小怪兽也要早点休息哦~";
  }

  // ---- Particle Engine ----
  const particles = [];

  function resizeCanvas() {
    const dpr = window.devicePixelRatio || 1;
    canvas.width = Math.max(1, Math.floor(window.innerWidth * dpr));
    canvas.height = Math.max(1, Math.floor(window.innerHeight * dpr));
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  }

  function spawnParticle(kind, x, y) {
    const w = window.innerWidth;
    const h = window.innerHeight;
    if (kind === "sakura") {
      particles.push({
        kind, x: x ?? Math.random() * w, y: y ?? -10,
        vx: -0.45 - Math.random() * 0.55, vy: 0.7 + Math.random() * 0.8,
        rot: Math.random() * Math.PI * 2, vrot: (Math.random() - 0.5) * 0.05,
        size: 5 + Math.random() * 4.5, alpha: 0.85, life: 1, decay: 0.0024
      });
    } else if (kind === "heart") {
      particles.push({
        kind, x: x ?? w * 0.5 + (Math.random() - 0.5) * 90, y: y ?? h * 0.5 + (Math.random() - 0.5) * 40,
        vx: (Math.random() - 0.5) * 0.8, vy: -1.2 - Math.random() * 1.1,
        size: 9 + Math.random() * 6, alpha: 1, life: 1, decay: 0.016,
        color: Math.random() > 0.4 ? "#ff5c7c" : "#ffb3c6"
      });
    } else if (kind === "sparkle" || kind === "gold") {
      particles.push({
        kind, x: x ?? w * 0.5 + (Math.random() - 0.5) * 140, y: y ?? h * 0.55 + (Math.random() - 0.5) * 110,
        vx: (Math.random() - 0.5) * 1.4, vy: -0.8 - Math.random() * 1.2,
        size: 4 + Math.random() * 5, alpha: 1, life: 1, decay: 0.02,
        color: kind === "gold" ? "#ffd24c" : "#ffe699"
      });
    } else if (kind === "steam") {
      particles.push({
        kind, x: x ?? w * 0.5 + (Math.random() - 0.5) * 70, y: y ?? h * 0.36,
        vx: (Math.random() - 0.5) * 0.9, vy: -1.4 - Math.random() * 0.8,
        size: 8 + Math.random() * 7, alpha: 0.78, life: 1, decay: 0.02
      });
    } else if (kind === "zzz") {
      particles.push({
        kind, x: x ?? w * 0.62, y: y ?? h * 0.46,
        vx: 0.35, vy: -0.65, size: 11 + Math.random() * 4, alpha: 0.9, life: 1, decay: 0.012
      });
    } else if (kind === "tear") {
      particles.push({
        kind, x: x ?? w * 0.5 + (Math.random() - 0.5) * 70, y: y ?? h * 0.52,
        vx: (Math.random() - 0.5) * 2.2, vy: -1.4 + Math.random() * 0.8,
        size: 6, alpha: 0.95, life: 1, decay: 0.025
      });
    }
  }

  function burst(kind, count) {
    for (let i = 0; i < count; i++) {
      setTimeout(() => spawnParticle(kind), i * 50);
    }
  }

  function drawStar(c, x, y, r) {
    c.beginPath();
    for (let i = 0; i < 4; i++) {
      const a = (i * Math.PI) / 2;
      c.lineTo(x + Math.cos(a) * r, y + Math.sin(a) * r);
      c.lineTo(x + Math.cos(a + Math.PI / 4) * (r * 0.32), y + Math.sin(a + Math.PI / 4) * (r * 0.32));
    }
    c.closePath();
    c.fill();
  }

  function drawHeart(c, x, y, s) {
    c.beginPath();
    c.moveTo(x, y + s * 0.3);
    c.bezierCurveTo(x - s * 0.6, y - s * 0.25, x - s * 0.55, y - s * 0.85, x, y - s * 0.35);
    c.bezierCurveTo(x + s * 0.55, y - s * 0.85, x + s * 0.6, y - s * 0.25, x, y + s * 0.3);
    c.fill();
  }

  let frameCount = 0;
  function tickParticles() {
    frameCount++;
    if (config.power_save && frameCount % 2 !== 0) {
      requestAnimationFrame(tickParticles);
      return;
    }
    ctx.clearRect(0, 0, window.innerWidth, window.innerHeight);

    const idleSec = (Date.now() - lastInteraction) / 1000;
    const allowAmbient = !config.power_save || idleSec < 12;

    if (config.sakura && allowAmbient && frameCount % 28 === 0 && particles.length < 32) {
      spawnParticle("sakura");
    }
    if (isSleeping && frameCount % 55 === 0) spawnParticle("zzz");
    if (currentPose === "golden_eyes" && frameCount % 9 === 0) spawnParticle("gold");
    if (angerLevel === 3 && frameCount % 10 === 0) spawnParticle("steam");

    for (let i = particles.length - 1; i >= 0; i--) {
      const p = particles[i];
      p.x += p.vx;
      p.y += p.vy;
      if (p.kind === "sakura") {
        p.x += Math.sin(frameCount * 0.03 + i) * 0.35;
        p.rot += p.vrot;
      } else if (p.kind === "tear") {
        p.vy += 0.12;
      } else if (p.kind === "steam") {
        p.size += 0.18;
      }
      p.life -= p.decay;
      if (p.life <= 0 || p.y > window.innerHeight + 20) {
        particles.splice(i, 1);
        continue;
      }
      ctx.save();
      ctx.globalAlpha = Math.max(0, p.alpha * p.life);
      if (p.kind === "sakura") {
        ctx.translate(p.x, p.y);
        ctx.rotate(p.rot);
        ctx.fillStyle = "#ffb7c8";
        ctx.beginPath();
        ctx.ellipse(0, 0, p.size, p.size * 0.58, 0, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = "#ffdbe4";
        ctx.beginPath();
        ctx.ellipse(-p.size * 0.2, -p.size * 0.1, p.size * 0.45, p.size * 0.22, 0, 0, Math.PI * 2);
        ctx.fill();
      } else if (p.kind === "heart") {
        ctx.fillStyle = p.color;
        drawHeart(ctx, p.x, p.y, p.size);
      } else if (p.kind === "sparkle" || p.kind === "gold") {
        ctx.fillStyle = p.color;
        drawStar(ctx, p.x, p.y, p.size);
      } else if (p.kind === "steam") {
        ctx.fillStyle = "rgba(255, 240, 242, 0.85)";
        ctx.beginPath();
        ctx.arc(p.x, p.y, p.size * 0.5, 0, Math.PI * 2);
        ctx.fill();
      } else if (p.kind === "zzz") {
        ctx.fillStyle = "#7b4b7a";
        ctx.font = `700 ${p.size}px sans-serif`;
        ctx.fillText("Z", p.x, p.y);
      } else if (p.kind === "tear") {
        ctx.fillStyle = "#7fd4ff";
        ctx.beginPath();
        ctx.arc(p.x, p.y, p.size * 0.5, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.restore();
    }
    requestAnimationFrame(tickParticles);
  }

  // ---- Hit Region Sync ----
  function computeHitRects() {
    if (dockedSide) {
      const w = window.innerWidth;
      const h = window.innerHeight;
      const stripW = Math.round(w * (dockPeek ? 0.56 : 0.42));
      const stripH = 204;
      const y = Math.max(0, h - stripH);
      const x = dockedSide === "right" ? Math.max(0, w - stripW) : 0;
      return [{ x, y, w: stripW, h: stripH }];
    }
    const rects = [];
    const addEl = (el, pad = 4) => {
      if (!el) return;
      const r = el.getBoundingClientRect();
      if (r.width > 2 && r.height > 2) {
        rects.push({
          x: Math.max(0, Math.floor(r.left - pad)),
          y: Math.max(0, Math.floor(r.top - pad)),
          w: Math.ceil(r.width + pad * 2),
          h: Math.ceil(r.height + pad * 2)
        });
      }
    };
    addEl(petBody, 4);
    if (config.nameplate && !nameplate.classList.contains("off")) addEl(nameplate, 4);
    if (bubble.classList.contains("show")) addEl(bubble, 5);
    return rects;
  }

  function reportHitRects() {
    postToHost({ type: "hit_rects", rects: computeHitRects() });
  }

  // ---- Natural Blinking, Autonomous Idle & Break Reminders ----
  setInterval(() => {
    if (currentPose === "idle" && !isSleeping && !isFarewell && angerLevel === 0 && !dockedSide) {
      renderPose("blink");
      setTimeout(() => {
        if (currentPose === "blink") renderPose("idle");
      }, 170);
    }
  }, 4200);

  setInterval(() => {
    if (isFarewell || dockedSide) return;
    const now = Date.now();
    const hour = new Date().getHours();
    const quietNight = hour >= 23 || hour < 7;

    // Sedentary & water break reminders (CrossPet-style!)
    if (!quietNight && angerLevel < 3) {
      if (config.sit_remind && (now - lastSitAt) >= (config.sit_every || 45) * 60000) {
        lastSitAt = now;
        renderPose("stretch");
        setAnim("anim-happy");
        burst("sparkle", 6);
        say(pick(QUOTES.sit_remind), "久坐提醒 ❀", 12000);
        resetToIdleAfter(10000);
        return;
      }
      if (config.water_remind && (now - lastWaterAt) >= (config.water_every || 60) * 60000) {
        lastWaterAt = now;
        renderPose("drink");
        setAnim("anim-happy");
        burst("sparkle", 6);
        say(pick(QUOTES.water_remind), "喝水提醒 💧", 12000);
        resetToIdleAfter(10000);
        return;
      }
    }

    const idleSec = (now - lastInteraction) / 1000;
    if (!config.no_sleep && idleSec > 600 && !isSleeping && angerLevel === 0) {
      isSleeping = true;
      renderPose("sleeping");
      setAnim("anim-sleep");
      say(pick(QUOTES.sleep), "绘梨衣睡着了…", 5000);
      return;
    }
    if (config.auto_idle && !isSleeping && currentPose === "idle" && angerLevel === 0 && idleSec > 20) {
      const pool = ["gaming", "ducky", "sakura", "notebook", "eating", "stretch", "drink"];
      const act = pick(pool);
      if (act === "eating") window.EriiAPI.feed("takoyaki", true);
      else if (act === "drink") window.EriiAPI.feed("milk", true);
      else window.EriiAPI.action(act, true);
    }
  }, 24000);

  nameplate.addEventListener("click", (e) => {
    e.stopPropagation();
    postToHost({ type: "open_notebook" });
  });

  // ---- Public API ----
  window.EriiAPI = {
    getHitRects: computeHitRects,

    init(cfg) {
      this.updateConfig(cfg);
      resizeCanvas();
      renderPose("idle");
      updateBondBadge();
      const holiday = getHolidayGreeting();
      const greet = holiday || (config.time_greet !== false ? getTimeGreeting() : "Sakura最好了。");
      setTimeout(() => {
        say(greet, holiday ? "节日快乐 ❀" : "绘梨衣の小本子", 5800);
        burst("sakura", 8);
        reportHitRects();
      }, 350);
    },

    updateConfig(cfg) {
      config = Object.assign(config, cfg || {});
      glow.classList.toggle("off", !config.glow);
      nameplate.classList.toggle("off", !config.nameplate);
      document.documentElement.style.setProperty("--text-scale", String(config.text_scale || 1.0));
      updateBondBadge();
      setTimeout(reportHitRects, 80);
    },

    setScale() {
      resizeCanvas();
      setTimeout(reportHitRects, 100);
    },

    setYield(on) {
      stage.classList.toggle("yield", !!on);
    },

    setDocked(side) {
      dockedSide = side || null;
      dockPeek = false;
      stage.classList.remove("dock-left", "dock-right", "peek");
      if (dockedSide === "left") {
        stage.classList.add("dock-left");
        bubble.classList.remove("show");
        setAnim("");
        renderPose("edge_left");
      } else if (dockedSide === "right") {
        stage.classList.add("dock-right");
        bubble.classList.remove("show");
        setAnim("");
        renderPose("edge_right");
      } else {
        setAnim("");
        renderPose("idle");
      }
      setTimeout(reportHitRects, 80);
    },

    setPeek(on) {
      const want = !!on;
      if (!dockedSide || want === dockPeek) return;
      dockPeek = want;
      stage.classList.toggle("peek", want);
      if (dockedSide === "left") {
        renderPose(want ? "edge_left_peek" : "edge_left");
      } else if (dockedSide === "right") {
        renderPose(want ? "edge_right_peek" : "edge_right");
      }
      setTimeout(reportHitRects, 80);
    },

    // CrossPet-style 4-stage shake-anger progression!
    shaken() {
      if (isFarewell || !config.shake_anger) return;
      lastInteraction = Date.now();
      isSleeping = false;
      incStat("shakes");
      angerLevel = Math.min(4, angerLevel + 1);
      clearTimeout(angerCoolTimer);

      if (angerLevel === 1) {
        renderPose("shy_cry");
        setAnim("anim-shake");
        burst("tear", 4);
        say(pick(QUOTES.dizzy), "呜哇…晕乎乎 >_<", 4200);
        resetToIdleAfter(4000);
        angerCoolTimer = setTimeout(() => { angerLevel = 0; }, 12000);
      } else if (angerLevel === 2) {
        renderPose("shy_cry");
        setAnim("anim-shake");
        burst("steam", 5);
        say(pick(QUOTES.puffed), "不耐烦鼓脸！", 4400);
        resetToIdleAfter(4200);
        angerCoolTimer = setTimeout(() => { angerLevel = 0; }, 15000);
      } else if (angerLevel === 3) {
        renderPose("golden_eyes");
        setAnim("anim-redhot");
        glow.classList.add("golden");
        burst("steam", 12);
        burst("gold", 10);
        say(pick(QUOTES.redhot), "✦ 红温冒蒸汽！！ ✦", 5200, true);
        clearTimeout(poseTimer);
        poseTimer = setTimeout(() => {
          angerLevel = 4;
          glow.classList.remove("golden");
          renderPose("shy_cry");
          setAnim("anim-sulk");
          say(pick(QUOTES.sulk), "赌气中…（摸摸头哄好）", 7000);
        }, 4200);
      } else {
        renderPose("shy_cry");
        setAnim("anim-sulk");
        say(pick(QUOTES.sulk), "赌气中…（摸摸头哄好）", 6000);
      }
    },

    action(kind, quiet = false) {
      if (isFarewell) return;
      if (!quiet) lastInteraction = Date.now();
      isSleeping = false;
      glow.classList.remove("golden");

      // Patting while sulking/angry forgives her!
      if (kind === "pat" && angerLevel >= 3) {
        angerLevel = 0;
        clearTimeout(angerCoolTimer);
        incStat("pats");
        incStat("forgiven");
        renderPose("happy");
        setAnim("anim-pat");
        burst("heart", 10);
        burst("sparkle", 6);
        say(pick(QUOTES.forgiven), "哄好啦 ♥", 4800);
        resetToIdleAfter(3800);
        return;
      }

      if (kind === "pat") {
        angerLevel = 0;
        incStat("pats");
        if (dockedSide) {
          // CrossPet-style click reaction while docked on screen edge!
          renderPose(dockedSide === "left" ? "edge_left_peek" : "edge_right_peek");
          setAnim("");
          void petBody.offsetWidth;
          setAnim("anim-edge-pat");
          burst("heart", 8);
          burst("sparkle", 4);
          say(pick(QUOTES.pat), "贴边被摸头啦 ♥", 3600);
          clearTimeout(poseTimer);
          poseTimer = setTimeout(() => {
            if (!dockedSide) return;
            setAnim("");
            renderPose(dockedSide === "left" ? (dockPeek ? "edge_left_peek" : "edge_left") : (dockPeek ? "edge_right_peek" : "edge_right"));
          }, 3000);
          return;
        }
        renderPose("happy");
        setAnim("anim-pat");
        burst("heart", 7);
        burst("sparkle", 4);
        say(pick(QUOTES.pat), "绘梨衣好开心 ♥", 4200);
        resetToIdleAfter(3400);
      } else if (kind === "stretch") {
        renderPose("stretch");
        setAnim("");
        burst("sparkle", 5);
        say("伸个大懒腰——嗯！舒服多啦~", "伸懒腰 ❀", 4600);
        resetToIdleAfter(5500);
      } else if (kind === "poke") {
        incStat("pokes");
        pokeStreak++;
        clearTimeout(pokeResetTimer);
        pokeResetTimer = setTimeout(() => { pokeStreak = 0; }, 8000);
        if (pokeStreak >= 5) {
          pokeStreak = 0;
          this.action("golden_eyes");
          return;
        }
        renderPose("shy_cry");
        setAnim("anim-pat");
        burst("tear", 3);
        say(pick(QUOTES.poke), "绘梨衣的小抗议", 3800);
        resetToIdleAfter(3200);
      } else if (kind === "shake") {
        this.shaken();
      } else if (kind === "notebook") {
        renderPose("notebook");
        setAnim("");
        burst("sparkle", 5);
        say(pick(QUOTES.notebook), "绘梨衣の小本子", 6000);
        resetToIdleAfter(5800);
      } else if (kind === "gaming") {
        if (!quiet) incStat("games");
        renderPose("gaming");
        setAnim("anim-happy");
        burst("sparkle", 6);
        say(pick(QUOTES.gaming), "Switch时间", 5400);
        resetToIdleAfter(9000);
      } else if (kind === "ducky") {
        if (!quiet) incStat("games");
        renderPose("ducky");
        setAnim("");
        burst("heart", 4);
        say(pick(QUOTES.ducky), "小黄鸭时间", 5200);
        resetToIdleAfter(9000);
      } else if (kind === "sakura") {
        renderPose("sakura");
        setAnim("");
        burst("sakura", 16);
        say(pick(QUOTES.sakura), "樱花雨 ❀", 5600);
        resetToIdleAfter(9000);
      } else if (kind === "sleep") {
        isSleeping = true;
        renderPose("sleeping");
        setAnim("anim-sleep");
        say(pick(QUOTES.sleep), "呼呼大睡", 5000);
      } else if (kind === "golden_eyes") {
        incStat("golden_eyes");
        renderPose("golden_eyes");
        setAnim("anim-golden");
        glow.classList.add("golden");
        burst("gold", 16);
        say(pick(QUOTES.golden_eyes), "✦ 言灵 · 审判 ✦", 5600, true);
        resetToIdleAfter(5400);
      } else if (kind === "happy") {
        renderPose("happy");
        setAnim("anim-happy");
        burst("heart", 5);
        resetToIdleAfter(2400);
      }
    },

    feed(foodId, quiet = false) {
      if (isFarewell) return;
      if (!quiet) {
        lastInteraction = Date.now();
        incStat("feeds");
      }
      isSleeping = false;
      glow.classList.remove("golden");
      const foodPose =
        foodId === "milk" ? "drink" :
        foodId === "daifuku" ? "daifuku" :
        foodId === "cotton_candy" ? "cotton_candy" :
        "eating";
      renderPose(foodPose);
      setAnim("anim-happy");
      burst("heart", 5);
      burst("sparkle", 6);
      say(QUOTES.foods[foodId] || "好好吃！谢谢你~", "投喂成功 ✿", 4800);
      resetToIdleAfter(5000);
    },

    farewell() {
      isFarewell = true;
      dockedSide = null;
      stage.classList.remove("dock-left", "dock-right", "peek");
      renderPose("bye");
      setAnim("anim-farewell");
      burst("sakura", 12);
      say("拜拜~ 下次见哦，Sakura！", "绘梨衣挥挥手", 1400);
    }
  };

  window.addEventListener("resize", () => {
    resizeCanvas();
    reportHitRects();
  });

  resizeCanvas();
  requestAnimationFrame(tickParticles);
})();
