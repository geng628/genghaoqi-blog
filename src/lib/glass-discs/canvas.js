const deg = Math.PI / 180;
// 保留上一版的 CPU 渲染，供切换对比和 WebGL 不可用时使用。
// 在竖直方向逐行求薄圆柱的投影。正面、侧壁及轮廓共用同一条边界，
// 淡色高光放在轮廓以内，避免附加描边改变圆片的宽度。
const clamp01 = x => Math.min(1,Math.max(0,x));
function axis(i,p) {
  // 按参考画面估算轴心位置，间距滑块控制平均距离。
  return [-1.01,-.018,.996][i]*p.gap;
}
const packed = [];
for (let i=0;i<256;i++) packed.push(0xff000000 | i*0x010101);
let pixels, gray;
export function draw(c,scale,rotations,p,light=0) {
  const {width,height}=c.canvas;
  if(!pixels || pixels.width!==width || pixels.height!==height) {
    pixels=c.createImageData(width,height);
    gray=new Uint32Array(pixels.data.buffer);
  }
  gray.fill(0xffffffff);
  const radius=scale*p.diameter/2, unit=radius/64;
  const angles=[p.left,p.middle,p.right];
  for(let i=0;i<3;i++) {
    const a=(angles[i]+rotations[i])*deg;
    const u=Math.cos(a),v=Math.sin(a),face=Math.abs(u),side=Math.abs(v);
    const direction=u*v<0?-1:1;
    const cx=width/2+scale*axis(i,p);
    const bevel=3.2*side, narrow=side**14, grazing=side**48;
    const reflect=Math.exp(-(((face-.5)/.21)**2));
    const dim=clamp01((.5-face)*4);
    const alpha=p.opacity/100;
    const shallow=clamp01((.44-side)*4.5);
    const wallDip=clamp01(1-Math.abs(face-.51)*6);
    const baseTone=4.32+side**4;
    const frontMix=clamp01(bevel*1.5);
    const thinMix=Math.min(1,face*12);
    const minY=Math.max(0,Math.floor(height/2-radius));
    const maxY=Math.min(height,Math.ceil(height/2+radius));
    for(let y=minY;y<maxY;y++) {
      const t=(y+.5-height/2)/radius, ay=Math.abs(t);
      const chord=Math.sqrt(Math.max(0,1-t*t));
      const half=64*chord*face+bevel;
      const normal=Math.max(.01,chord/Math.hypot(chord,t*face));
      const x0=Math.max(0,Math.floor(cx-half*unit));
      const x1=Math.min(width,Math.ceil(cx+half*unit));
      const body=baseTone+.9*t+4*t*t
          + narrow*(1.2+12*t*t) + grazing*(10*t*t-1)+light*.45*t;
      const rim=15+17*reflect+(16-13*reflect)*Math.sin(Math.PI*ay)**2-8*dim+ay*(7+9*dim);
      const shine=clamp01(1-Math.abs(ay-.7)*9);
      const wall=16+28*clamp01((side-.06)*6)+12*ay**4
          -dim*38*(1-ay*ay)**2-wallDip*(8*(1-ay)**3+shine*15);
      const rimCenter=(.42+.52*reflect)+.31*ay;
      const rimSize=1/(.94+.51*reflect+.17*ay);
      const softRim=.38+.62*normal;
      const innerSize=1.02+.2*ay;
      const glimmer=dim*(1-ay)*thinMix;
      const thinWall=shallow*(17*Math.sin(Math.PI*ay)**2-18-10*ay**4);

      for(let x=x0;x<x1;x++) {
        const local=(x+.5-cx)*direction/unit;
        const fromLeft=half+local,fromRight=half-local;
        const coverage=clamp01(Math.min(fromLeft,fromRight)*unit+.5);
        const across=clamp01((2*bevel-fromLeft)*unit*softRim+.5+.45*ay**4)*Math.min(1,bevel*2);
        const outer=Math.max(0,1-((fromRight*normal-rimCenter)*rimSize)**2);
        const inner=Math.max(0,1-((fromLeft*normal-rimCenter)*rimSize)**2);
        const joint=Math.max(0,1-(((fromLeft-2*bevel)*normal-.16)/innerSize)**2);
        const edge=Math.max(outer,(1-frontMix)*inner+frontMix*joint*(.36+.30*shallow))*thinMix;
        const front=body+edge*rim*(1-.25*shallow*frontMix);
        const glint=glimmer*(Math.max(0,1-Math.abs(fromLeft-2.85))*18+Math.max(0,1-Math.abs(fromLeft-5.98))*24);
        const contour=clamp01(.19+fromLeft*softRim+.56*shallow*(1-ay));
        const band=(wall+thinWall)*contour+glint;
        const shade=front+(band-front)*across;
        const feather=clamp01(.39+Math.min(fromLeft,fromRight)*unit*normal+.53*normal**2);
        const k=y*width+x, prior=255-(gray[k]&255);
        const value=255-Math.round(prior+(shade/.55-prior)*alpha*coverage*feather);
        gray[k]=packed[value];
      }
    }
  }
  c.putImageData(pixels,0,0);
}
