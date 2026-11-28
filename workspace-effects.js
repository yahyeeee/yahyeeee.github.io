"use strict";

(() => {
  const canvas = document.querySelector(".page-network");
  const context = canvas.getContext("2d");
  const stage = document.querySelector(".workspace-stage");
  const toggle = document.querySelector(".workspace-toggle");
  const motionPreference = matchMedia("(prefers-reduced-motion: reduce)");
  const finePointer = matchMedia("(hover: hover) and (pointer: fine)");
  const preferenceKey = "portfolio-motion-effects";

  let userEnabled = true;
  try { userEnabled = localStorage.getItem(preferenceKey) !== "off"; } catch {}
  let enabled = false;
  let frame = 0;
  let width = 0, height = 0, points = [];
  const origin = { x: 0, y: 0, strength: 0 };
  const target = { ...origin };
  const current = { ...origin };

  function renderNetwork() {
    if (!context) return;
    context.clearRect(0, 0, width, height);

    const pointerX = width * (.5 + current.x);
    const pointerY = height * (.5 + current.y);
    const nodes = points.map(point => {
      const dx = pointerX - point.x, dy = pointerY - point.y;
      const pull = Math.max(0, 1 - Math.hypot(dx, dy) / 245) * current.strength;
      return {
        x: point.x + current.x * point.depth + dx * pull * .22,
        y: point.y + current.y * point.depth + dy * pull * .22,
        pull
      };
    });

    context.lineWidth = .8;
    for (const [index, node] of nodes.entries()) {
      for (let j = index + 1; j < nodes.length; j++) {
        const other = nodes[j];
        const distance = Math.hypot(node.x - other.x, node.y - other.y);
        if (distance > 184) continue;

        const alpha = (.08 + (node.pull + other.pull) * .14) + (1 - distance / 184) * .36;
        context.strokeStyle = `rgba(125, 202, 161, ${alpha})`;
        context.beginPath();
        context.moveTo(node.x, node.y);
        context.lineTo(other.x, other.y);
        context.stroke();
      }

      context.fillStyle = `rgba(167, 236, 196, ${.26 + node.pull * .55})`;
      context.beginPath();
      context.arc(node.x, node.y, 1.25 + node.pull * 1.15, 0, 2 * Math.PI);
      context.fill();
    }
  }

  function resizeNetwork() {
    if (!context) return;

    width = canvas.clientWidth;
    height = canvas.clientHeight;
    if (width <= 0 || height <= 0) return;

    const ratio = Math.min(devicePixelRatio || 1, 1.75);
    canvas.width = Math.round(width * ratio);
    canvas.height = Math.round(height * ratio);
    context.setTransform(ratio, 0, 0, ratio, 0, 0);

    const columns = Math.max(4, Math.min(16, Math.round(width / 118)));
    const rows = Math.max(4, Math.min(12, Math.round(height / 115)));
    const fraction = seed => {
      const number = Math.sin(seed * 16.71) * 43758.54;
      return number - Math.floor(number);
    };
    points = [];
    for (let row = 0; row < rows; row++) {
      for (let column = 0; column < columns; column++) {
        const seed = row * columns + column + 1;
        points.push({
          x: (column + .2 + fraction(seed) * .62) * width / columns,
          y: (row + .2 + fraction(seed + 307) * .62) * height / rows,
          depth: 28 + fraction(seed + 607) * 58
        });
      }
    }
    renderNetwork();
  }

  function step() {
    frame = 0;
    let moving = false;
    for (const key of ["x", "y", "strength"]) {
      const difference = target[key] - current[key];
      if (Math.abs(difference) > .002) {
        current[key] += difference * .14;
        moving = true;
      } else {
        current[key] = target[key];
      }
    }

    renderNetwork();
    if (moving) requestFrame();
  }

  function requestFrame() {
    if (context && !frame && enabled) frame = requestAnimationFrame(step);
  }

  function resetPhoto() {
    stage.removeAttribute("data-tilting");
    for (const name of ["--photo-x", "--photo-y", "--photo-scale", "--shine-x", "--shine-y"]) {
      stage.style.removeProperty(name);
    }
  }

  function configureEffects() {
    enabled = userEnabled && !motionPreference.matches && finePointer.matches;
    toggle.hidden = motionPreference.matches || !finePointer.matches;
    toggle.setAttribute("aria-pressed", String(userEnabled));

    if (!enabled) {
      cancelAnimationFrame(frame);
      frame = 0;
      Object.assign(current, origin);
      Object.assign(target, origin);
      resetPhoto();
      renderNetwork();
    }
  }

  function recenterNetwork() {
    Object.assign(target, origin);
    requestFrame();
  }

  document.addEventListener("pointermove", event => {
    if (!enabled || !width || !height || event.pointerType === "touch") return;
    target.x = event.clientX / width - .5;
    target.y = event.clientY / height - .5;
    target.strength = 1;
    requestFrame();
  }, { passive: true });

  document.documentElement.addEventListener("pointerleave", recenterNetwork);
  window.addEventListener("blur", () => {
    resetPhoto();
    recenterNetwork();
  });

  stage.addEventListener("pointermove", event => {
    if (!enabled || event.pointerType === "touch") return;
    const rect = stage.getBoundingClientRect();
    const x = Math.max(0, Math.min(1, (event.clientX - rect.left) / rect.width));
    const y = Math.max(0, Math.min(1, (event.clientY - rect.top) / rect.height));
    stage.style.setProperty("--photo-x", `${(0.5 - y) * 11}deg`);
    stage.style.setProperty("--photo-y", `${(x - 0.5) * 14}deg`);
    stage.style.setProperty("--photo-scale", "1.012");
    stage.style.setProperty("--shine-x", `${x * 100}%`);
    stage.style.setProperty("--shine-y", `${y * 100}%`);
    stage.setAttribute("data-tilting", "");
  }, { passive: true });

  stage.addEventListener("pointerleave", resetPhoto);
  stage.addEventListener("pointercancel", resetPhoto);
  toggle.addEventListener("click", () => {
    userEnabled = !userEnabled;
    try { localStorage.setItem(preferenceKey, userEnabled ? "on" : "off"); } catch {}
    configureEffects();
  });
  window.addEventListener("resize", resizeNetwork);
  motionPreference.addEventListener("change", configureEffects);
  finePointer.addEventListener("change", configureEffects);
  resizeNetwork();
  configureEffects();
})();
