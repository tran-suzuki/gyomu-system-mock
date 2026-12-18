// ホームの頭に出す、置き場所の立体図（Three.js）。車の数・場所・色は、いまのデータのとおり。
//
//   Yard3D.mount(host)   host（<div data-yard3d>）の中に立体図を入れる。画面を描き直すたびに呼んでよい
//
// - 3D の部品 vendor/three-yard.min.js（約500KB）は、ホームなどの集計画面を開いたときに読み込む。外のサイトからは読まない
// - 区画を押すと「置き場所の配置」でその区画が開く。横に引くと、見る向きが変わる
// - 動くのは、最初に車が並ぶときと、触っている間だけ。止まっている間は描き直さない（パソコンを重くしない）
// - 「動きを減らす設定」のときは、車が並んだ状態から始める。幅 760px 以下では、文字の下に横幅いっぱいで出す
// - 3D を使えない端末、描画に失敗したとき、描画先（WebGL のコンテキスト）が失われている間は、何も出さず場所も空けない。
//   描画先が戻れば、作り直して出す
window.Yard3D = (() => {
  const COLS = 5; // 1区画に横5台
  const CAR_X = 0.64;
  const CAR_Z = 1.2;
  const ZONE_X = 3.75;
  const ZONE_Z = 3.15;
  const INTRO = 1500;
  const COLOR = { soon: '#FF5B4A', out: '#FFA646' };
  const PAINT = ['#F4F7FB', '#DCE4EE', '#C3CEDC', '#AEBCCE', '#8FA3BC'];

  const still = () => window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  let loading = null;
  let stage = null; // 作った立体図。画面を移っても捨てずに使い回す
  let failed = false;

  // 描画先を自分で作る。作れない端末では、3D の部品にエラーを書かせずにやめる
  function surface(opts) {
    const canvas = document.createElement('canvas');
    const context = canvas.getContext('webgl2', { depth: true, stencil: false, premultipliedAlpha: true, preserveDrawingBuffer: false, ...opts });
    if (!context || context.isContextLost()) throw new Error('3D を使えません');
    return { canvas, context };
  }
  const hide = (host) => { if (host) { host.classList.remove('on'); host.classList.add('off'); } };

  function load() {
    if (window.THREE) return Promise.resolve();
    if (!loading) {
      loading = new Promise((ok, ng) => {
        const el = document.createElement('script');
        el.src = `vendor/three-yard.min.js?v=${window.APP_VERSION}`;
        el.onload = ok;
        el.onerror = () => ng(new Error('3D の部品を読み込めませんでした'));
        document.head.appendChild(el);
      });
    }
    return loading;
  }

  // いまのデータから、区画と車の並びを作る
  function layout() {
    const soon = new Set(YD.recheckList().filter((x) => x.info.daysLeft <= 7).map((x) => x.vehicle.id));
    const byLoc = new Map();
    YD.state.vehicles.forEach((v) => {
      if (v.status !== 'in' || !v.location) return;
      if (!byLoc.has(v.location)) byLoc.set(v.location, []);
      byLoc.get(v.location).push(v);
    });
    const all = YD.locationsAll();
    const codes = YD.state.areas.map((a) => a.code);
    const most = Math.max(1, ...YD.state.areas.map((a) => a.rows));
    const zones = [];
    const cars = [];
    const put = (l, cx, cz) => {
      const rows = Math.max(1, Math.ceil(l.capacity / COLS));
      const z = { code: l.code, count: l.count, capacity: l.capacity, x: cx, z: cz, w: COLS * CAR_X + 0.24, d: rows * CAR_Z + 0.2 };
      zones.push(z);
      (byLoc.get(l.code) || []).slice(0, COLS * rows).forEach((v, i) => {
        const model = YD.state.models.find((m) => m.id === v.modelId) || {};
        cars.push({
          x: cx + (i % COLS - (COLS - 1) / 2) * CAR_X,
          z: cz + (Math.floor(i / COLS) - (rows - 1) / 2) * CAR_Z,
          truck: model.cls === 'truck',
          color: soon.has(v.id) ? COLOR.soon : v.outPlannedDate && v.outPlannedDate <= YU.TODAY ? COLOR.out : PAINT[Number(v.id.replace(/\D/g, '')) * 7 % PAINT.length],
        });
      });
    };
    codes.forEach((code, ai) => {
      all.filter((l) => l.area === code).forEach((l, i) => put(l, (i - (most - 1) / 2) * ZONE_X, (ai - (codes.length - 1) / 2) * ZONE_Z));
    });
    const spots = all.filter((l) => !l.area);
    spots.forEach((l, i) => put(l, (i - (spots.length - 1) / 2) * (ZONE_X + 0.5), (codes.length / 2 + 0.75) * ZONE_Z));
    const labels = codes.map((code, ai) => ({ code, x: -(most / 2 + 0.28) * ZONE_X, z: (ai - (codes.length - 1) / 2) * ZONE_Z }));
    return { zones, cars, labels };
  }

  function build() {
    const T = window.THREE;
    const renderer = new T.WebGLRenderer({ ...surface({ antialias: true, alpha: true, powerPreference: 'low-power' }), antialias: true, alpha: true, powerPreference: 'low-power' });
    renderer.setPixelRatio(Math.min(2, window.devicePixelRatio || 1));
    renderer.outputColorSpace = T.SRGBColorSpace;
    renderer.toneMapping = T.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.15;
    renderer.shadowMap.enabled = true;
    renderer.shadowMap.type = T.PCFSoftShadowMap;
    const canvas = renderer.domElement;
    canvas.setAttribute('aria-hidden', 'true');
    const tip = document.createElement('div');
    tip.className = 'y3-tip';
    tip.hidden = true;

    const scene = new T.Scene();
    const camera = new T.PerspectiveCamera(26, 2, 1, 200);
    scene.add(new T.HemisphereLight('#DCEBFF', '#1B3558', 1.7));
    const sun = new T.DirectionalLight('#FFF1DC', 3);
    sun.position.set(-16, 26, 12);
    sun.castShadow = true;
    sun.shadow.mapSize.set(2048, 2048);
    Object.assign(sun.shadow.camera, { left: -24, right: 24, top: 18, bottom: -18, near: 1, far: 70 });
    sun.shadow.bias = -0.0006;
    sun.shadow.normalBias = 0.03;
    scene.add(sun);
    const floor = new T.Mesh(new T.PlaneGeometry(90, 70), new T.ShadowMaterial({ opacity: 0.3 }));
    floor.rotation.x = -Math.PI / 2;
    floor.receiveShadow = true;
    scene.add(floor);

    // 横から見た形を押し出して、車の形にする（長さは z 方向）
    const extrude = (pts, width, bevel) => {
      const sh = new T.Shape();
      pts.forEach(([x, y], i) => (i ? sh.lineTo(x, y) : sh.moveTo(x, y)));
      sh.closePath();
      const g = new T.ExtrudeGeometry(sh, { depth: width - bevel * 2, bevelEnabled: true, bevelSize: bevel, bevelThickness: bevel, bevelSegments: 2 });
      g.translate(0, 0, -(width / 2 - bevel));
      g.rotateY(Math.PI / 2);
      return g;
    };
    const wheels = () => {
      const list = [];
      [-0.29, 0.29].forEach((z) => [-0.2, 0.2].forEach((x) => {
        const g = new T.CylinderGeometry(0.09, 0.09, 0.07, 12);
        g.rotateZ(Math.PI / 2);
        g.translate(x, 0.09, z);
        list.push(g);
      }));
      return T.mergeGeometries(list);
    };
    const box = (w, h, d, x, y, z) => { const g = new T.BoxGeometry(w, h, d); g.translate(x, y, z); return g; };
    const paint = () => new T.MeshStandardMaterial({ roughness: 0.32, metalness: 0.15 });
    const dark = new T.MeshStandardMaterial({ color: '#16243A', roughness: 0.2, metalness: 0.4 });
    const SHAPES = {
      car: [
        [extrude([[-0.46, 0.11], [0.46, 0.11], [0.47, 0.24], [0.2, 0.29], [-0.46, 0.29]], 0.46, 0.025), paint(), true],
        [extrude([[-0.4, 0.3], [0.2, 0.3], [0.04, 0.45], [-0.32, 0.45]], 0.4, 0.02), dark, false],
        [box(0.36, 0.02, 0.34, 0, 0.475, 0.14), paint(), true],
        [wheels(), dark, false],
      ],
      truck: [
        [T.mergeGeometries([box(0.46, 0.4, 0.26, 0, 0.32, -0.37), box(0.5, 0.5, 0.68, 0, 0.42, 0.13)]), paint(), true],
        [box(0.4, 0.15, 0.02, 0, 0.41, -0.505), dark, false],
        [wheels(), dark, false],
      ],
    };
    const padGeo = new T.BoxGeometry(1, 0.06, 1);
    const padMat = new T.MeshStandardMaterial({ roughness: 0.9 });
    const PAD = new T.Color('#3D66A3');
    const PAD_FULL = new T.Color('#2C4F86');
    const PAD_ON = new T.Color('#8DBBFF');

    let group = null;
    let pads = null;
    let sets = [];
    let data = { zones: [], cars: [], labels: [] };
    let hover = -1;
    const o = new T.Object3D();
    const col = new T.Color();
    const view = { yaw: -0.22, yawTo: -0.22, pitch: 0.62, dist: 40 };
    let introAt = 0;
    let frame = 0;
    let lost = false; // 描画先が失われている間は描かない
    let broken = false; // 影や車の材質を組み立てられなかった。描画先が戻るまで出さない
    const stop = () => { if (frame) cancelAnimationFrame(frame); frame = 0; tip.hidden = true; hide(canvas.parentElement); };
    // 材質を組み立てられないのは、描画先が失われかけている時か、端末が対応していない時。どちらも元の見た目に戻す
    renderer.debug.onShaderError = () => { broken = true; stop(); };

    function label(text) {
      const c = document.createElement('canvas');
      c.width = 128; c.height = 128;
      const g = c.getContext('2d');
      g.font = "800 92px 'Inter', sans-serif";
      g.textAlign = 'center';
      g.textBaseline = 'middle';
      g.fillStyle = '#E6EEFA';
      g.fillText(text, 64, 70);
      const map = new T.CanvasTexture(c);
      map.colorSpace = T.SRGBColorSpace;
      const s = new T.Sprite(new T.SpriteMaterial({ map, transparent: true, toneMapped: false }));
      s.scale.set(1.7, 1.7, 1);
      return s;
    }

    function paintPads() {
      data.zones.forEach((z, i) => {
        col.copy(i === hover ? PAD_ON : z.count >= z.capacity ? PAD_FULL : PAD);
        pads.setColorAt(i, col);
      });
      pads.instanceColor.needsUpdate = true;
    }

    function place(now) {
      const k = introAt ? now - introAt : INTRO * 2;
      sets.forEach(({ mesh, list }) => {
        list.forEach((c, i) => {
          // 奥の車から順に、上から降りて並ぶ
          const t = Math.max(0, Math.min(1, (k - c.delay) / 520));
          const e = 1 - (1 - t) ** 3;
          o.position.set(c.x, 0.06 + (1 - e) * 5, c.z);
          o.scale.setScalar(t ? 0.6 + e * 0.4 : 0.0001);
          o.updateMatrix();
          mesh.setMatrixAt(i, o.matrix);
        });
        mesh.instanceMatrix.needsUpdate = true;
      });
      return k < INTRO + 560;
    }

    function update() {
      data = layout();
      hover = -1;
      tip.hidden = true;
      if (group) {
        scene.remove(group);
        group.traverse((m) => {
          if (m.isSprite) { m.material.map.dispose(); m.material.dispose(); } else if (m.isInstancedMesh) m.dispose();
        });
      }
      group = new T.Group();
      pads = new T.InstancedMesh(padGeo, padMat, data.zones.length);
      pads.receiveShadow = true;
      data.zones.forEach((z, i) => {
        o.position.set(z.x, 0.03, z.z);
        o.scale.set(z.w, 1, z.d);
        o.updateMatrix();
        pads.setMatrixAt(i, o.matrix);
      });
      o.scale.setScalar(1);
      paintPads();
      group.add(pads);
      data.cars.forEach((c) => { c.delay = (c.x + 17) / 34 * 560 + (c.z + 10) / 22 * 800; });
      sets = [];
      ['car', 'truck'].forEach((kind) => {
        const list = data.cars.filter((c) => c.truck === (kind === 'truck'));
        if (!list.length) return;
        SHAPES[kind].forEach(([geo, mat, painted]) => {
          const mesh = new T.InstancedMesh(geo, mat, list.length);
          mesh.castShadow = true;
          mesh.receiveShadow = true;
          mesh.frustumCulled = false;
          if (painted) list.forEach((c, i) => mesh.setColorAt(i, col.set(c.color)));
          sets.push({ mesh, list });
          group.add(mesh);
        });
      });
      data.labels.forEach((l) => { const s = label(l.code); s.position.set(l.x, 0.7, l.z); group.add(s); });
      scene.add(group);
      place(performance.now());
      draw();
    }

    function tick(now) {
      frame = 0;
      if (lost || broken) return;
      if (!canvas.isConnected) { introAt = 0; return; } // ほかの画面に移ったら止める
      const moving = introAt ? place(now) : false;
      if (introAt && !moving) introAt = 0;
      view.yaw += (view.yawTo - view.yaw) * 0.16;
      const turning = Math.abs(view.yawTo - view.yaw) > 0.0005;
      const r = Math.cos(view.pitch) * view.dist;
      camera.position.set(Math.sin(view.yaw) * r, Math.sin(view.pitch) * view.dist, Math.cos(view.yaw) * r);
      camera.lookAt(0, 0, 1.6);
      renderer.render(scene, camera);
      if (moving || turning) draw();
    }
    function draw() { if (!frame && !lost && !broken) frame = requestAnimationFrame(tick); }

    function resize() {
      const host = canvas.parentElement;
      if (!host || !host.clientWidth || !host.clientHeight) return;
      const aspect = host.clientWidth / host.clientHeight;
      renderer.setSize(host.clientWidth, host.clientHeight, false);
      camera.aspect = aspect;
      // 横長でも縦長でも、全部の区画が入る距離まで下がる
      view.dist = Math.max(47, 100 / aspect);
      camera.updateProjectionMatrix();
      draw();
    }
    const watch = new ResizeObserver(resize);

    const ray = new T.Raycaster();
    const at = new T.Vector2();
    function pick(ev) {
      const b = canvas.getBoundingClientRect();
      at.set((ev.clientX - b.left) / b.width * 2 - 1, -(ev.clientY - b.top) / b.height * 2 + 1);
      ray.setFromCamera(at, camera);
      const hit = ray.intersectObject(pads)[0];
      return hit ? hit.instanceId : -1;
    }
    function setHover(i, ev) {
      if (i !== hover) {
        hover = i;
        paintPads();
        canvas.style.cursor = i < 0 ? 'grab' : 'pointer';
        draw();
      }
      tip.hidden = i < 0;
      if (i < 0) return;
      const z = data.zones[i];
      tip.innerHTML = `<b>${YU.esc(z.code)}</b>${z.count}台 <small>/ ${z.capacity}台</small>`;
      const b = canvas.getBoundingClientRect();
      tip.style.left = `${Math.max(60, Math.min(b.width - 60, ev.clientX - b.left))}px`;
      tip.style.top = `${Math.max(48, ev.clientY - b.top - 12)}px`;
    }
    let drag = null;
    canvas.addEventListener('pointerdown', (ev) => { drag = { x: ev.clientX, yaw: view.yawTo, moved: false }; canvas.setPointerCapture(ev.pointerId); });
    canvas.addEventListener('pointermove', (ev) => {
      if (drag && Math.abs(ev.clientX - drag.x) > 5) drag.moved = true;
      if (drag && drag.moved) {
        view.yawTo = Math.max(-0.95, Math.min(0.95, drag.yaw - (ev.clientX - drag.x) * 0.005));
        setHover(-1, ev);
        canvas.style.cursor = 'grabbing';
        draw();
        return;
      }
      setHover(pick(ev), ev);
    });
    canvas.addEventListener('pointerup', (ev) => {
      const click = drag && !drag.moved;
      drag = null;
      canvas.style.cursor = 'grab';
      if (!click) return;
      const i = pick(ev);
      if (i >= 0) App.go(`#/yard?loc=${encodeURIComponent(data.zones[i].code)}`);
    });
    canvas.addEventListener('pointercancel', () => { drag = null; });
    canvas.addEventListener('pointerleave', (ev) => { if (!drag) setHover(-1, ev); });
    canvas.addEventListener('webglcontextlost', () => { lost = true; stop(); });
    canvas.addEventListener('webglcontextrestored', () => {
      lost = false;
      broken = false;
      const host = canvas.parentElement;
      if (!host || !canvas.isConnected) return;
      update();
      resize();
      // 戻った直後の1枚で材質を組み立て直す。そこで失敗したら出さない
      requestAnimationFrame(() => { if (!lost && !broken && canvas.parentElement === host) { host.classList.remove('off'); host.classList.add('on'); } });
    });

    return {
      show(host, first) {
        watch.disconnect();
        host.append(canvas, tip);
        watch.observe(host);
        lost = renderer.getContext().isContextLost();
        if (lost || broken) { hide(host); return; }
        update();
        if (first && !still()) { introAt = performance.now(); view.yaw = -0.75; }
        resize();
        // 最初の1枚を描けてから見せる（描けなかったら、元の見た目のまま）
        requestAnimationFrame(() => { if (!lost && !broken && canvas.parentElement === host) { host.classList.remove('off'); host.classList.add('on'); } });
      },
    };
  }

  function mount(host) {
    if (!host) return;
    if (failed) { hide(host); return; }
    if (stage) { stage.show(host, false); return; }
    // 画面の入場の動きと札の数え上げが終わってから始める（3D の準備は重く、先に始めると動きが止まって見える）
    new Promise((ok) => { setTimeout(ok, still() ? 0 : 1100); }).then(() => (document.querySelector('[data-yard3d]') ? load() : null)).then(() => {
      if (!window.THREE) return;
      const now = document.querySelector('[data-yard3d]'); // 読み込みの間に画面が変わっていることがある
      if (!now) return;
      const first = !stage;
      if (first) stage = build();
      stage.show(now, first);
    }).catch(() => { failed = true; document.querySelectorAll('[data-yard3d]').forEach(hide); });
  }

  return { mount, load, surface };
})();
