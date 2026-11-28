"use strict";

(() => {
  const stage = document.querySelector(".desk-stage");
  const photo = stage.querySelector(".desk-photo");
  const canvas = stage.querySelector(".desk-canvas");
  const steam = stage.querySelector(".coffee-steam");
  const controls = document.querySelector(".desk-controls");
  const view = document.querySelector("[data-desk-view]");
  const status = document.querySelector("[data-desk-status]");
  const spin = controls.querySelector("[data-desk-play]");
  const back = controls.querySelector("[data-desk-back]");
  const reducedMotion = matchMedia("(prefers-reduced-motion: reduce)");

  const vertexSource = `
    attribute vec3 position, normal;
    uniform vec3 right, up, eye;
    uniform vec2 scale;
    varying vec3 modelPoint, modelNormal, cameraNormal;
    void main() {
      modelPoint = position / 4096.0;
      modelNormal = normal;
      cameraNormal = vec3(dot(right, normal), dot(up, normal), dot(eye, normal));
      vec3 centered = modelPoint - vec3(0.0, 0.0, 0.04);
      gl_Position = vec4(dot(right, centered) * scale.x,
        dot(up, centered) * scale.y, -dot(eye, centered) / 8.0, 1.0);
    }`;
  const fragmentSource = `
    precision highp float;
    uniform vec3 color;
    uniform vec4 finish;
    varying vec3 modelPoint, modelNormal, cameraNormal;

    float hash(vec2 point) {
      return fract(sin(dot(point, vec2(127.1, 311.7))) * 43758.5453);
    }

    float noise(vec2 point) {
      vec2 cell = floor(point);
      vec2 blend = smoothstep(0.0, 1.0, fract(point));
      return mix(mix(hash(cell), hash(cell + vec2(1.0, 0.0)), blend.x),
        mix(hash(cell + vec2(0.0, 1.0)), hash(cell + 1.0), blend.x), blend.y);
    }

    float contact(vec2 point, vec2 center, vec2 size) {
      vec2 offset = (point - center) / size;
      return exp(-dot(offset, offset) * 1.7);
    }

    void main() {
      vec3 n = normalize(cameraNormal);
      vec3 key = normalize(vec3(-0.58, 0.93, 0.95));
      vec3 fill = normalize(vec3(0.78, 0.22, 0.55));
      vec3 base = color;
      float occlusion = 1.0;
      if (finish.w > 0.5) {
        vec3 p = modelPoint;
        vec2 grain = vec2(p.x * 2.2, p.y * 20.0 + p.z * 14.0);
        if (finish.w < 1.5 && p.z < -0.24) grain = vec2(p.z * 2.1, (p.x + p.y) * 24.0);
        float ripple = noise(grain * vec2(0.4, 0.31));
        float fibers = noise(vec2(grain.x, grain.y + ripple * 1.35));
        float pores = noise(grain * vec2(2.6, 4.2));
        base *= 0.62 + 0.57 * fibers + 0.12 * pores;
        if (finish.w < 1.5 && p.z > -0.03 && modelNormal.z > 0.6) {
          occlusion -= 0.31 * contact(p.xy, vec2(-0.17, 0.22), vec2(1.21, 0.88));
          occlusion -= 0.29 * contact(p.xy, vec2(1.49, -0.79), vec2(0.49));
          occlusion -= 0.26 * contact(p.xy, vec2(-1.72, -0.94), vec2(0.79, 0.57));
        }
      }
      float diffuse = max(dot(n, key), 0.0);
      float bounce = max(dot(n, fill), 0.0);
      float gloss = pow(max(dot(n, normalize(key + vec3(0.0, 0.0, 1.0))), 0.0),
        mix(62.0, 7.0, finish.x));
      vec3 lit = base * (0.23 + diffuse * 0.64 + bounce * 0.20) * occlusion;
      lit += gloss * mix(vec3(0.18), base * 0.7, finish.y);
      lit += base * finish.z * 0.72;
      gl_FragColor = vec4(pow(clamp(lit, 0.0, 1.0), vec3(0.4545)), 1.0);
    }`;

  function createRenderer(gl, mesh) {
    const program = gl.createProgram();
    for (const [type, source] of [[gl.VERTEX_SHADER, vertexSource], [gl.FRAGMENT_SHADER, fragmentSource]]) {
      const shader = gl.createShader(type);
      gl.shaderSource(shader, source);
      gl.compileShader(shader);
      if (!gl.getShaderParameter(shader, gl.COMPILE_STATUS)) throw Error(gl.getShaderInfoLog(shader));
      gl.attachShader(program, shader);
      gl.deleteShader(shader);
    }
    gl.linkProgram(program);
    if (!gl.getProgramParameter(program, gl.LINK_STATUS)) throw Error(gl.getProgramInfoLog(program));
    gl.useProgram(program);
    gl.enable(gl.DEPTH_TEST);

    const uniforms = Object.fromEntries(["right", "up", "eye", "scale", "color", "finish"]
      .map(name => [name, gl.getUniformLocation(program, name)]));
    const position = gl.getAttribLocation(program, "position");
    const normal = gl.getAttribLocation(program, "normal");
    gl.enableVertexAttribArray(position);
    gl.enableVertexAttribArray(normal);

    const data = new DataView(mesh);
    if (data.getUint32(0, false) !== 0x44534b31) throw Error("Invalid workspace model");
    const meshCount = data.getUint32(4, true);
    const parts = [];
    let offset = 8;

    for (let i = 0; i < meshCount; i++) {
      const vertexBytes = data.getUint32(offset, true) * 10;
      const count = data.getUint32(offset + 4, true);
      const material = new Float32Array(7);
      for (let j = 0; j < material.length; j++) material[j] = data.getFloat32(offset + 8 + j * 4, true);
      offset += 36;

      const vertices = gl.createBuffer();
      gl.bindBuffer(gl.ARRAY_BUFFER, vertices);
      gl.bufferData(gl.ARRAY_BUFFER, new Uint8Array(mesh, offset, vertexBytes), gl.STATIC_DRAW);
      offset += vertexBytes;
      const indices = gl.createBuffer();
      gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, indices);
      gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, new Uint8Array(mesh, offset, count * 2), gl.STATIC_DRAW);
      offset += count * 2;
      parts.push({ vertices, indices, count, material });
    }

    function render(yaw, pitch) {
      const ratio = Math.min(window.devicePixelRatio || 1, 2);
      const width = Math.max(1, Math.round(stage.clientWidth * ratio));
      const height = Math.max(1, Math.round(stage.clientHeight * ratio));
      if (canvas.width !== width || canvas.height !== height) {
        canvas.width = width;
        canvas.height = height;
      }
      gl.viewport(0, 0, width, height);
      gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);

      const x = Math.sin(yaw), y = Math.cos(yaw);
      const rise = Math.sin(pitch), run = Math.cos(pitch);
      const halfHeight = 2.32 + Math.abs(rise) * 1.06;
      const halfWidth = halfHeight * width / height;
      gl.uniform3f(uniforms.right, y, x, 0);
      gl.uniform3f(uniforms.up, -x * rise, y * rise, run);
      gl.uniform3f(uniforms.eye, x * run, -y * run, rise);
      gl.uniform2f(uniforms.scale, 1 / halfWidth, 1 / halfHeight);

      for (const { vertices, indices, count, material } of parts) {
        gl.bindBuffer(gl.ARRAY_BUFFER, vertices);
        gl.vertexAttribPointer(position, 3, gl.SHORT, false, 10, 0);
        gl.vertexAttribPointer(normal, 3, gl.BYTE, true, 10, 6);
        gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, indices);
        gl.uniform3fv(uniforms.color, material.subarray(0, 3));
        gl.uniform4fv(uniforms.finish, material.subarray(3));
        gl.drawElements(gl.TRIANGLES, count, gl.UNSIGNED_SHORT, 0);
      }

      // Anchor the CSS steam to the projected top of the cup.
      const cupX = 1.49, cupY = -0.79, centeredCupZ = 0.42;
      const steamX = (cupX * y + cupY * x) / halfWidth;
      const steamY = (-cupX * x * rise + cupY * y * rise + centeredCupZ * run) / halfHeight;
      const behindLaptop = cupX * x - cupY * y < -0.48 && Math.abs(steamX) < 0.22;
      steam.hidden = rise < -0.10 || behindLaptop;
      steam.style.left = `${50 + steamX * 50}%`;
      steam.style.top = `${50 - steamY * 50}%`;
    }

    return { render };
  }

  const initialYaw = 0.35;
  const initialPitch = 0.36;
  const fullTurn = Math.PI * 2;
  const pitchLimit = 1.49;
  let yaw = initialYaw, pitch = initialPitch;
  let targetYaw = yaw, targetPitch = pitch;
  let renderer, pending, pointer, frame = 0;
  let requested = false, active = false, spinStart = null;
  let skipClick = false;

  function draw(time) {
    frame = 0;
    if (!active) return;
    let ease = reducedMotion.matches ? 1 : 0.24;
    if (spinStart) {
      spinStart.time ??= time;
      const progress = Math.min(1, (time - spinStart.time) / 4600);
      const eased = progress * progress * (3 - 2 * progress);
      targetYaw = spinStart.yaw + fullTurn * eased;
      ease = 1;
      if (progress === 1) {
        spinStart = null;
        spin.textContent = "Play 360°";
      }
    }
    yaw += (targetYaw - yaw) * ease;
    pitch += (targetPitch - pitch) * ease;
    const moving = Math.abs(targetYaw - yaw) + Math.abs(targetPitch - pitch) > 0.002;
    if (!moving) {
      yaw = targetYaw;
      pitch = targetPitch;
    }
    renderer.render(yaw, pitch);
    if (moving || spinStart) queueDraw();
  }

  function queueDraw() {
    if (active && !frame) frame = requestAnimationFrame(draw);
  }

  function stopSpin() {
    if (!spinStart) return;
    spinStart = null;
    targetYaw = yaw;
    targetPitch = pitch;
    spin.textContent = "Play 360°";
  }

  function turn(horizontal, vertical) {
    stopSpin();
    targetYaw += horizontal;
    targetPitch = Math.max(-pitchLimit, Math.min(pitchLimit, targetPitch + vertical));
    queueDraw();
  }

  async function loadRenderer() {
    const gl = canvas.getContext("webgl", { antialias: true, alpha: true, depth: true });
    if (!gl) throw Error("Interactive 3D requires WebGL");
    const response = await fetch("assets/workspace-mesh.bin.gz");
    if (!response.ok || !response.body) throw Error("Could not open the workspace model");
    const stream = response.body.pipeThrough(new DecompressionStream("gzip"));
    const mesh = await new Response(stream).arrayBuffer();
    return createRenderer(gl, mesh);
  }

  function showPhoto() {
    requested = false;
    active = false;
    stopSpin();
    canvas.hidden = true;
    steam.hidden = true;
    controls.hidden = true;
    photo.hidden = false;
    stage.removeAttribute("data-desk-active");
    view.textContent = "360° view";
    status.textContent = "Click the workspace or choose 360° view to rotate it.";
  }

  async function activate() {
    if (active || requested) return;
    requested = true;
    view.textContent = "Photo view";
    status.textContent = "Loading the 3D workspace…";
    try {
      pending ||= loadRenderer();
      renderer = await pending;
      if (!requested) return;
      active = true;
      photo.hidden = true;
      canvas.hidden = false;
      controls.hidden = false;
      stage.setAttribute("data-desk-active", "");
      status.textContent = "Click, drag, or use the arrow keys to rotate.";
      queueDraw();
      if (document.activeElement === view) canvas.focus({ preventScroll: true });
    } catch {
      pending = undefined;
      showPhoto();
      status.textContent = "The 3D workspace is unavailable in this browser.";
    }
  }

  view.addEventListener("click", () => {
    if (requested) showPhoto();
    else activate();
  });
  view.hidden = false;
  status.hidden = false;

  stage.addEventListener("click", event => {
    if (skipClick) {
      skipClick = false;
      return;
    }
    const rect = stage.getBoundingClientRect();
    const x = (event.clientX - rect.left) / rect.width * 2 - 1;
    const y = (event.clientY - rect.top) / rect.height * 2 - 1;
    const center = Math.abs(x) < 0.16 && Math.abs(y) < 0.16;
    turn(center ? 0.45 : x * 0.79, center ? 0 : -y * 0.51);
    activate();
  });

  stage.addEventListener("pointerdown", event => {
    if (!event.isPrimary || event.button !== 0) return;
    skipClick = false;
    pointer = { id: event.pointerId, x: event.clientX, y: event.clientY, dragging: false };
  });

  stage.addEventListener("pointermove", event => {
    if (!pointer || pointer.id !== event.pointerId) return;
    const dx = event.clientX - pointer.x, dy = event.clientY - pointer.y;
    if (!pointer.dragging) {
      if (Math.hypot(dx, dy) < 5) return;
      stage.setPointerCapture(event.pointerId);
      stage.setAttribute("data-scrubbing", "");
      pointer.dragging = true;
      skipClick = true;
      activate();
    }
    turn(-dx * fullTurn / stage.clientWidth, dy * Math.PI / stage.clientHeight);
    pointer.x = event.clientX;
    pointer.y = event.clientY;
  });

  function endDrag(event) {
    if (pointer?.id !== event.pointerId) return;
    pointer = undefined;
    stage.removeAttribute("data-scrubbing");
  }

  stage.addEventListener("pointerup", endDrag);
  stage.addEventListener("pointercancel", endDrag);
  stage.addEventListener("lostpointercapture", endDrag);
  stage.addEventListener("pointerleave", event => {
    if (!pointer?.dragging) endDrag(event);
  });
  stage.addEventListener("dragstart", event => event.preventDefault());

  function face(backView) {
    stopSpin();
    const angle = initialYaw + (backView ? Math.PI : 0);
    targetYaw = angle + Math.round((targetYaw - angle) / fullTurn) * fullTurn;
    targetPitch = initialPitch;
    queueDraw();
  }

  canvas.addEventListener("keydown", event => {
    const direction = { ArrowLeft: [-0.26, 0], ArrowRight: [0.26, 0], ArrowUp: [0, 0.26], ArrowDown: [0, -0.26] }[event.key];
    if (direction) turn(...direction);
    else if (event.key === "Home") face(false);
    else return;
    event.preventDefault();
  });
  canvas.addEventListener("webglcontextlost", event => {
    event.preventDefault();
    pending = undefined;
    showPhoto();
    status.textContent = "The 3D view was interrupted. Select 360° view to try again.";
  });

  spin.addEventListener("click", () => {
    if (spinStart) {
      stopSpin();
    } else {
      spinStart = { yaw, time: null };
      spin.textContent = "Pause";
    }
    queueDraw();
  });

  controls.querySelector("[data-desk-front]").addEventListener("click", () => face(false));
  back.addEventListener("click", () => face(true));
  new ResizeObserver(queueDraw).observe(stage);
})();
