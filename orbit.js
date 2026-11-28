"use strict";

(() => {
  const stage = document.querySelector(".orbit-stage");
  const canvas = stage.querySelector("canvas");
  const controls = document.querySelector(".orbit-controls");
  const slider = controls.querySelector("input");
  const button = controls.querySelector("[data-play-orbit]");
  const backButton = controls.querySelector("[data-show-back]");
  const angleOutput = controls.querySelector("output");
  const reducedMotion = matchMedia("(prefers-reduced-motion: reduce)");

  function createRenderer() {
    const gl = canvas.getContext("webgl", { antialias: true, alpha: false });
    if (!gl) throw new Error("WebGL unavailable");

    const vertexSource = `
      attribute vec3 aPosition, aNormal;
      uniform mat4 uModel, uViewProjection;
      varying vec3 vPosition, vNormal, vLocal;
      void main() {
        vec4 world = uModel * vec4(aPosition, 1.0);
        vPosition = world.xyz;
        vNormal = normalize(mat3(uModel) * aNormal);
        vLocal = aPosition;
        gl_Position = uViewProjection * world;
      }`;

    const fragmentSource = `
      precision mediump float;
      uniform vec3 uColor, uEye;
      uniform float uMode, uGloss, uGlow;
      varying vec3 vPosition, vNormal, vLocal;
      void main() {
        if (uMode > 1.5) {
          float radius = length(vLocal.xz) * 2.0;
          float alpha = (1.0 - smoothstep(0.12, 1.0, radius)) * uGloss;
          gl_FragColor = vec4(0.009, 0.020, 0.017, alpha);
        } else if (uMode > 0.5) {
          float wash = exp(-dot(vPosition.xz, vPosition.xz) * 0.06);
          float pool = exp(-pow(length(vPosition.xz - vec2(1.1, -1.4)), 2.0) * 0.28);
          vec3 color = vec3(0.023, 0.044, 0.041) + wash * vec3(0.060, 0.109, 0.083);
          gl_FragColor = vec4(color + pool * vec3(0.020, 0.050, 0.034), 1.0);
        } else {
          vec3 n = normalize(vNormal);
          vec3 view = normalize(uEye - vPosition);
          vec3 key = normalize(vec3(-0.48, 0.83, 0.58));
          vec3 rim = normalize(vec3(0.69, 0.32, -0.67));
          float diffuse = max(dot(n, key), 0.0);
          float edge = max(dot(n, rim), 0.0);
          float shine = pow(max(dot(view, reflect(-key, n)), 0.0), 32.0) * uGloss;
          float fresnel = pow(1.0 - max(dot(n, view), 0.0), 3.0) * uGloss;
          vec3 base = uColor * (0.42 + 0.68 * diffuse);
          vec3 reflected = vec3(0.44, 0.85, 0.65) * (0.23 * edge + 0.26 * fresnel);
          vec3 light = vec3(0.84, 0.99, 0.91) * shine;
          gl_FragColor = vec4(mix(base + reflected + light, uColor, uGlow), 1.0);
        }
      }`;

    function compile(type, source) {
      const shader = gl.createShader(type);
      gl.shaderSource(shader, source);
      gl.compileShader(shader);
      if (!gl.getShaderParameter(shader, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(shader));
      return shader;
    }

    const program = gl.createProgram();
    gl.attachShader(program, compile(gl.VERTEX_SHADER, vertexSource));
    gl.attachShader(program, compile(gl.FRAGMENT_SHADER, fragmentSource));
    gl.linkProgram(program);
    if (!gl.getProgramParameter(program, gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(program));
    gl.useProgram(program);
    gl.enable(gl.DEPTH_TEST);

    const uniforms = Object.fromEntries(
      ["Model", "ViewProjection", "Color", "Eye", "Mode", "Gloss", "Glow"]
        .map(name => [name, gl.getUniformLocation(program, "u" + name)])
    );
    const position = gl.getAttribLocation(program, "aPosition");
    const normal = gl.getAttribLocation(program, "aNormal");
    gl.enableVertexAttribArray(position);
    gl.enableVertexAttribArray(normal);

    const identity = () => [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1];
    function multiply(a, b) {
      const out = new Array(16);
      for (let column = 0; column < 4; column++) {
        for (let row = 0; row < 4; row++) {
          out[column * 4 + row] = a[row] * b[column * 4] + a[row + 4] * b[column * 4 + 1] +
            a[row + 8] * b[column * 4 + 2] + a[row + 12] * b[column * 4 + 3];
        }
      }
      return out;
    }
    function translation(x, y, z) {
      const result = identity();
      result[12] = x;
      result[13] = y;
      result[14] = z;
      return result;
    }
    const scale = (x, y, z) => [x, 0, 0, 0, 0, y, 0, 0, 0, 0, z, 0, 0, 0, 0, 1];
    const radians = angle => angle * Math.PI / 180;
    function rotate(axis, angle) {
      const c = Math.cos(radians(angle));
      const s = Math.sin(radians(angle));
      if (axis === "x") return [1, 0, 0, 0, 0, c, s, 0, 0, -s, c, 0, 0, 0, 0, 1];
      if (axis === "y") return [c, 0, -s, 0, 0, 1, 0, 0, s, 0, c, 0, 0, 0, 0, 1];
      return [c, s, 0, 0, -s, c, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1];
    }
    const normalize = v => v.map(n => n / Math.hypot(...v));
    const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
    const dot = (a, b) => a.reduce((sum, n, i) => sum + n * b[i], 0);
    function lookAt(eye, target) {
      const back = normalize(eye.map((n, i) => n - target[i]));
      const right = normalize(cross([0, 1, 0], back));
      const up = cross(back, right);
      return [
        right[0], up[0], back[0], 0, right[1], up[1], back[1], 0, right[2], up[2], back[2], 0,
        -dot(right, eye), -dot(up, eye), -dot(back, eye), 1
      ];
    }
    function perspective(aspect) {
      const f = 1 / Math.tan(radians(36) / 2);
      const near = .1;
      const far = 55;
      return [f / aspect, 0, 0, 0, 0, f, 0, 0, 0, 0, (far + near) / (near - far), -1, 0, 0, 2 * far * near / (near - far), 0];
    }

    function mesh(vertices) {
      const buffer = gl.createBuffer();
      gl.bindBuffer(gl.ARRAY_BUFFER, buffer);
      gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(vertices), gl.STATIC_DRAW);
      return { buffer, count: vertices.length / 6 };
    }
    const triangle = (vertices, a, b, c, n) => vertices.push(...a, ...n, ...b, ...n, ...c, ...n);
    function quad(vertices, a, b, c, d, n) {
      triangle(vertices, a, b, c, n);
      triangle(vertices, a, c, d, n);
    }
    function shellMesh(radius) {
      const outline = [];
      for (const [cx, cy, start] of [[.5-radius,.5-radius,0],[-.5+radius,.5-radius,90],[-.5+radius,-.5+radius,180],[.5-radius,-.5+radius,270]]) {
        const segments = radius ? 5 : 0;
        for (let i = 0; i <= segments; i++) {
          const theta = radians(start + (segments ? i * 90 / segments : 0));
          outline.push([cx + radius * Math.cos(theta), cy + radius * Math.sin(theta)]);
        }
      }
      const vertices = [];
      outline.forEach(([ax, ay], i) => {
        const [bx, by] = outline[(i + 1) % outline.length];
        const frontA = [ax, ay, .5], frontB = [bx, by, .5], backA = [ax, ay, -.5], backB = [bx, by, -.5];
        triangle(vertices, [0, 0, .5], frontA, frontB, [0, 0, 1]);
        triangle(vertices, [0, 0, -.5], backB, backA, [0, 0, -1]);
        quad(vertices, frontB, frontA, backA, backB, normalize([by - ay, ax - bx, 0]));
      });
      return mesh(vertices);
    }
    function sphereMesh() {
      const vertices = [];
      function point(latitude, longitude) {
        const theta = latitude * Math.PI / 18;
        const phi = longitude * 2 * Math.PI / 26;
        return [Math.sin(theta) * Math.cos(phi), Math.cos(theta), Math.sin(theta) * Math.sin(phi)];
      }
      for (let row = 0; row < 18; row++) {
        for (let column = 0; column < 26; column++) {
          const a = point(row,column), b = point(row+1,column), c = point(row+1,column+1), d = point(row,column+1);
          for (const p of [a, b, c, a, c, d]) vertices.push(...p, ...p);
        }
      }
      return mesh(vertices);
    }

    const floorVertices = [];
    quad(floorVertices, [-.5,0,-.5], [-.5,0,.5], [.5,0,.5], [.5,0,-.5], [0,1,0]);
    const floor = mesh(floorVertices);
    const box = shellMesh(0), roundedBox = shellMesh(.10), sphere = sphereMesh();
    const material = {
      graphite:[.21,.27,.27], metal:[.45,.53,.52], black:[.034,.061,.062], glass:[.045,.107,.090],
      mint:[.37,.94,.64], sage:[.22,.52,.34], teal:[.15,.34,.28], violet:[.43,.37,.65], pale:[.62,.74,.69]
    };
    let currentMesh;
    function draw(shape, model, color, gloss = .42, glow = 0, mode = 0) {
      if (shape !== currentMesh) {
        gl.bindBuffer(gl.ARRAY_BUFFER, shape.buffer);
        gl.vertexAttribPointer(position, 3, gl.FLOAT, false, 24, 0);
        gl.vertexAttribPointer(normal, 3, gl.FLOAT, false, 24, 12);
        currentMesh = shape;
      }
      gl.uniformMatrix4fv(uniforms.Model, false, model);
      gl.uniform3fv(uniforms.Color, color);
      gl.uniform1f(uniforms.Gloss, gloss);
      gl.uniform1f(uniforms.Glow, glow);
      gl.uniform1f(uniforms.Mode, mode);
      gl.drawArrays(gl.TRIANGLES, 0, shape.count);
    }
    const offset = (parent, x, y, z) => multiply(parent, translation(x, y, z));
    const turn = (parent, axis, angle) => multiply(parent, rotate(axis, angle));
    function part(parent, x, y, z, w, h, d, color, shape = box, gloss = .42, glow = 0) {
      draw(shape, multiply(offset(parent,x,y,z), scale(w,h,d)), color, gloss, glow);
    }
    function line(parent, x1, y1, x2, y2, z, thickness, color) {
      const dx = x2 - x1, dy = y2 - y1;
      const bar = turn(offset(parent,(x1+x2)/2,(y1+y2)/2,z),"z",Math.atan2(dy,dx)*180/Math.PI);
      part(bar,0,0,0,Math.hypot(dx,dy),thickness,.016,color,roundedBox,.2,.8);
    }
    function mark(parent, z, size) {
      const {mint} = material;
      line(parent,-size*.19,size*.22,-size*.45,0,z,size*.09,mint);
      line(parent,-size*.45,0,-size*.19,-size*.22,z,size*.09,mint);
      line(parent,size*.19,size*.22,size*.45,0,z,size*.09,mint);
      line(parent,size*.45,0,size*.19,-size*.22,z,size*.09,mint);
      line(parent,size*.10,size*.30,-size*.10,-size*.30,z,size*.075,mint);
    }

    function laptop(root) {
      const {graphite,metal,black,glass,mint,sage,teal,violet,pale} = material;
      const deck = turn(root,"x",90);
      part(deck,0,0,0,2.72,1.58,.13,metal,roundedBox,.75);
      part(deck,0,0,-.069,2.61,1.47,.018,graphite,roundedBox);
      part(deck,0,.51,-.089,.63,.30,.018,metal,roundedBox,.65);
      part(deck,0,-.23,-.091,2.28,.61,.021,black,roundedBox);
      for (let row = 0; row < 4; row++) {
        for (let column = 0; column < 13; column++) {
          part(deck,-1.025+column*.17,-.45+row*.137,-.105,.128,.095,.017,graphite,roundedBox,.30);
        }
      }
      part(root,-1.365,0,.25,.014,.026,.23,black,roundedBox);
      part(root,1.365,0,.38,.014,.025,.18,black,roundedBox);
      part(root,-.77,-.075,.46,.42,.025,.28,black,roundedBox);
      part(root,.77,-.075,.46,.42,.025,.28,black,roundedBox);

      const lid = turn(offset(root,0,.83,-.74),"x",-13);
      part(lid,0,0,0,2.72,1.57,.10,metal,roundedBox,.82);
      part(lid,0,0,-.061,2.62,1.48,.025,graphite,roundedBox,.65);
      mark(turn(lid,"y",180),.084,.51);
      part(lid,0,0,.066,2.62,1.49,.04,black,roundedBox,.7);
      part(lid,0,-.015,.090,2.45,1.32,.014,glass,roundedBox);
      part(lid,0,.54,.100,2.37,.108,.014,teal,roundedBox,.13,.4);
      for(let i=0;i<3;i++) part(lid,-1.08+i*.077,.54,.113,.041,.041,.011,[mint,violet,pale][i],roundedBox,.3,.52);
      part(lid,-.91,-.074,.105,.49,1.02,.018,black,roundedBox);
      for(let i=0;i<6;i++) part(lid,-.93,.30-i*.13,.119,.24-i%3*.040,.042,.012,i===1?mint:teal,roundedBox,.12,.54);
      const lines = [.81,1.06,.57,.92,.66,1.09,.48,.77];
      lines.forEach((length,i) => {
        const x = -.48 + (i % 3) * .12;
        part(lid,x+length/2,.35-i*.114,.108,length,.038,.013,[mint,sage,teal,violet][i%4],roundedBox,.14,.60);
      });
    }

    function phone(root) {
      const {graphite,metal,black,glass,mint,sage,teal,violet} = material;
      part(root,0,0,0,.79,1.59,.133,metal,roundedBox,.90);
      part(root,0,0,-.077,.75,1.55,.034,graphite,roundedBox,.75);
      part(root,.18,.53,-.112,.31,.32,.048,teal,roundedBox,.7);
      for (const [x,y] of [[.12,.59],[.24,.48],[.24,.63]]) {
        part(root,x,y,-.148,.099,.099,.094,black,sphere,.86);
        part(root,x,y,-.168,.048,.048,.079,teal,sphere,.9);
      }
      mark(turn(root,"y",180),.104,.25);
      part(root,0,0,.079,.75,1.54,.034,black,roundedBox,.62);
      part(root,0,0,.100,.66,1.44,.02,glass,roundedBox);
      part(root,0,.655,.115,.26,.058,.01,black,roundedBox);
      part(root,.403,.32,0,.021,.24,.07,metal,roundedBox,.77);
      part(root,0,.31,.115,.54,.43,.012,teal,roundedBox,.34,.22);
      const graph = [[-.22,.20],[-.12,.28],[-.045,.26],[.055,.36],[.14,.35],[.22,.46]];
      graph.slice(1).forEach(([x,y],i) => line(root,...graph[i],x,y,.131,.020,mint));
      part(root,-.145,-.10,.119,.248,.23,.014,violet,roundedBox,.31,.29);
      part(root,.145,-.10,.119,.248,.23,.014,teal,roundedBox,.31,.29);
      for(let i=0;i<3;i++) part(root,-.19+i*.055,-.14+i*.024,.136,.023,.046+i*.047,.013,mint,roundedBox,.11,.68);
      for(let i=0;i<3;i++) part(root,-.025,-.32-i*.093,.119,.46-i*.035,.037,.014,i===0?sage:teal,roundedBox,.14,.48);
      part(root,0,-.662,.119,.19,.023,.013,sage,roundedBox);
    }

    function tile(root) {
      const {sage,teal,glass} = material;
      part(root,0,0,0,.85,.85,.19,sage,roundedBox,.85);
      part(root,0,0,.105,.79,.79,.049,glass,roundedBox,.76);
      part(root,0,0,-.109,.76,.76,.045,teal,roundedBox,.76);
      mark(root,.149,.57);
      mark(turn(root,"y",180),.149,.41);
    }

    function render(angle, time) {
      const pixelRatio = Math.min(devicePixelRatio || 1, 2);
      const width = Math.round(canvas.clientWidth * pixelRatio);
      const height = Math.round(canvas.clientHeight * pixelRatio);
      if (!width || !height) return;
      if (canvas.width !== width || canvas.height !== height) {
        canvas.width = width;
        canvas.height = height;
      }

      gl.viewport(0,0,width,height);
      gl.clearColor(.024,.045,.042,1);
      gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
      const aspect = width / height;
      const distance = Math.max(6.85, 8.8 / aspect);
      const eye = [0,3.18,distance];
      gl.uniformMatrix4fv(uniforms.ViewProjection,false,multiply(perspective(aspect),lookAt(eye,[0,1.02,0])));
      gl.uniform3fv(uniforms.Eye,eye);

      const world = rotate("y",angle - 15);
      const laptopRoot = turn(offset(world,-.74,.31 + Math.sin(time*.95)*.04,-.08),"y",8);
      const phoneRoot = turn(turn(offset(world,1.03,1.03 + Math.sin(time*1.6+.7)*.095,.49),"y",-15 + Math.sin(time*1.5)*10),"z",-8);
      const tileRoot = turn(turn(offset(world,1.01,2.23 + Math.sin(time*1.38)*.14,-.71),"y",22 + 20*Math.sin(time*1.3)),"z",9);
      const orbs = [
        [offset(world,-2.0,.30 + .11*Math.sin(time*1.8),.38),.23,[.18,.46,.32]],
        [offset(world,1.86,.37+.12*Math.sin(time*1.7+.8),-.46),.19,[.20,.40,.31]],
        [offset(world,-.98,.20+.08*Math.sin(time*1.6+2),1.25),.115,[.33,.61,.48]]
      ];

      draw(floor,multiply(translation(0,-.012,0),scale(48,1,48)),[0,0,0],0,0,1);
      gl.enable(gl.BLEND);
      gl.blendFunc(gl.SRC_ALPHA,gl.ONE_MINUS_SRC_ALPHA);
      gl.depthMask(false);
      const shadows = [[laptopRoot,3.4,2.05,.66],[phoneRoot,1.14,.91,.47],[tileRoot,1.22,.96,.22],
        ...orbs.map(([model,radius])=>[model,radius*5,radius*4,.42])];
      shadows.forEach(([model,w,d,strength]) => {
        const y = model[13];
        const position = translation(model[12]+y*.39,-.006,model[14]-y*.28);
        const ellipse = multiply(turn(position,"y",angle-15),scale(w,1,d));
        draw(floor,ellipse,[0,0,0],strength,0,2);
      });
      gl.depthMask(true);
      gl.disable(gl.BLEND);

      laptop(laptopRoot);
      phone(phoneRoot);
      tile(tileRoot);
      for (const [model,radius,color] of orbs) part(model,0,0,0,radius,radius,radius,color,sphere,.76);
    }

    return render;
  }

  let render;
  try {
    render = createRenderer();
  } catch {
    return;
  }

  let angle = 0, sceneTime = 0, playing = false, hasPlayed = false;
  let frame = 0, startedAt, startAngle, startTime, drag;
  const duration = 4800;

  function setAngle(value) {
    angle = value;
    slider.value = String(Math.round(value));
    angleOutput.value = Math.round(value) + "°";
    const viewLabel = value >= 135 && value <= 225 ? "Show front" : "Show back";
    if (backButton.textContent !== viewLabel) backButton.textContent = viewLabel;
    render(angle, sceneTime);
  }
  function stop() {
    cancelAnimationFrame(frame);
    playing = false;
    button.textContent = "Play 360°";
  }
  function step(now) {
    if (!playing) return;
    startedAt ??= now;
    const progress = Math.min((now - startedAt) / duration, 1);
    const eased = progress * progress * (3 - 2 * progress);
    const rotation = startAngle + 360 * eased;
    sceneTime = startTime + progress * duration / 1000;
    setAngle(rotation <= 360 ? rotation : rotation % 360);
    if (progress === 1) stop();
    else frame = requestAnimationFrame(step);
  }
  function play() {
    playing = true;
    hasPlayed = true;
    startedAt = undefined;
    startAngle = angle % 360;
    startTime = sceneTime;
    button.textContent = "Pause";
    frame = requestAnimationFrame(step);
  }

  stage.classList.add("orbit-ready");
  controls.hidden = false;
  setAngle(angle);
  button.addEventListener("click", () => playing ? stop() : play());
  backButton.addEventListener("click", () => {
    hasPlayed = true;
    stop();
    setAngle(angle >= 135 && angle <= 225 ? 0 : 180);
  });
  slider.addEventListener("input", () => {
    hasPlayed = true;
    stop();
    setAngle(Number(slider.value));
  });

  canvas.addEventListener("pointerdown", event => {
    if (!event.isPrimary || event.button !== 0) return;
    drag = { id: event.pointerId, x: event.clientX, angle };
    stop();
    canvas.setPointerCapture(event.pointerId);
  });
  canvas.addEventListener("pointermove", event => {
    if (!drag || drag.id !== event.pointerId) return;
    const dx = event.clientX - drag.x;
    if (Math.abs(dx) < 4 && !drag.turned) return;
    drag.turned = true;
    hasPlayed = true;
    stop();
    const turn = drag.angle + dx * 360 / canvas.clientWidth;
    setAngle(((turn % 360) + 360) % 360);
  });
  canvas.addEventListener("lostpointercapture", () => { drag = undefined; });
  function refresh() { render(angle, sceneTime); }
  if ("ResizeObserver" in window) new ResizeObserver(refresh).observe(canvas);
  else window.addEventListener("resize", refresh);
  if ("IntersectionObserver" in window) {
    new IntersectionObserver(([entry]) => {
      if (entry.intersectionRatio >= .45 && !hasPlayed && !reducedMotion.matches) play();
      if (!entry.isIntersecting && playing) stop();
    }, { threshold: .45 }).observe(stage);
  }
  reducedMotion.addEventListener("change", () => { if (reducedMotion.matches) stop(); });
  canvas.addEventListener("webglcontextlost", () => {
    stop();
    controls.hidden = true;
    stage.classList.remove("orbit-ready");
  }, { once: true });
})();
