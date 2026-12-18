// 集計のシンボル。WebGL は全ての札で1つを共有し、静止中は描画しない。
// 描画に失敗したとき・描画先（WebGL のコンテキスト）が失われている間は、札の絵を外して同じ意味の SVG に戻す。
window.Symbols3D = (() => {
  const palette = { blue:'#2464db', red:'#ed342b', amber:'#e68b00', teal:'#008d96', green:'#069f64', purple:'#8051ce' };
  const reduced = matchMedia('(prefers-reduced-motion: reduce)');
  const wide = matchMedia('(min-width: 480px)');
  let stage;
  let off = false; // 描画先が失われている、または材質を組み立てられなかった
  let last = null; // 最後に札を入れた画面。描画先が戻ったら入れ直す
  const clear = () => document.querySelectorAll('.tile-ic[data-symbol] canvas').forEach(c => c.remove());
  const size = 128;

  function build(T) {
    const renderer = new T.WebGLRenderer({...Yard3D.surface({alpha:true,antialias:true,powerPreference:'low-power'}),alpha:true,antialias:true,powerPreference:'low-power'});
    renderer.debug.onShaderError = () => { off = true; clear(); };
    renderer.domElement.addEventListener('webglcontextlost',() => { off = true; clear(); });
    renderer.domElement.addEventListener('webglcontextrestored',() => { off = false; if (last?.isConnected) mount(last,true); });
    renderer.setSize(size,size,false);
    const camera = new T.PerspectiveCamera(30,1,.1,20);
    camera.position.z = 5;
    const scene = new T.Scene();
    const light = new T.DirectionalLight('#ffffff',2.35);
    light.position.set(-3,6,5);
    scene.add(light,new T.HemisphereLight('#ffffff','#adb6dc',1.55));
    const cache = new Map();
    const white = new T.MeshBasicMaterial({color:'#ffffff'});
    function make(name,tone) {
      const group = new T.Group();
      const enamel = new T.MeshStandardMaterial({color:palette[tone],metalness:.08,roughness:.38});
      const shape = new T.Shape();
      if (name === 'alert') {
        shape.moveTo(-.13,.87);
        shape.quadraticCurveTo(0,1.1,.13,.87);
        shape.lineTo(.99,-.61);
        shape.quadraticCurveTo(1.12,-.86,.85,-.86);
        shape.lineTo(-.85,-.86);
        shape.quadraticCurveTo(-1.12,-.86,-.99,-.61);
      } else if (name === 'bill' || name === 'list') {
        shape.moveTo(-.75,.93);
        shape.lineTo(.75,.93);
        shape.lineTo(.75,-.93);
        for (let x=.5;x>-.7;x-=.5) {
          shape.lineTo(x,-.76);
          shape.lineTo(x-.25,-.93);
        }
      } else {
        shape.absarc(0,0,.95,0,Math.PI*2,false);
      }
      shape.closePath();
      const body = new T.ExtrudeGeometry(shape,{depth:.24,bevelSize:.068,bevelThickness:.07,bevelSegments:4,curveSegments:32});
      body.translate(0,0,-.12);
      group.add(new T.Mesh(body,enamel));
      const face = new T.Group();
      face.position.z = .21;
      group.add(face);
      function dot(x,y,r) {
        const mesh = new T.Mesh(new T.CylinderGeometry(r,r,.05,24),white);
        mesh.rotation.x = Math.PI/2;
        mesh.position.set(x,y,0);
        face.add(mesh);
      }
      function line(x,y,u,v,w=.15) {
        const mesh = new T.Mesh(new T.BoxGeometry(Math.hypot(u-x,v-y),w,.05),white);
        mesh.rotation.z = Math.atan2(v-y,u-x);
        mesh.position.set((x+u)/2,(y+v)/2,0);
        face.add(mesh);
        dot(x,y,w/2);
        dot(u,v,w/2);
        return mesh;
      }
      let move = () => {};
      if (name === 'alert') {
        line(0,.34,0,-.15,.21);
        dot(0,-.51,.12);
        move = t => { face.scale.y = 1+.24*t; };
      } else if (name === 'clock') {
        for (let i=0;i<4;i++) dot(.74*Math.cos(i*Math.PI/2),.74*Math.sin(i*Math.PI/2),.055);
        line(0,0,.39,-.21);
        const hand = new T.Group();
        const start = face.children.length;
        line(0,0,0,.52);
        hand.add(...face.children.slice(start));
        face.add(hand);
        move = t => { hand.rotation.z = -1.1*t; };
      } else if (name === 'check') {
        line(-.5,0,-.15,-.35,.21);
        line(-.15,-.35,.52,.38,.21);
        move = t => face.scale.setScalar(1+.18*t);
      } else if (name === 'arrive' || name === 'shipOut') {
        const d = name === 'arrive' ? -1 : 1;
        line(0,-.25,0,.55,.18);
        for (const s of [-1,1]) line(0,.15+.4*d,.35*s,.15+.04*d,.18);
        const arrow = new T.Group();
        arrow.add(...face.children.slice());
        face.add(arrow);
        line(-.49,-.53,.49,-.53);
        move = t => { arrow.position.y = d*.14*t; };
      } else if (name === 'car') {
        line(-.39,.04,-.25,.4,.13);
        line(.39,.04,.25,.4,.13);
        line(-.25,.4,.25,.4,.13);
        line(-.44,-.12,.44,-.12,.36);
        for (const s of [-1,1]) line(s*.41,-.22,s*.41,-.4,.19);
      } else if (name === 'yen') {
        for (const s of [-1,1]) line(s*.4,.53,0,.04);
        line(0,.04,0,-.54);
        for (const y of [-.07,-.32]) line(-.34,y,.34,y,.11);
      } else {
        for (const y of [.45,.06,-.33]) line(-.43,y,y<0 ? .1 : .43,y,.13);
      }
      return {group,move};
    }
    return (el,ctx,t) => {
      if (off) return;
      const {symbol,tone} = el.dataset;
      const key = symbol+tone;
      if (!cache.has(key)) cache.set(key,make(symbol,tone));
      const {group,move} = cache.get(key);
      group.rotation.set(-.15,.32-.72*t,0);
      group.scale.set(1-.05*t,1+.1*t,1);
      move(t);
      scene.add(group);
      renderer.render(scene,camera);
      scene.remove(group);
      ctx.clearRect(0,0,size,size);
      ctx.drawImage(renderer.domElement,0,0);
    };
  }

  function attach(el,changed) {
    const canvas = document.createElement('canvas');
    canvas.width = canvas.height = size;
    const ctx = canvas.getContext('2d');
    stage(el,ctx,0);
    if (off) return;
    el.append(canvas);
    const tile = el.closest('.tile');
    let frame;
    function play() {
      if (frame || off || reduced.matches) return;
      const start = performance.now();
      const duration = parseFloat(getComputedStyle(tile).getPropertyValue('--tz-t-count')) || 700;
      function tick(now) {
        frame = 0;
        if (off || !el.isConnected) return;
        const progress = reduced.matches ? 1 : Math.min(1,Math.max(0,(now-start)/duration));
        stage(el,ctx,Math.sin(Math.PI*progress));
        if (progress < 1) frame = requestAnimationFrame(tick);
      }
      frame = requestAnimationFrame(tick);
    }
    tile.addEventListener('pointerenter',play);
    tile.addEventListener('focus',play);
    if (changed) play();
  }

  let previous = new Map();
  async function mount(root,again) {
    const nodes = [...root.querySelectorAll('.tile-ic[data-symbol]')];
    last = root;
    const before = again ? new Map() : previous;
    if (!again) previous = new Map(nodes.map((el,i) => [i,root.dataset.view + '/' + el.dataset.symbol + '/' + el.dataset.tone]));
    if (off || !wide.matches || !nodes.length) return;
    try {
      await Yard3D.load();
      for (const [i,el] of nodes.entries()) {
        if (off || !el.isConnected || (again && el.querySelector('canvas'))) continue;
        stage ||= build(window.THREE);
        const old = before.get(i);
        attach(el,old?.startsWith(root.dataset.view + '/') && old !== previous.get(i));
      }
    } catch { /* WebGL が使えない場合は同じ意味の SVG を残す */ }
  }
  return {mount};
})();
