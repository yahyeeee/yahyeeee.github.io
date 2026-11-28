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

  function createGpuRenderer(gl, mesh, context) {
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

    const parts = mesh.map(({ vertices, indices, material }) => {
      const vertexBuffer = gl.createBuffer();
      gl.bindBuffer(gl.ARRAY_BUFFER, vertexBuffer);
      gl.bufferData(gl.ARRAY_BUFFER, vertices, gl.STATIC_DRAW);
      const indexBuffer = gl.createBuffer();
      gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, indexBuffer);
      gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, indices, gl.STATIC_DRAW);
      return { vertexBuffer, indexBuffer, count: indices.length, material };
    });

    function render({ right, up, eye, halfWidth, halfHeight, width, height }) {
      if (gl.canvas.width !== width || gl.canvas.height !== height) {
        gl.canvas.width = width;
        gl.canvas.height = height;
      }
      gl.viewport(0, 0, width, height);
      gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
      gl.uniform3fv(uniforms.right, right);
      gl.uniform3fv(uniforms.up, up);
      gl.uniform3fv(uniforms.eye, eye);
      gl.uniform2f(uniforms.scale, 1 / halfWidth, 1 / halfHeight);

      for (const { vertexBuffer, indexBuffer, count, material } of parts) {
        gl.bindBuffer(gl.ARRAY_BUFFER, vertexBuffer);
        gl.vertexAttribPointer(position, 3, gl.SHORT, false, 10, 0);
        gl.vertexAttribPointer(normal, 3, gl.BYTE, true, 10, 6);
        gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, indexBuffer);
        gl.uniform3fv(uniforms.color, material.subarray(0, 3));
        gl.uniform4fv(uniforms.finish, material.subarray(3));
        gl.drawElements(gl.TRIANGLES, count, gl.UNSIGNED_SHORT, 0);
      }

      context.clearRect(0, 0, width, height);
      context.drawImage(gl.canvas, 0, 0);
    }
    return { render };
  }

  function parseMesh(mesh) {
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
      const vertices = new Uint8Array(mesh, offset, vertexBytes);
      offset += vertexBytes;
      const indices = new Uint16Array(mesh, offset, count);
      offset += count * 2;
      parts.push({ vertices, indices, material });
    }
    if (offset !== mesh.byteLength) throw Error("Incomplete workspace model");
    return parts;
  }

  function createSoftwareRenderer(parts, context) {
    const meshes = parts.map(({ vertices, indices, material }) => {
      const data = new DataView(vertices.buffer, vertices.byteOffset, vertices.byteLength);
      const points = new Float32Array(vertices.length / 10 * 6);
      for (let byte = 0, point = 0; byte < vertices.length; byte += 10, point += 6) {
        for (let i = 0; i < 3; i++) {
          points[point + i] = data.getInt16(byte + i * 2, true) / 4096;
          points[point + 3 + i] = data.getInt8(byte + 6 + i) / 127;
        }
        points[point + 2] -= 0.04;
      }
      return { points, indices, material, projected: new Float32Array(points.length) };
    });
    const gamma = Uint8Array.from({ length: 1024 }, (_, i) => Math.round(255 * (i / 1023) ** .4545));
    const encode = value => gamma[Math.min(1023, Math.max(0, Math.round(value * 1023)))];
    let image, depth;
    function shadow(x, y, cx, cy, width, height) {
      return Math.exp(-1.7 * (((x - cx) / width) ** 2 + ((y - cy) / height) ** 2));
    }

    function render(camera) {
      const { right, up, eye, halfHeight, width, height } = camera;
      const scale = height / (2 * halfHeight);
      if (!image || image.width !== width || image.height !== height) {
        image = context.createImageData(width, height);
        depth = new Float32Array(width * height);
      }
      const pixels = image.data;
      pixels.fill(0);
      depth.fill(-Infinity);

      for (const { points, indices, material, projected } of meshes) {
        const [red, green, blue, roughness, metal, emission, wood] = material;
        for (let i = 0; i < points.length; i += 6) {
          const x = points[i], y = points[i + 1], z = points[i + 2];
          const nx = points[i + 3], ny = points[i + 4], nz = points[i + 5];
          projected[i] = width / 2 + (x * right[0] + y * right[1]) * scale;
          projected[i + 1] = height / 2 - (x * up[0] + y * up[1] + z * up[2]) * scale;
          projected[i + 2] = x * eye[0] + y * eye[1] + z * eye[2];
          const screenX = nx * right[0] + ny * right[1];
          const screenY = nx * up[0] + ny * up[1] + nz * up[2];
          const screenZ = nx * eye[0] + ny * eye[1] + nz * eye[2];
          const key = Math.max(0, -.40 * screenX + .64 * screenY + .65 * screenZ);
          const fill = Math.max(0, .80 * screenX + .23 * screenY + .56 * screenZ);
          projected[i + 3] = .23 + key * .64 + fill * .20 + emission * .72;
          projected[i + 4] = Math.max(0, -.254 * screenX + .407 * screenY + .877 * screenZ) ** (62 - 55 * roughness);
        }

        for (let i = 0; i < indices.length; i += 3) {
          const a = indices[i] * 6, b = indices[i + 1] * 6, c = indices[i + 2] * 6;
          const ax = projected[a], ay = projected[a + 1];
          const bx = projected[b], by = projected[b + 1];
          const cx = projected[c], cy = projected[c + 1];
          const area = (by - cy) * (ax - cx) + (cx - bx) * (ay - cy);
          if (Math.abs(area) < 0.01) continue;
          const left = Math.max(0, Math.floor(Math.min(ax, bx, cx)));
          const top = Math.max(0, Math.floor(Math.min(ay, by, cy)));
          const rightEdge = Math.min(width - 1, Math.ceil(Math.max(ax, bx, cx)));
          const bottom = Math.min(height - 1, Math.ceil(Math.max(ay, by, cy)));
          const stepA = (by - cy) / area, stepB = (cy - ay) / area;
          const tabletop = wood === 1 && points[a + 2] > -.072 && points[a + 5] > .65;
          const az = projected[a + 2], bz = projected[b + 2], cz = projected[c + 2];
          const ad = projected[a + 3], bd = projected[b + 3], cd = projected[c + 3];
          const ag = projected[a + 4], bg = projected[b + 4], cg = projected[c + 4];
          for (let row = top; row <= bottom; row++) {
            const y = row + .5 - cy;
            const x = left + .5 - cx;
            let wa = (stepA * x + (cx - bx) / area * y);
            let wb = (stepB * x + (ax - cx) / area * y);
            for (let column = left, pixel = row * width + left; column <= rightEdge; column++, pixel++, wa += stepA, wb += stepB) {
              const wc = 1 - wa - wb;
              if (wa < -.00001 || wb < -.00001 || wc < -.00001) continue;
              const z = wa * az + wb * bz + wc * cz;
              if (z <= depth[pixel]) continue;
              depth[pixel] = z;
              let light = wa * ad + wb * bd + wc * cd;
              const gloss = wa * ag + wb * bg + wc * cg;
              if (wood) {
                const mx = wa * points[a] + wb * points[b] + wc * points[c];
                const my = wa * points[a + 1] + wb * points[b + 1] + wc * points[c + 1];
                const mz = wa * points[a + 2] + wb * points[b + 2] + wc * points[c + 2];
                const crossGrain = mz < -.25 ? (mx + my) * 28 : my * 40 + mz * 38;
                const ripple = Math.sin(mx * 2.4 + crossGrain * .16);
                light *= .87 + .065 * Math.sin(crossGrain + ripple * 1.6) + .028 * Math.sin(crossGrain * 2.4);
                if (tabletop) {
                  light *= 1 - .29 * shadow(mx, my, -.17, .22, 1.21, .88)
                    - .29 * shadow(mx, my, 1.49, -.79, .49, .49)
                    - .23 * shadow(mx, my, -1.72, -.94, .79, .57);
                }
              }
              const i = pixel * 4;
              pixels[i] = encode(red * light + gloss * (.18 * (1 - metal) + red * .7 * metal));
              pixels[i + 1] = encode(green * light + gloss * (.18 * (1 - metal) + green * .7 * metal));
              pixels[i + 2] = encode(blue * light + gloss * (.18 * (1 - metal) + blue * .7 * metal));
              pixels[i + 3] = 255;
            }
          }
        }
      }
      context.putImageData(image, 0, 0);
    }
    return { render, software: true };
  }

  function paint(moving) {
    const ratio = Math.min(window.devicePixelRatio || 1, 2);
    const cap = renderer.software ? (moving ? 540 : 960) : Infinity;
    const width = Math.max(1, Math.round(Math.min(stage.clientWidth * ratio, cap)));
    const height = Math.max(1, Math.round(width * stage.clientHeight / stage.clientWidth));
    if (canvas.width !== width || canvas.height !== height) {
      canvas.width = width;
      canvas.height = height;
    }
    const x = Math.sin(yaw), y = Math.cos(yaw);
    const rise = Math.sin(pitch), run = Math.cos(pitch);
    const up = [-x * rise, y * rise, run];
    const across = Math.abs(up[0]), along = Math.abs(up[1]);
    // Fit the tabletop, legs, and raised laptop as the viewing angle changes.
    const tabletop = across * 2.87 + along * 1.80;
    const legs = across * 2.74 + along * 1.66 + run * 2.11;
    const laptop = across * 1.38 + along * 1.30 + run * 2.20;
    const halfHeight = Math.max(2.53, tabletop, legs, laptop) + 0.20;
    const halfWidth = halfHeight * width / height;
    renderer.render({
      right: [y, x, 0], up,
      eye: [x * run, -y * run, rise], halfWidth, halfHeight, width, height
    });

    // Anchor the CSS steam to the projected top of the cup.
    const cupX = 1.49, cupY = -0.79, centeredCupZ = 0.42;
    const steamX = (cupX * y + cupY * x) / halfWidth;
    const steamY = (-cupX * x * rise + cupY * y * rise + centeredCupZ * run) / halfHeight;
    const behindLaptop = cupX * x - cupY * y < -0.48 && Math.abs(steamX) < 0.22;
    steam.hidden = rise < -0.10 || behindLaptop;
    steam.style.left = `${50 + steamX * 50}%`;
    steam.style.top = `${50 - steamY * 50}%`;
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
    paint(moving || Boolean(spinStart));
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
    const context = canvas.getContext("2d");
    if (!context) throw Error("Canvas is unavailable");
    const response = await fetch("assets/workspace-mesh.bin.gz");
    if (!response.ok) throw Error("Could not open the workspace model");
    let buffer = await response.arrayBuffer();
    if (new DataView(buffer).getUint16(0) === 0x1f8b) {
      const stream = new Blob([buffer]).stream().pipeThrough(new DecompressionStream("gzip"));
      buffer = await new Response(stream).arrayBuffer();
    }
    const mesh = parseMesh(buffer);
    const graphics = document.createElement("canvas");
    const gl = graphics.getContext("webgl", { antialias: true, alpha: true, depth: true });
    if (gl) {
      try {
        const gpu = createGpuRenderer(gl, mesh, context);
        graphics.addEventListener("webglcontextlost", () => {
          renderer = createSoftwareRenderer(mesh, context);
          pending = Promise.resolve(renderer);
          queueDraw();
        }, { once: true });
        return gpu;
      } catch (error) {
        console.warn("Using the workspace's software renderer.", error);
      }
    }
    return createSoftwareRenderer(mesh, context);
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
    } catch (error) {
      console.warn("Could not render the interactive workspace.", error);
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
