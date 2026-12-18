/* EriiPet Multi-Skin Sprite Manifest & Zero-Flicker Renderer */
(function () {
  "use strict";

  const SKINS = [
    {
      id: "default",
      name: "原版 · 红白巫女",
      shortName: "红白巫女",
      subtitle: "Switch · 小黄鸭 · 星空红眸",
      desc: "经典红白巫女服与星空四角星芒红眸，爱打 Switch、抱小黄鸭，喜欢在樱花雨下写小本子。",
      accent: "#c92a3e",
      particleKind: "sakura",
      glowClass: "",
      idleAnim: "",
      hasBlink: true,
      preview: "sprites/idle.webp",
      exclusiveActions: [
        { id: "gaming", label: "打 Switch 游戏机" },
        { id: "ducky", label: "抱小黄鸭" },
        { id: "sakura", label: "看樱花飘落" },
        { id: "golden_eyes", label: "言灵·审判" },
        { id: "notebook", label: "举小本子写字" },
        { id: "sleep", label: "抱着小黄鸭小睡" }
      ],
      sprites: {
        idle: "sprites/idle.webp",
        blink: "sprites/blink.webp",
        gaming: "sprites/gaming.webp",
        happy: "sprites/happy.webp",
        notebook: "sprites/notebook.webp",
        ducky: "sprites/ducky.webp",
        eating: "sprites/eating.webp",
        daifuku: "sprites/daifuku.webp",
        cotton_candy: "sprites/daifuku.webp",
        bye: "sprites/bye.webp",
        shy_cry: "sprites/shy_cry.webp",
        sleeping: "sprites/sleeping.webp",
        golden_eyes: "sprites/golden_eyes.webp",
        sakura: "sprites/happy.webp",
        stretch: "sprites/stretch.webp",
        drink: "sprites/drink.webp",
        edge_left: "sprites/edge_left.webp",
        edge_right: "sprites/edge_right.webp",
        edge_left_peek: "sprites/edge_left_peek.webp",
        edge_right_peek: "sprites/edge_right_peek.webp"
      }
    },
    {
      id: "xiyue",
      name: "汐月神枢",
      shortName: "汐月神枢",
      subtitle: "敕月审判 · 胧月蝶舞 · 鎏金月眸",
      desc: "鎏金蝶链、赤黑神枢长裙与清冷温柔的胧月明眸；挥袖唤灵蝶，月辉召白龙，困了还会抱着小龙轻眠。",
      accent: "#c67a29",
      particleKind: "moon_butterfly",
      glowClass: "skin-xiyue",
      idleAnim: "anim-idle-xiyue",
      hasBlink: true,
      preview: "sprites/skins/xiyue/idle.webp",
      exclusiveActions: [
        { id: "xiyue_dragon", label: "敕月审判" },
        { id: "xiyue_butterfly", label: "胧月蝶舞" },
        { id: "golden_eyes", label: "黄金瞳 · 汐月审判" },
        { id: "sleep", label: "胧月轻眠" }
      ],
      sprites: {
        idle: "sprites/skins/xiyue/idle.webp",
        blink: "sprites/skins/xiyue/blink.webp",
        xiyue_dragon: "sprites/skins/xiyue/dragon.webp",
        xiyue_butterfly: "sprites/skins/xiyue/butterfly.webp",
        happy: "sprites/skins/xiyue/butterfly.webp",
        sakura: "sprites/skins/xiyue/butterfly.webp",
        golden_eyes: "sprites/skins/xiyue/golden_eyes.webp",
        shy_cry: "sprites/skins/xiyue/shy.webp",
        sleeping: "sprites/skins/xiyue/sleeping.webp",
        eating: "sprites/skins/xiyue/eating.webp",
        daifuku: "sprites/skins/xiyue/daifuku.webp",
        cotton_candy: "sprites/skins/xiyue/daifuku.webp",
        drink: "sprites/skins/xiyue/drink.webp",
        gaming: "sprites/skins/xiyue/idle.webp",
        ducky: "sprites/skins/xiyue/butterfly.webp",
        notebook: "sprites/skins/xiyue/butterfly.webp",
        stretch: "sprites/skins/xiyue/butterfly.webp",
        bye: "sprites/skins/xiyue/butterfly.webp",
        edge_left: "sprites/skins/xiyue/edge_left.webp",
        edge_right: "sprites/skins/xiyue/edge_right.webp",
        edge_left_peek: "sprites/skins/xiyue/edge_left_peek.webp",
        edge_right_peek: "sprites/skins/xiyue/edge_right_peek.webp"
      }
    },
    {
      id: "summer",
      name: "夏日小黄鸭海盗",
      shortName: "夏日海盗",
      subtitle: "水枪滋水 · 泳圈漂浮 · 珊瑚晴眸",
      desc: "蓝白海盗船长帽、晴日泳装与闪亮元气的珊瑚晴眸；最爱端着水枪滋水，趴在小黄鸭泳圈上甜甜午睡！",
      accent: "#2188cc",
      particleKind: "bubble",
      glowClass: "skin-summer",
      idleAnim: "anim-idle-summer",
      hasBlink: true,
      preview: "sprites/skins/summer/idle.webp",
      exclusiveActions: [
        { id: "summer_watergun", label: "水枪滋水！" },
        { id: "summer_float", label: "泳圈漂浮" },
        { id: "golden_eyes", label: "黄金瞳 · 海盗审判" },
        { id: "sleep", label: "泳圈午睡" }
      ],
      sprites: {
        idle: "sprites/skins/summer/idle.webp",
        blink: "sprites/skins/summer/blink.webp",
        summer_watergun: "sprites/skins/summer/watergun.webp",
        summer_float: "sprites/skins/summer/float.webp",
        happy: "sprites/skins/summer/float.webp",
        ducky: "sprites/skins/summer/float.webp",
        sakura: "sprites/skins/summer/float.webp",
        golden_eyes: "sprites/skins/summer/golden_eyes.webp",
        shy_cry: "sprites/skins/summer/watergun.webp",
        sleeping: "sprites/skins/summer/sleeping.webp",
        eating: "sprites/skins/summer/eating.webp",
        daifuku: "sprites/skins/summer/daifuku.webp",
        cotton_candy: "sprites/skins/summer/daifuku.webp",
        drink: "sprites/skins/summer/drink.webp",
        gaming: "sprites/skins/summer/watergun.webp",
        notebook: "sprites/skins/summer/float.webp",
        stretch: "sprites/skins/summer/float.webp",
        bye: "sprites/skins/summer/float.webp",
        edge_left: "sprites/skins/summer/edge_left.webp",
        edge_right: "sprites/skins/summer/edge_right.webp",
        edge_left_peek: "sprites/skins/summer/edge_left_peek.webp",
        edge_right_peek: "sprites/skins/summer/edge_right_peek.webp"
      }
    }
  ];

  const SKIN_MAP = Object.create(null);
  SKINS.forEach((s) => {
    SKIN_MAP[s.id] = s;
  });

  const preloadedBySkin = Object.create(null);
  let activeSkinId = "default";
  let imgEl = null;

  function getSkin(id) {
    return SKIN_MAP[id] || SKIN_MAP.default;
  }

  function preloadSkin(id) {
    const skin = getSkin(id);
    if (preloadedBySkin[skin.id]) return;
    const cache = {};
    Object.values(skin.sprites).forEach((src) => {
      if (!cache[src]) {
        const img = new Image();
        img.src = src;
        cache[src] = img;
      }
    });
    preloadedBySkin[skin.id] = cache;
  }

  // Preload active default immediately
  preloadSkin("default");

  window.EriiSkins = {
    list: SKINS,
    byId: SKIN_MAP,
    get: getSkin
  };

  window.EriiArt = {
    getSkin,
    preloadSkin,
    setSkin(id) {
      const skin = getSkin(id);
      activeSkinId = skin.id;
      preloadSkin(skin.id);
      return skin;
    },
    render(container, pose, skinId) {
      const skin = getSkin(skinId || activeSkinId);
      preloadSkin(skin.id);
      const src = skin.sprites[pose] || skin.sprites.idle;
      if (!imgEl) {
        container.innerHTML = "";
        imgEl = document.createElement("img");
        imgEl.alt = skin.name;
        imgEl.draggable = false;
        imgEl.addEventListener("load", () => {
          window.dispatchEvent(new CustomEvent("erii-img-load"));
        });
        container.appendChild(imgEl);
      }
      if (imgEl.getAttribute("src") !== src) {
        imgEl.src = src;
      }
      imgEl.alt = skin.name;
    }
  };
})();
