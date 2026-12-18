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
    skin: "default",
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
    fullscreen_hide: true,
    hide_hotkey: "P",
    docked: null,
    stats: { pats: 0, pokes: 0, feeds: 0, games: 0, golden_eyes: 0, shakes: 0, forgiven: 0, minutes: 0 }
  };

  let currentPose = "idle";
  let initialized = false;
  let pokeStreak = 0;
  let pokeResetTimer = null;
  let bubbleTimer = null;
  let poseTimer = null;
  let lastInteraction = Date.now();
  let isSleeping = false;
  let isFarewell = false;
  let dockedSide = null;
  let dockPeek = false;
  let dockActionOut = false;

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
    pat_xiyue: [
      "唔…掌心暖暖的，比月光还要温柔呢~",
      "灵蝶也停下来蹭你的手指啦，Sakura ♥",
      "再多摸一下嘛…绘梨衣会安静守着你的。"
    ],
    pat_summer: [
      "嘻嘻~ 海盗船长帽都要被你摸歪啦！",
      "晴空下被摸摸头…今天也是满分好心情 ♥",
      "鸭鸭说，被喜欢的人摸头会带来好天气哦！"
    ],
    forgiven: [
      "哼…看在摸摸头这么温柔的份上，原谅你啦 ♥",
      "好吧好吧…下次不许再甩绘梨衣和小黄鸭了哦！",
      "唔…原谅你了，Sakura最好了。"
    ],
    forgiven_xiyue: [
      "哼…看在摸摸头这么温柔的份上，原谅你啦 ♥",
      "好吧好吧…下次不许再把绘梨衣晃来晃去了哦！",
      "唔…原谅你了，Sakura最好了。"
    ],
    poke: [
      "唔…戳绘梨衣干嘛呀？",
      "痒痒的…小黄鸭要歪掉啦！",
      "不要一直戳啦，绘梨衣会记在小本子上的哦。",
      "唔！(鼓脸) 再戳就要生气啦…"
    ],
    poke_xiyue: [
      "唔…戳绘梨衣干嘛呀？",
      "痒痒的…蝶翼耳饰都要被戳歪啦！",
      "不要一直戳啦，灵蝶会悄悄记下来的哦。",
      "唔！(鼓脸) 再戳就要生气啦…"
    ],
    poke_summer: [
      "喂喂！别戳船长啦，小心我拿水枪滋你哦！",
      "痒痒的…船长帽上的小黄鸭都要晃歪啦！",
      "再一直戳下去，海盗绘梨衣就要发射水柱反击啦！"
    ],
    dizzy: [
      "呜哇…天旋地转啦，小黄鸭快掉下来了！",
      "晕乎乎的…慢一点慢一点 >_<"
    ],
    dizzy_xiyue: [
      "呜哇…天旋地转啦，额间蝶链都要晃晕了！",
      "晕乎乎的…慢一点慢一点 >_<"
    ],
    puffed: [
      "唔！(鼓脸) 不要再摇绘梨衣了啦！",
      "小黄鸭都被晃晕了，绘梨衣要生气了哦！"
    ],
    puffed_xiyue: [
      "唔！(鼓脸) 不要再摇绘梨衣啦，灵蝶都要飞散了！",
      "再晃下去袖摆都要缠在一起啦，绘梨衣要生气了哦！"
    ],
    redhot: [
      "红温了！！再摇真的要放言灵·审判了哦！！",
      "呼——冒蒸汽啦！绘梨衣真的生气啦！！"
    ],
    redhot_xiyue: [
      "红温了！！再摇真的要施展敕月审判了哦！！",
      "呼——冒蒸汽啦！绘梨衣真的生气啦！！"
    ],
    sulk: [
      "（背过身赌气）……不理你了，摸摸头才哄得好。",
      "哼…小怪兽生气了，快摸摸头哄哄绘梨衣…"
    ],
    sulk_xiyue: [
      "（背过身赌气）……不理你了，摸摸头才哄得好。",
      "哼…连灵蝶都不理你了，快摸摸头哄哄绘梨衣…"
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
    sleep_xiyue: [
      "抱着小白龙轻眠一会儿…晚安，Sakura…",
      "Zzz…小白龙暖呼呼的，梦里也有温柔月光…"
    ],
    sleep_summer: [
      "趴在小黄鸭泳圈上打个盹…Zzz…",
      "呼…海风软绵绵的，泳圈好舒服…晚安…"
    ],
    golden_eyes: [
      "言灵·审判！……开玩笑的，绘梨衣才舍不得凶你。",
      "黄金瞳亮起来了！如果世界不喜欢你，那世界就是我的敌人！"
    ],
    golden_eyes_xiyue: [
      "黄金瞳绽放，汐月为契——言灵·审判，替你涤尽一切烦扰！",
      "鎏金龙瞳亮起…若世界不喜欢你，那这片月域便由我来颠覆！"
    ],
    golden_eyes_summer: [
      "黄金瞳开启——海盗船长的言灵·审判！不准欺负 Sakura！",
      "炽金龙瞳觉醒！就算在夏日海风里，敢惹你不开心的人也会被审判哦！"
    ],
    xiyue_dragon: [
      "敕月审判——白龙会替我守住这片桌面，也会守住你。",
      "白金龙灵苏醒啦，别怕，它只听绘梨衣的话。",
      "月辉垂落，龙灵相伴…今天的愿望，一定都会实现。"
    ],
    xiyue_butterfly: [
      "胧月蝶舞…接住这只发光的小蝴蝶吧，它会带来好梦。",
      "灵蝶绕着指尖轻轻飞呀飞，像月光落在了手上~",
      "翩翩蝶影随风起，Sakura 喜欢这只发光蝶吗？"
    ],
    summer_watergun: [
      "滋水攻击！海盗船长绘梨衣瞄准你啦——Biubiu！",
      "咻咻——夏日冰爽水枪！凉快一下，不准躲哦！",
      "水花四溅！大热天有海盗绘梨衣为你降温~"
    ],
    summer_float: [
      "趴在小黄鸭泳圈上飘呀飘，海风暖呼呼的好舒服！",
      "嘎嘎~ 鸭鸭船长宣布：现在进入海边摸鱼时间！",
      "小黄鸭泳圈借你靠一半，我们一起在桌面上漂浮吧~"
    ],
    skin_switch: {
      default: "换回经典红白巫女服啦！要陪绘梨衣打 Switch 还是看樱花？",
      xiyue: "换上「汐月神枢」啦~ 鎏金月眸与灵蝶相伴，请多指教！",
      summer: "换上「夏日小黄鸭海盗」啦！船长绘梨衣拿着水枪出航咯！"
    },
    sit_remind: [
      "坐了好久啦！站起来伸个懒腰，和小黄鸭一起活动一下吧~",
      "久坐提醒：起身走两步，看看窗外吧，绘梨衣在这里等你哦！"
    ],
    sit_remind_xiyue: [
      "坐了好久啦！站起来舒展一下肩膀，像灵蝶一样轻松活动吧~",
      "久坐提醒：起身走两步看看窗外吧，绘梨衣在这里等你哦！"
    ],
    water_remind: [
      "咕嘟咕嘟~ 该喝口水啦！不要忘记补充水分哦~",
      "喝水时间到！绘梨衣提醒你喝一杯温水~"
    ],
    foods: {
      takoyaki: "是热乎乎的章鱼烧！啊呜——好好吃！",
      daifuku: "草莓大福甜甜的，绘梨衣最喜欢了~",
      milk: "咕嘟咕嘟…热牛奶暖到心里啦！",
      cotton_candy: "像云朵一样的樱花棉花糖，入口即化~"
    },
    foods_xiyue: {
      takoyaki: "热乎乎的章鱼烧真香呀…灵蝶也被香味吸引过来啦！",
      daifuku: "软绵绵的草莓大福，比月光还要甜呢~",
      milk: "捧着月纹暖杯喝热牛奶…心里暖洋洋的~",
      cotton_candy: "像胧月云雾一样轻软甜甜的~"
    },
    foods_summer: {
      takoyaki: "坐在小黄鸭泳圈上吃热乎乎的章鱼烧，海风配美味满分！",
      daifuku: "飘在泳圈上啃甜甜的草莓大福，鸭鸭也在眼巴巴看着呢~",
      milk: "咕嘟咕嘟~ 坐在泳圈里捧着鸭鸭杯喝热牛奶，超舒服！",
      cotton_candy: "像晴空云朵一样的甜甜棉花糖，一口咬下去超满足~"
    }
  };

  function pick(arr) {
    return arr[Math.floor(Math.random() * arr.length)];
  }

  function pickSkinQuote(baseKey) {
    const sk = activeSkin().id;
    const alt = QUOTES[`${baseKey}_${sk}`];
    return pick(alt || QUOTES[baseKey]);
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
    if (score >= 55) lvl = 5;
    else if (score >= 30) lvl = 4;
    else if (score >= 15) lvl = 3;
    else if (score >= 4) lvl = 2;
    npBond.textContent = "♥".repeat(lvl);
    npName.textContent = config.custom_name || "上杉绘梨衣";
  }

  function activeSkin() {
    if (window.EriiArt && window.EriiArt.getSkin) {
      return window.EriiArt.getSkin(config.skin || "default");
    }
    return { id: "default", particleKind: "sakura", glowClass: "", idleAnim: "", hasBlink: true };
  }

  function idleAnimClass() {
    return activeSkin().idleAnim || "";
  }

  function applySkinClasses() {
    const skin = activeSkin();
    glow.classList.remove("skin-xiyue", "skin-summer");
    if (skin.glowClass) glow.classList.add(skin.glowClass);
    if (window.EriiArt && window.EriiArt.setSkin) {
      window.EriiArt.setSkin(skin.id);
    }
  }

  function renderPose(pose) {
    currentPose = pose;
    if (window.EriiArt && window.EriiArt.render) {
      window.EriiArt.render(petBody, pose, config.skin || "default");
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

  function applyDockedVisual() {
    if (!dockedSide || dockActionOut) return;
    stage.classList.remove("dock-left", "dock-right", "peek");
    stage.classList.add(dockedSide === "left" ? "dock-left" : "dock-right");
    if (dockPeek) stage.classList.add("peek");
    setAnim("");
    renderPose(dockedSide === "left" ? (dockPeek ? "edge_left_peek" : "edge_left") : (dockPeek ? "edge_right_peek" : "edge_right"));
    reportHitRects();
    setTimeout(reportHitRects, 80);
  }

  function popOutForDockedAction() {
    if (!dockedSide) return;
    dockActionOut = true;
    stage.classList.remove("dock-left", "dock-right", "peek");
    setTimeout(reportHitRects, 60);
  }

  function resetToIdleAfter(ms) {
    clearTimeout(poseTimer);
    poseTimer = setTimeout(() => {
      if (isFarewell || angerLevel >= 4) return;
      isSleeping = false;
      dockActionOut = false;
      glow.classList.remove("golden");
      if (dockedSide) {
        applyDockedVisual();
      } else {
        setAnim(idleAnimClass());
        renderPose("idle");
        reportHitRects();
      }
    }, ms);
  }

  function getHolidayGreeting() {
    if (!config.holiday_greet) return null;
    const sid = activeSkin().id;
    const d = new Date();
    const mmdd = `${d.getMonth() + 1}-${d.getDate()}`;
    const map = {
      "1-1": "元旦快乐！新的一年，Sakura在哪儿，绘梨衣就在哪儿~",
      "4-24": "今天是 04.24！和Sakura去东京天空树的纪念日，世界最暖和的地方在天空树顶上。",
      "10-1": sid === "xiyue" ? "国庆节快乐！今天可以一整天由汐月绘梨衣和灵蝶陪着你啦~" : "国庆节快乐！今天可以一整天和绘梨衣一起打Switch啦~",
      "10-31": "万圣节快乐！不给章鱼烧的话，小怪兽就要捣蛋啦~",
      "12-25": sid === "xiyue" ? "圣诞快乐！月光落在窗边，绘梨衣把最甜的草莓大福分给你~" : "圣诞快乐！小黄鸭戴上了圣诞帽，绘梨衣把最甜的大福分给你~"
    };
    return map[mmdd] || null;
  }

  function getTimeGreeting() {
    const sid = activeSkin().id;
    const h = new Date().getHours();
    if (sid === "xiyue") {
      if (h < 5) return "凌晨啦…夜深人静，绘梨衣和温柔月光陪着你，早点睡哦~";
      if (h < 9) return "早安！新的一天，和发光灵蝶一起出发吧~";
      if (h < 12) return "上午好！今天汐月绘梨衣也会安静守在桌面上陪你~";
      if (h < 14) return "中午啦，午饭吃章鱼烧还是草莓大福好呢？";
      if (h < 18) return "下午好~ 阳光暖呼呼的，要不要看绘梨衣唤出灵蝶？";
      if (h < 22) return "晚上好，今天辛苦啦！摸摸头充充电吧~";
      return "夜深啦，快和绘梨衣一起休息吧~";
    }
    if (sid === "summer") {
      if (h < 5) return "凌晨啦…夜风凉凉的，海盗绘梨衣也准备抱泳圈睡觉啦~";
      if (h < 9) return "早安！海风与小黄鸭都准备好了，元气出航！";
      if (h < 12) return "上午好！今天要陪小黄鸭船长一起巡航桌面吗~";
      if (h < 14) return "中午啦，午饭吃章鱼烧还是冰镇草莓大福好呢？";
      if (h < 18) return "下午好~ 太阳晒得暖呼呼的，小心船长的水枪突袭哦！";
      if (h < 22) return "晚上好，今天辛苦啦！摸摸头充充电吧~";
      return "夜深啦，小海盗也要早点休息哦~";
    }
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
    } else if (kind === "moon_butterfly") {
      particles.push({
        kind,
        x: x ?? Math.random() * w,
        y: y ?? h * (0.35 + Math.random() * 0.55),
        vx: (Math.random() - 0.5) * 0.7,
        vy: -0.45 - Math.random() * 0.55,
        size: 5 + Math.random() * 4,
        phase: Math.random() * Math.PI * 2,
        alpha: 0.9,
        life: 1,
        decay: 0.004,
        color: Math.random() > 0.35 ? "#ffd480" : "#ffb5a8"
      });
    } else if (kind === "bubble") {
      particles.push({
        kind,
        x: x ?? Math.random() * w,
        y: y ?? h + 6,
        vx: (Math.random() - 0.5) * 0.5,
        vy: -0.7 - Math.random() * 0.75,
        size: 4 + Math.random() * 6,
        alpha: 0.85,
        life: 1,
        decay: 0.0035
      });
    } else if (kind === "splash") {
      particles.push({
        kind,
        x: x ?? w * 0.38 + (Math.random() - 0.5) * 28,
        y: y ?? h * 0.54 + (Math.random() - 0.5) * 20,
        vx: -1.6 - Math.random() * 2.4,
        vy: -1.2 - Math.random() * 1.4,
        size: 3.5 + Math.random() * 3.5,
        alpha: 0.95,
        life: 1,
        decay: 0.024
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
      spawnParticle(activeSkin().particleKind || "sakura");
    }
    if (isSleeping && frameCount % 55 === 0) spawnParticle("zzz");
    if ((currentPose === "golden_eyes" || currentPose === "xiyue_dragon") && frameCount % 9 === 0) spawnParticle("gold");
    if (angerLevel === 3 && frameCount % 10 === 0) spawnParticle("steam");

    for (let i = particles.length - 1; i >= 0; i--) {
      const p = particles[i];
      p.x += p.vx;
      p.y += p.vy;
      if (p.kind === "sakura" || p.kind === "moon_butterfly" || p.kind === "bubble") {
        p.x += Math.sin(frameCount * 0.03 + i) * 0.35;
        if (p.vrot) p.rot += p.vrot;
      } else if (p.kind === "tear" || p.kind === "splash") {
        p.vy += 0.12;
      } else if (p.kind === "steam") {
        p.size += 0.18;
      }
      p.life -= p.decay;
      if (p.life <= 0 || p.y > window.innerHeight + 20 || p.y < -25) {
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
      } else if (p.kind === "moon_butterfly") {
        const flap = 0.28 + 0.72 * Math.abs(Math.sin(frameCount * 0.22 + p.phase));
        const s = p.size * 1.15;
        ctx.translate(p.x, p.y);
        ctx.rotate(p.vx * 0.35 - 0.12);
        ctx.fillStyle = p.color;
        ctx.strokeStyle = "rgba(255, 248, 225, 0.85)";
        ctx.lineWidth = 0.7;
        for (const dir of [-1, 1]) {
          // Pointed upper forewing
          ctx.beginPath();
          ctx.moveTo(0, -s * 0.12);
          ctx.bezierCurveTo(dir * s * 0.65 * flap, -s * 0.95, dir * s * 1.35 * flap, -s * 0.35, dir * s * 0.85 * flap, s * 0.12);
          ctx.closePath();
          ctx.fill();
          ctx.stroke();
          // Smaller rounded lower hindwing
          ctx.beginPath();
          ctx.moveTo(0, s * 0.04);
          ctx.bezierCurveTo(dir * s * 0.75 * flap, s * 0.12, dir * s * 0.62 * flap, s * 0.78, 0, s * 0.35);
          ctx.closePath();
          ctx.fill();
        }
        ctx.fillStyle = "rgba(180, 110, 60, 0.85)";
        ctx.fillRect(-0.6, -s * 0.32, 1.2, s * 0.68);
      } else if (p.kind === "bubble") {
        ctx.strokeStyle = "rgba(130, 218, 255, 0.85)";
        ctx.fillStyle = "rgba(215, 246, 255, 0.28)";
        ctx.lineWidth = 1.3;
        ctx.beginPath();
        ctx.arc(p.x, p.y, p.size, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();
        ctx.fillStyle = "rgba(255, 255, 255, 0.9)";
        ctx.beginPath();
        ctx.arc(p.x - p.size * 0.32, p.y - p.size * 0.32, p.size * 0.22, 0, Math.PI * 2);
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
      } else if (p.kind === "tear" || p.kind === "splash") {
        ctx.fillStyle = p.kind === "splash" ? "#4dc9ff" : "#7fd4ff";
        ctx.beginPath();
        ctx.arc(p.x, p.y, p.size * 0.55, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.restore();
    }
    requestAnimationFrame(tickParticles);
  }

  // ---- Hit Region Sync ----
  function clampHitRect(x, y, rw, rh, viewW, viewH) {
    const cx = Math.max(0, Math.min(viewW - 1, Math.floor(x)));
    const cy = Math.max(0, Math.min(viewH - 1, Math.floor(y)));
    const cw = Math.max(1, Math.min(viewW - cx, Math.ceil(x + rw) - cx));
    const ch = Math.max(1, Math.min(viewH - cy, Math.ceil(y + rh) - cy));
    return { x: cx, y: cy, w: cw, h: ch };
  }

  function computeHitRects() {
    const w = window.innerWidth || 320;
    const h = window.innerHeight || 365;
    const addEl = (rects, el, pad = 4) => {
      if (!el) return;
      const r = el.getBoundingClientRect();
      if (r.width > 2 && r.height > 2) {
        rects.push(clampHitRect(r.left - pad, r.top - pad, r.width + pad * 2, r.height + pad * 2, w, h));
      }
    };
    if (dockedSide && !dockActionOut) {
      const r = petBody.getBoundingClientRect();
      const minW = dockPeek ? 116 : 88;
      const minH = 200;
      const stripW = Math.min(w, Math.max(minW, Math.ceil((r.width > 8 ? r.width : minW) + 12)));
      const stripH = Math.min(h, Math.max(minH, Math.ceil((r.height > 8 ? r.height : minH) + 10)));
      const x = dockedSide === "right" ? Math.max(0, w - stripW) : 0;
      const y = Math.max(0, h - stripH);
      const rects = [clampHitRect(x, y, stripW, stripH, w, h)];
      if (bubble.classList.contains("show")) addEl(rects, bubble, 5);
      return rects;
    }
    const rects = [];
    addEl(rects, petBody, 6);
    if (config.nameplate && !nameplate.classList.contains("off")) addEl(rects, nameplate, 4);
    if (bubble.classList.contains("show")) addEl(rects, bubble, 5);
    if (rects.length === 0) {
      rects.push(clampHitRect(40, 120, Math.max(1, w - 80), Math.max(1, h - 120), w, h));
    }
    return rects;
  }

  function reportHitRects() {
    postToHost({ type: "hit_rects", rects: computeHitRects() });
  }

  window.addEventListener("erii-img-load", reportHitRects);
  if (typeof ResizeObserver !== "undefined") {
    new ResizeObserver(() => reportHitRects()).observe(petBody);
  }

  // ---- Natural Blinking, Autonomous Idle & Break Reminders ----
  setInterval(() => {
    if (activeSkin().hasBlink === false) return;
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
        say(pickSkinQuote("sit_remind"), "久坐提醒 ❀", 12000);
        resetToIdleAfter(10000);
        return;
      }
      if (config.water_remind && (now - lastWaterAt) >= (config.water_every || 60) * 60000) {
        lastWaterAt = now;
        renderPose("drink");
        setAnim("anim-happy");
        burst("sparkle", 6);
        say(pickSkinQuote("water_remind"), "喝水提醒 💧", 12000);
        resetToIdleAfter(10000);
        return;
      }
    }

    const idleSec = (now - lastInteraction) / 1000;
    if (!config.no_sleep && idleSec > 600 && !isSleeping && angerLevel === 0) {
      isSleeping = true;
      renderPose("sleeping");
      setAnim("anim-sleep");
      say(pickSkinQuote("sleep"), "绘梨衣睡着了…", 5000);
      return;
    }
    if (config.auto_idle && !isSleeping && currentPose === "idle" && angerLevel === 0 && idleSec > 20) {
      const skinId = activeSkin().id;
      const pool =
        skinId === "xiyue" ? ["xiyue_dragon", "xiyue_butterfly", "eating", "daifuku", "drink"] :
        skinId === "summer" ? ["summer_watergun", "summer_float", "eating", "daifuku", "drink"] :
        ["gaming", "ducky", "sakura", "notebook", "eating", "stretch", "drink"];
      const act = pick(pool);
      if (act === "eating") window.EriiAPI.feed("takoyaki", true);
      else if (act === "daifuku") window.EriiAPI.feed("daifuku", true);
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

    clickAt(x, y) {
      const target = document.elementFromPoint(x, y);
      if (target && target.closest("#nameplate") && !nameplate.classList.contains("off")) {
        postToHost({ type: "open_notebook" });
        return;
      }
      this.action("pat");
    },

    init(cfg) {
      initialized = false;
      this.updateConfig(cfg);
      initialized = true;
      resizeCanvas();
      applySkinClasses();
      updateBondBadge();
      if (config.edge_dock !== false && (config.docked === "left" || config.docked === "right")) {
        this.setDocked(config.docked);
        setTimeout(reportHitRects, 220);
        return;
      }
      dockedSide = null;
      dockPeek = false;
      dockActionOut = false;
      stage.classList.remove("dock-left", "dock-right", "peek");
      setAnim(idleAnimClass());
      renderPose("idle");
      const holiday = getHolidayGreeting();
      const greet = holiday || (config.time_greet !== false ? getTimeGreeting() : "Sakura最好了。");
      setTimeout(() => {
        say(greet, holiday ? "节日快乐 ❀" : "绘梨衣の小本子", 5800);
        burst(activeSkin().particleKind || "sakura", 8);
        reportHitRects();
      }, 350);
    },

    updateConfig(cfg) {
      const prevSkin = config.skin || "default";
      config = Object.assign(config, cfg || {});
      const nextSkin = config.skin || "default";
      applySkinClasses();
      glow.classList.toggle("off", !config.glow);
      nameplate.classList.toggle("off", !config.nameplate);
      document.documentElement.style.setProperty("--text-scale", String(config.text_scale || 1.0));
      updateBondBadge();
      if (initialized && prevSkin !== nextSkin) {
        particles.length = 0;
        isSleeping = false;
        glow.classList.remove("golden");
        if (dockedSide && !dockActionOut) {
          applyDockedVisual();
        } else {
          setAnim("anim-happy");
          renderPose("happy");
          burst(activeSkin().particleKind || "sakura", 12);
          say(QUOTES.skin_switch[nextSkin] || "换好新衣服啦~", `已切换：${activeSkin().shortName}`, 4800);
          resetToIdleAfter(3600);
        }
      }
      setTimeout(reportHitRects, 80);
    },

    setScale() {
      resizeCanvas();
      reportHitRects();
      setTimeout(reportHitRects, 80);
      setTimeout(reportHitRects, 220);
    },

    setYield(on) {
      stage.classList.toggle("yield", !!on);
    },

    setDocked(side) {
      clearTimeout(poseTimer);
      dockedSide = (side === "left" || side === "right") ? side : null;
      dockPeek = false;
      dockActionOut = false;
      isSleeping = false;
      stage.classList.remove("dock-left", "dock-right", "peek");
      if (dockedSide) {
        bubble.classList.remove("show");
        applyDockedVisual();
      } else {
        setAnim(idleAnimClass());
        renderPose("idle");
        reportHitRects();
        setTimeout(reportHitRects, 80);
      }
    },

    setPeek(on) {
      const want = !!on;
      if (!dockedSide || want === dockPeek) return;
      dockPeek = want;
      if (dockActionOut) return;
      applyDockedVisual();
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
        burst(activeSkin().id === "summer" ? "splash" : "tear", 4);
        say(pickSkinQuote("dizzy"), "呜哇…晕乎乎 >_<", 4200);
        resetToIdleAfter(4000);
        angerCoolTimer = setTimeout(() => { angerLevel = 0; }, 12000);
      } else if (angerLevel === 2) {
        renderPose("shy_cry");
        setAnim("anim-shake");
        burst("steam", 5);
        say(pickSkinQuote("puffed"), "不耐烦鼓脸！", 4400);
        resetToIdleAfter(4200);
        angerCoolTimer = setTimeout(() => { angerLevel = 0; }, 15000);
      } else if (angerLevel === 3) {
        renderPose("golden_eyes");
        setAnim("anim-redhot");
        glow.classList.add("golden");
        burst("steam", 12);
        burst("gold", 10);
        say(pickSkinQuote("redhot"), "✦ 红温冒蒸汽！！ ✦", 5200, true);
        clearTimeout(poseTimer);
        poseTimer = setTimeout(() => {
          angerLevel = 4;
          glow.classList.remove("golden");
          renderPose("shy_cry");
          setAnim("anim-sulk");
          say(pickSkinQuote("sulk"), "赌气中…（摸摸头哄好）", 7000);
        }, 4200);
      } else {
        renderPose("shy_cry");
        setAnim("anim-sulk");
        say(pickSkinQuote("sulk"), "赌气中…（摸摸头哄好）", 6000);
      }
    },

    action(kind, quiet = false) {
      if (isFarewell) return;
      if (!quiet) lastInteraction = Date.now();
      const wasSleeping = isSleeping;
      isSleeping = false;
      glow.classList.remove("golden");

      // Patting while sulking/angry forgives her!
      if (kind === "pat" && angerLevel >= 3) {
        angerLevel = 0;
        clearTimeout(angerCoolTimer);
        incStat("pats");
        incStat("forgiven");
        if (dockedSide) popOutForDockedAction();
        renderPose("happy");
        setAnim("anim-pat");
        burst("heart", 10);
        burst("sparkle", 6);
        say(pickSkinQuote("forgiven"), "哄好啦 ♥", 4800);
        resetToIdleAfter(3800);
        return;
      }

      if (kind === "pat") {
        angerLevel = 0;
        incStat("pats");
        if (dockedSide && !wasSleeping && !dockActionOut) {
          // CrossPet-style click reaction while docked on screen edge!
          renderPose(dockedSide === "left" ? "edge_left_peek" : "edge_right_peek");
          setAnim("");
          void petBody.offsetWidth;
          setAnim("anim-edge-pat");
          burst("heart", 8);
          burst("sparkle", 4);
          say(pickSkinQuote("pat"), "贴边被摸头啦 ♥", 3600);
          resetToIdleAfter(3000);
          return;
        }
        renderPose("happy");
        setAnim("anim-pat");
        burst("heart", 7);
        burst("sparkle", 4);
        say(pickSkinQuote("pat"), "绘梨衣好开心 ♥", 4200);
        resetToIdleAfter(3400);
        return;
      }

      if (dockedSide) popOutForDockedAction();

      if (kind === "stretch") {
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
        burst(activeSkin().id === "summer" ? "splash" : "tear", 3);
        say(pickSkinQuote("poke"), "绘梨衣的小抗议", 3800);
        resetToIdleAfter(3200);
      } else if (kind === "shake") {
        this.shaken();
      } else if (kind === "notebook") {
        renderPose(activeSkin().id === "default" ? "notebook" : "happy");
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
        say(pickSkinQuote("sleep"), "呼呼大睡", 5000);
      } else if (kind === "golden_eyes") {
        const sid = activeSkin().id;
        incStat("golden_eyes");
        renderPose("golden_eyes");
        setAnim("anim-golden");
        glow.classList.add("golden");
        burst("gold", 16);
        if (sid === "xiyue") burst("moon_butterfly", 8);
        else if (sid === "summer") burst("sparkle", 8);
        const tag =
          sid === "xiyue" ? "✦ 黄金瞳 · 汐月审判 ✦" :
          sid === "summer" ? "✦ 黄金瞳 · 海盗审判 ✦" :
          "✦ 言灵 · 审判 ✦";
        say(pickSkinQuote("golden_eyes"), tag, 5600, true);
        resetToIdleAfter(5400);
      } else if (kind === "xiyue_dragon") {
        if (!quiet) incStat("games");
        renderPose("xiyue_dragon");
        setAnim("anim-golden");
        glow.classList.add("golden");
        burst("gold", 14);
        burst("moon_butterfly", 10);
        say(pick(QUOTES.xiyue_dragon), "✦ 敕月审判 ✦", 6200, true);
        resetToIdleAfter(7200);
      } else if (kind === "xiyue_butterfly") {
        if (!quiet) incStat("games");
        renderPose("xiyue_butterfly");
        setAnim("anim-happy");
        burst("moon_butterfly", 14);
        burst("sparkle", 6);
        say(pick(QUOTES.xiyue_butterfly), "胧月蝶舞 ✧", 5600);
        resetToIdleAfter(7000);
      } else if (kind === "summer_watergun") {
        if (!quiet) incStat("games");
        renderPose("summer_watergun");
        setAnim("anim-happy");
        burst("splash", 16);
        burst("bubble", 10);
        say(pick(QUOTES.summer_watergun), "水枪滋水！💦", 5400);
        resetToIdleAfter(7000);
      } else if (kind === "summer_float") {
        if (!quiet) incStat("games");
        renderPose("summer_float");
        setAnim("anim-idle-summer");
        burst("bubble", 12);
        burst("heart", 5);
        say(pick(QUOTES.summer_float), "泳圈漂浮 🐥", 5600);
        resetToIdleAfter(7500);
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
      if (dockedSide) popOutForDockedAction();
      const foodPose =
        foodId === "milk" ? "drink" :
        foodId === "daifuku" ? "daifuku" :
        foodId === "cotton_candy" ? "cotton_candy" :
        "eating";
      renderPose(foodPose);
      setAnim("anim-happy");
      burst("heart", 5);
      burst("sparkle", 6);
      const skinFoods = QUOTES[`foods_${activeSkin().id}`];
      say((skinFoods && skinFoods[foodId]) || QUOTES.foods[foodId] || "好好吃！谢谢你~", "投喂成功 ✿", 4800);
      resetToIdleAfter(5000);
    },

    farewell() {
      isFarewell = true;
      dockedSide = null;
      stage.classList.remove("dock-left", "dock-right", "peek");
      renderPose("bye");
      setAnim("anim-farewell");
      burst(activeSkin().particleKind || "sakura", 12);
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
