import shader from './material.glsl?raw';
import { draw } from './canvas.js';

// 参照本机 ego lite 的圆片比例和运动参数，独立实现。角度单位为度，长度为 CSS 像素。
const $ = id=>document.getElementById(id);
const deg=Math.PI/180, designDiameter=412.869;
const baseGap=(637.846-206.4345)*32/designDiameter;
const baseAngles=[.2,Math.acos(208.908/designDiameter),Math.acos(106.308/designDiameter)];
const defaults=Object.freeze({
  diameter:64, gap:baseGap, opacity:55, rpm:6, duration:1.2, lighting:100,
  left:baseAngles[0]/deg,middle:baseAngles[1]/deg,right:baseAngles[2]/deg
});
const params={...defaults};
const canvas=$('scene'), flat=$('flat');
const ctx=flat.getContext('2d',{alpha:false});
const axes=[206.4345,419.668,637.846].map(x=>(x-423.5)*2/(637.846-206.4345));
const restAngles=()=>[params.left*deg,params.middle*deg,params.right*deg];
const clamp=x=>Math.min(1,Math.max(-1,x));
const media=matchMedia('(prefers-reduced-motion: reduce)');
let hardware=null, useGlass=true, restoring=false;
const lens={x:0,y:0,targetX:0,targetY:0};

// WebGL 1，单个覆盖画布的三角形。所有交点和材质计算都在片元阶段完成。
function setupGPU() {
  const gl=canvas.getContext('webgl',{
    alpha:true,premultipliedAlpha:true,antialias:false,
    stencil:false,depth:false,preserveDrawingBuffer:true
  });
  if(!gl) throw Error('当前浏览器无法创建 WebGL 上下文');
  function compile(type,src) {
    const shader=gl.createShader(type);
    gl.shaderSource(shader,src);
    gl.compileShader(shader);
    if(!gl.getShaderParameter(shader,gl.COMPILE_STATUS)) throw Error(gl.getShaderInfoLog(shader));
    return shader;
  }
  const program=gl.createProgram();
  const vert=compile(gl.VERTEX_SHADER,'attribute vec2 pos; void main(){ gl_Position=vec4(pos,0.,1.); }');
  const frag=compile(gl.FRAGMENT_SHADER,shader);
  for(const s of [vert,frag]) { gl.attachShader(program,s);gl.deleteShader(s); }
  gl.linkProgram(program);
  if(!gl.getProgramParameter(program,gl.LINK_STATUS)) throw Error(gl.getProgramInfoLog(program));
  gl.useProgram(program);
  gl.disable(gl.DITHER);
  gl.bindBuffer(gl.ARRAY_BUFFER,gl.createBuffer());
  gl.bufferData(gl.ARRAY_BUFFER,new Float32Array([-1,3,-1,-1,3,-1]),gl.STATIC_DRAW);
  const pos=gl.getAttribLocation(program,'pos');
  gl.vertexAttribPointer(pos,2,gl.FLOAT,false,0,0);
  gl.enableVertexAttribArray(pos);
  const loc=name=>gl.getUniformLocation(program,name);
  const positions=loc('centers'), field=loc('extent'), origin=loc('corner');
  const resolution=loc('sizePx'), rotations=loc('yaw'), pointer=loc('gaze'), strength=loc('densityScale');
  for(const [key,tone] of Object.entries({horizon:255,sky:180,floorLight:196,sideLight:198,material:240,insideLight:230})){
    const value=tone/255;
    gl.uniform3f(loc(key),value,value,value);
  }
  const axesX=[206.4345,419.668,637.846];
  return function paint(angles) {
    const {width,height}=canvas;
    const delta=(params.gap/baseGap)*(64/params.diameter);
    const worldWidth=designDiameter+32+434.131*delta;
    gl.viewport(0,0,width,height);
    gl.uniform2f(resolution,width,height);
    gl.uniform2f(field,worldWidth,428.869);
    gl.uniform2f(origin,423.5-worldWidth/2,-8);
    gl.uniform3fv(positions,axesX.map(x=>78+(x-423.5)*delta));
    gl.uniform3fv(rotations,angles);
    gl.uniform2f(pointer,lens.x*params.lighting/100,lens.y*params.lighting/100);
    gl.uniform1f(strength,params.opacity/55);
    gl.drawArrays(gl.TRIANGLES,0,3);
  };
}


// 两个画布只显示一个，共用同一套指针输入和时间轴，切换画法不重启翻转。
let geometry,frame,previousTime,lastX,autoAngle=0,follow=true;
let running=!media.matches;
const discs=axes.map(()=>({angle:0,over:false,motion:null,handle:undefined,pointer:null,samples:[]}));
// 保留最近一次真正画出的姿态，暂停切换渲染方式时也不跳帧。
let presented=[0,0,0];
function render() {
  const turns=presented;
  if(useGlass && hardware) hardware(restAngles().map((a,i)=>a+turns[i]));
  else draw(ctx,geometry.flatScale,turns.map(a=>a/deg),params,lens.x);
}
function selectMode(glass) {
  useGlass=Boolean(glass && hardware);
  canvas.hidden=!useGlass;
  flat.hidden=useGlass;
  $('modeName').textContent=useGlass?'WebGL':'Canvas 2D';
  $('renderer').title=hardware?'按 C 切换画法，保持当前角度':'WebGL 不可用，已切换到 Canvas 2D';
  $('renderer').disabled=!hardware;
  $('lighting').parentElement.hidden=!useGlass;
  if(geometry) render();
}
function startGL() {
  try { hardware=setupGPU(); }
  catch(error){ console.warn('玻璃渲染初始化失败',error);hardware=null; }
  selectMode(true);
}
canvas.addEventListener('webglcontextlost',e=>{
  e.preventDefault();restoring=useGlass;hardware=null;selectMode(false);
});
canvas.addEventListener('webglcontextrestored',()=>{
  startGL();selectMode(restoring);
});
$('renderer').onclick=()=>selectMode(!useGlass);

function resize() {
  const d=params.diameter;
  const w=d*(1+32/designDiameter)-2*axes[0]*params.gap;
  const h=d*(1+16/designDiameter);
  const bounds=$('stage').getBoundingClientRect();
  const fit=Math.max(.02,Math.min(1,(bounds.width-6)/w,(bounds.height-6)/h));
  const shift=Math.min(78*d/designDiameter,params.gap*78/((637.846-206.4345)/2));
  const offset=Math.min(shift*fit,Math.max(0,(bounds.width-w*fit)*.5));
  const cx=bounds.x+bounds.width*.5+offset, cy=bounds.y+bounds.height*.5;
  const ratio=Math.min(2,devicePixelRatio);
  // 保持单位坐标的精度；把显示矩形贴齐物理像素，避免浏览器二次插值。
  const screenWidth=Math.max(1,Math.round(w*fit)),screenHeight=Math.max(1,Math.round(h*fit));
  const snap=v=>Math.round(v*devicePixelRatio)/devicePixelRatio-v;
  const left=offset+snap(cx-screenWidth*.5),top=snap(cy-screenHeight*.5);
  for(const el of [canvas,flat]){
    const pix=el===canvas?ratio:2;
    el.width=Math.max(1,Math.round(screenWidth*pix));
    el.height=Math.max(1,Math.round(screenHeight*pix));
    el.style.width=screenWidth+'px';el.style.height=screenHeight+'px';
    el.style.transform='translate('+left+'px,'+top+'px)';
  }
  geometry={width:w,height:h,fit,x:cx,y:cy,flatScale:fit*2};
  unhover();render();
}
function unhover(){
  lastX=undefined;
  for(const d of discs) d.over=false;
}
function contains(i,x,y,live=false){
  const r=params.diameter*geometry.fit*.5;
  // 第一片只在玻璃材质中有额外倾角。触发区域使用静止时的正面。
  const a=restAngles()[i]-(i === 0 ? .2 : 0)+(live?discs[i].angle:0);
  const half=r*Math.abs(Math.cos(a));
  const dx=x-geometry.x-axes[i]*params.gap*geometry.fit;
  const dy=y-geometry.y;
  return half>1.e-6 && (dx/half)**2+(dy/r)**2<=1;
}
function glide(d,arc,seconds) {
  d.motion={kind:'glide',start:d.angle,arc,seconds};
  drive(d);
}
function point(x,y) {
  const sign=lastX!==undefined && x<lastX?-1:1;
  lastX=x;
  if(!running || !follow) return;
  lens.targetX=clamp((x-geometry.x)*2/innerWidth);
  lens.targetY=clamp((geometry.y-y)*2/innerHeight);
  discs.forEach((d,i)=>{
    const hit=contains(i,x,y);
    if(hit && !d.over && d.pointer===null && !d.motion)
      glide(d,sign*2*Math.PI,params.duration);
    d.over=hit;
  });
  wake();
}
// 每个圆片单独预约角度更新，多个更新共享一个绘制回调。
// 如果反光变化已排好一次绘制，后来进入的圆片不会插到这次绘制之前。
function drive(d) {
  if(!running || document.hidden || !d.motion || d.handle!==undefined) return;
  d.handle=requestAnimationFrame(stamp=>stepDisc(d,stamp));
}
function stepDisc(d,stamp) {
  d.handle=undefined;
  const m=d.motion;
  if(!m) return;
  if(m.startTime===undefined) m.startTime=stamp-(m.elapsed ?? 0);
  const dt=Math.min(.032,Math.max(0,stamp-(m.lastTime ?? stamp))*.001);
  m.lastTime=stamp;
  m.elapsed=stamp-m.startTime;
  let settled;
  if(m.kind==='glide') {
    const u=Math.min(1,m.elapsed/(1000*m.seconds));
    d.angle=m.start+m.arc*(1-(1-u)**2);
    settled=Math.abs(m.arc)*(1-u)**2<.001;
  } else {
    m.speed+=(60*(m.goal-d.angle)-11*m.speed)*dt;
    d.angle+=m.speed*dt;
    settled=Math.abs(m.goal-d.angle)+.1*Math.abs(m.speed)<.001;
  }
  if(settled){d.angle=0;d.motion=null;}
  else drive(d);
  wake();
}
function stopDisc(d) {
  if(d.handle!==undefined)cancelAnimationFrame(d.handle);
  d.handle=undefined;
  if(d.motion) {
    d.motion.startTime=undefined;
    d.motion.lastTime=undefined;
  }
}
function wake(){
  if(frame===undefined && running && !document.hidden) frame=requestAnimationFrame(paintFrame);
}
function paintFrame(stamp) {
  frame=undefined;
  const dt=previousTime===undefined?0:Math.max(0,(stamp-previousTime)*.001);
  previousTime=stamp;
  if(!follow)autoAngle=(autoAngle-dt*params.rpm*Math.PI/30)%(2*Math.PI);
  else if(autoAngle) {
    autoAngle*=Math.exp(-dt/.125);
    if(Math.abs(autoAngle)<.00025)autoAngle=0;
  }
  const dx=lens.targetX-lens.x,dy=lens.targetY-lens.y;
  lens.x+=dx*.12;lens.y+=dy*.12;
  presented=discs.map(d=>autoAngle+d.angle);
  render();
  if(!follow || autoAngle || Math.abs(dx)+Math.abs(dy)>.002)wake();
  else previousTime=undefined;
}

// 非鼠标输入直接拖动。取最近 100 ms 的速度，快速甩动滑行，轻放则阻尼回正。
const stage=$('stage');
function recordSample(d,e) {
  const t=e.timeStamp;
  d.samples=d.samples.filter(s=>t-s.t<=100);
  d.samples.push({t,a:d.angle});
}
stage.addEventListener('pointerdown',e=>{
  if(e.pointerType==='mouse'||e.button!==0||!follow||!running)return;
  for(let i=2;i>=0;i--){
    const d=discs[i];
    if(d.pointer!==null || !contains(i,e.clientX,e.clientY,true))continue;
    stage.setPointerCapture(e.pointerId);
    stopDisc(d);d.motion=null;d.pointer=e.pointerId;d.samples=[];d.last=e.clientX;
    recordSample(d,e);
    e.preventDefault();break;
  }
});
window.addEventListener('pointermove',e=>{
  if(e.pointerType==='mouse'){
    if(e.target.closest?.('aside')){unhover();return;}
    point(e.clientX,e.clientY);
    return;
  }
  const d=discs.find(item=>item.pointer===e.pointerId);
  if(!d || !running)return;
  d.angle+=Math.PI*(e.clientX-d.last)/(params.diameter*geometry.fit);
  d.last=e.clientX;recordSample(d,e);wake();
},{passive:true});
function endDrag(e) {
  const d=discs.find(item=>item.pointer===e.pointerId);
  if(!d)return;
  d.pointer=null;
  const first=d.samples.find(s=>e.timeStamp-s.t<=100);
  d.samples=[];
  const dt=first?(e.timeStamp-first.t)/1000:0;
  const v=dt>0 && e.type==='pointerup'?(d.angle-first.a)/dt:0;
  const half=Math.PI;
  const final=d.angle+v*Math.abs(v)/16;
  let goal=half*Math.round(final/half);
  if(Math.abs(v)<2.5) {
    d.motion={kind:'spring',goal,speed:v};
    drive(d);
  }else{
    const sign=Math.sign(v);
    if((goal-d.angle)*sign<.3)goal+=sign*half;
    glide(d,goal-d.angle,2*(goal-d.angle)/v);
  }
}
for(const evt of ['pointerup','pointercancel','lostpointercapture'])stage.addEventListener(evt,endDrag);
function freeInputs() {
  unhover();
  for(const d of discs)if(d.pointer!==null) {
    const id=d.pointer;d.pointer=null;d.samples=[];
    if(stage.hasPointerCapture(id))stage.releasePointerCapture(id);
    d.motion={kind:'spring',goal:Math.PI*Math.round(d.angle/Math.PI),speed:0};
    drive(d);
  }
}
document.documentElement.addEventListener('pointerleave',unhover);
window.onblur = () => { freeInputs(); wake(); };

function syncMode(){
  $('rpm').parentElement.hidden=follow;
  $('duration').parentElement.hidden=!follow;
  $('follow').setAttribute('aria-checked',String(follow));
}
$('follow').onclick=()=>{
  freeInputs();follow=!follow;
  if(follow)autoAngle-=Math.PI*Math.round(autoAngle/Math.PI);
  else lens.targetX=lens.targetY=0;
  syncMode();wake();
};
function playback(on) {
  running=on;
  freeInputs();
  const pending=discs.filter(d=>d.motion);
  for(const d of pending)stopDisc(d);
  if(frame!==undefined)cancelAnimationFrame(frame);
  frame=previousTime=undefined;
  for(const d of pending)drive(d);
  $('play').dataset.running=String(on);
  const label=on?'暂停':'播放';
  $('play').setAttribute('aria-label',label);
  $('play').title=label+' (空格)';
  wake();
}
document.addEventListener('visibilitychange',()=>playback(running));
media.addEventListener('change',()=>playback(!media.matches));
function rewind() {
  freeInputs();autoAngle=0;
  for(const d of discs) {stopDisc(d);d.angle=0;d.motion=null;}
  presented=[0,0,0];
  lens.x=lens.y=lens.targetX=lens.targetY=0;
  previousTime=undefined;render();wake();
}

const controls = [
  ['rpm','自动转速',.5,20,.5,' 转/分'],
  ['duration','单圈时长',.4,3,.05,' 秒'],
  ['left','左片相位',-180,180,.01,'°'],
  ['middle','中片相位',-180,180,.01,'°'],
  ['right','右片相位',-180,180,.01,'°'],
  ['gap','圆心间距',0,96,.01,' px'],
  ['lighting','反光跟随',0,150,1,'%'],
  ['opacity','不透明度',0,100,1,'%'],
  ['diameter','直径',32,192,1,' px']
];
const sync = controls.map(([key,name,min,max,step,unit])=>{
  const row = document.createElement('div');
  row.className = 'row';
  row.innerHTML = '<label for="'+key+'">'+name+'</label><output for="'+key+'"></output><input type="range" id="'+key+'">';
  $('sliders').append(row);
  const input = $(key);
  Object.assign(input,{min,max,step});
  function update(){
    const v = Math.round(params[key]*100)/100;
    input.value = v;
    input.style.setProperty('--pct',100*(v-min)/(max-min)+'%');
    input.setAttribute('aria-valuetext', v+unit);
    row.querySelector('output').value = v+unit;
  }
  input.oninput = () => {
    params[key] = input.valueAsNumber;
    update();
    if(key==='gap' || key==='diameter') resize();
    else render();
  };
  update();
  return update;
});
function panel(open){
  $('settings').hidden = !open;
  $('toggle').setAttribute('aria-expanded',String(open));
  if(!open) $('toggle').focus({preventScroll:true});
  else $('close').focus({preventScroll:true});
}
$('toggle').onclick = () => panel($('settings').hidden);
$('close').onclick = () => panel(false);
$('play').onclick = () => playback(!running);
$('first').onclick = () => { playback(false); rewind(); render(); };
$('reset').onclick = () => {
  Object.assign(params,defaults);
  sync.forEach(update=>update());
  rewind(); resize();
};
document.addEventListener('keydown',e=>{
  if(e.code==='KeyC' && !e.repeat && !e.metaKey && !e.altKey && !e.ctrlKey) $('renderer').click();
  if(e.code==='KeyM' && !e.repeat && !e.metaKey && !e.altKey && !e.ctrlKey) $('follow').click();
  if(e.key==='Escape' && !$('settings').hidden) panel(false);
  if(e.code==='Space' && !e.target.closest('button,input') && !e.repeat){
    e.preventDefault(); playback(!running);
  }
});
syncMode();
startGL();
new ResizeObserver(resize).observe(stage);
window.addEventListener('resize',resize);
resize();
playback(running);
