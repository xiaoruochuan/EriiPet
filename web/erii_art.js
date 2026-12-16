/* EriiPet Sprite Renderer — Preloads all transparent WebP sprites for zero-flicker pose switching */
(function () {
  "use strict";

  const SPRITE_FILES = {
    idle: "sprites/idle.webp",
    blink: "sprites/blink.webp",
    gaming: "sprites/gaming.webp",
    happy: "sprites/happy.webp",
    notebook: "sprites/notebook.webp",
    ducky: "sprites/ducky.webp",
    eating: "sprites/eating.webp",
    daifuku: "sprites/daifuku.webp",
    cotton_candy: "sprites/cotton_candy.webp",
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
  };

  // Preload into browser cache
  const preloaded = {};
  Object.keys(SPRITE_FILES).forEach((k) => {
    const img = new Image();
    img.src = SPRITE_FILES[k];
    preloaded[k] = img;
  });

  let imgEl = null;

  window.EriiArt = {
    render(container, pose) {
      const src = SPRITE_FILES[pose] || SPRITE_FILES.idle;
      if (!imgEl) {
        container.innerHTML = "";
        imgEl = document.createElement("img");
        imgEl.alt = "上杉绘梨衣";
        imgEl.draggable = false;
        container.appendChild(imgEl);
      }
      if (imgEl.getAttribute("src") !== src) {
        imgEl.src = src;
      }
    }
  };
})();
