precision highp float;

// 以圆片直径 412.869 为基准，保持几何、距离阈值和灯光在同一坐标系中。
uniform vec2 sizePx, extent, corner, gaze;
uniform vec3 yaw, centers;
uniform float densityScale;
uniform vec3 horizon,sky,floorLight;
uniform vec3 material,insideLight,sideLight;
const float radius=412.869*.5;
const float capZ=10.5;
const float nearCut=.02;
const float miss=1.e9;
const vec2 pivot=vec2(345.5,radius);

struct Ray { vec3 p; vec3 v; };
struct Surface { float at; vec3 normal; };

vec3 turnY(vec3 v, vec2 cs) {
    return vec3(cs.x*v.x+cs.y*v.z,v.y,-cs.y*v.x+cs.x*v.z);
}

// 面与侧壁分别验证射线交点。先在局部空间混合倒角法线，最后才转回世界空间。
void capTest(Ray ray, float side, inout Surface hit) {
    float d=(side*capZ-ray.p.z)/ray.v.z;
    if(d<=nearCut || d>=hit.at) return;
    vec2 spot=ray.p.xy+d*ray.v.xy;
    float r=length(spot);
    if(r>radius) return;
    float amount=.7*smoothstep(radius-5.,radius,r);
    vec3 outward=vec3(spot/max(r,.0001),0.);
    hit=Surface(d,normalize(mix(vec3(0.,0.,side),outward,amount)));
}
void wallTest(Ray ray, float d, inout Surface hit) {
    if(d<=nearCut || d>=hit.at) return;
    vec3 spot=ray.p+d*ray.v;
    if(abs(spot.z)>capZ) return;
    float amount=.7*smoothstep(capZ-5.,capZ,abs(spot.z));
    vec3 outward=vec3(spot.xy/radius,0.);
    hit=Surface(d,normalize(mix(outward,vec3(0.,0.,sign(spot.z)),amount)));
}
void intersectPlate(Ray beam, vec3 center, float angle, inout Surface closest) {
    vec2 cs=vec2(cos(angle),sin(angle));
    vec2 inverseCS=vec2(cs.x,-cs.y);
    Ray local=Ray(turnY(beam.p-center,inverseCS),turnY(beam.v,inverseCS));
    Surface candidate=Surface(closest.at,vec3(0.));
    if(abs(local.v.z)>1.e-6) {
        capTest(local, 1.,candidate);
        capTest(local,-1.,candidate);
    }
    vec2 v=local.v.xy,p=local.p.xy;
    float a=dot(v,v), b=dot(p,v), c=dot(p,p)-radius*radius;
    float determinant=b*b-a*c;
    if(a>1.e-8 && determinant>=0.) {
        float spread=sqrt(determinant);
        wallTest(local,(-b-spread)/a,candidate);
        wallTest(local,(-b+spread)/a,candidate);
    }
    if(candidate.at<closest.at) {
        closest=Surface(candidate.at,turnY(candidate.normal,cs));
    }
}

vec3 sampleLight(vec3 d, float edgeGain) {
    vec2 angle=gaze*vec2(.6,.35);
    vec3 horizontal=turnY(d,vec2(cos(angle.x),sin(angle.x)));
    float vertical=cos(angle.y)*horizontal.y-sin(angle.y)*horizontal.z;
    vec3 light=mix(horizon,sky,smoothstep(0.,.55,vertical));
    light=mix(light,floorLight,smoothstep(0.,.35,-vertical));
    return mix(light,sideLight,edgeGain*smoothstep(.3,.85,abs(horizontal.x)));
}
vec3 studio(vec3 dir,float coeff){return sampleLight(normalize(dir),coeff);}
float sheen(vec3 direction,vec3 normal) {
    float facing=clamp(-dot(direction,normal),0.,1.);
    return .1+.9*pow(1.-facing,5.);
}

// 几何光线使用正交投影。环境光取样另加视角偏移。
// 反射和吸收使用 RGB 向量累积，离开玻璃时沿三个方向分别取样。
vec4 shade(vec2 uv) {
    const vec3 forward=vec3(0.,0.,-1.);
    Ray ray=Ray(vec3(uv,4000.),forward);
    vec3 skew=vec3(uv,0.)*.0011;
    vec3 tintAccum=vec3(0.);float energy=1.,lengthInGlass=0.,previousTint=0.;
    bool internal=false;
    for(int hop=0;hop<10;hop++){
        Surface hit=Surface(miss,vec3(0.));
        for(int i=0;i<3;i++){
            vec3 center=vec3(centers[i],0.,450.*(float(i)-1.));
            intersectPlate(ray,center,yaw[i],hit);
        }
        if(hit.at==miss) {
            if(hop==0) return vec4(0.);
            break;
        }
        vec3 contact=ray.p+hit.at*ray.v;
        vec3 normal=hit.normal;
        if(dot(normal,ray.v)>0.)normal=-normal;
        if(internal) {
            lengthInGlass+=hit.at;
            float tint=min(.2,1.-exp(-.0075*lengthInGlass));
            float weight=(1.-tint)/(1.-previousTint);
            previousTint=tint;
            tintAccum+=energy*(1.-weight)*material;
            energy*=weight;
            vec3 exitRay=refract(ray.v,normal,1.5);
            if(dot(exitRay,exitRay)<.000001)ray.v=reflect(ray.v,normal);
            else {
                float spec=sheen(exitRay,normal);
                tintAccum+=energy*spec*insideLight;
                energy*=1.-spec;
                ray.v=exitRay;
                internal=false;
            }
        } else {
            float spec=sheen(ray.v,normal);
            tintAccum+=energy*spec*studio(reflect(ray.v,normal)+skew,.08);
            energy*=1.-spec;
            ray.v=refract(ray.v,normal,1./1.5);
            internal=true;
        }
        ray.p=contact+ray.v*nearCut;
    }
    float clear=internal ? 0. : smoothstep(.55,.985,-ray.v.z);
    vec3 spread=(ray.v-forward)*.045;
    vec3 base=ray.v+skew;
    vec3 rgb=vec3(studio(base-spread,1.).r,studio(base,1.).g,studio(base+spread,1.).b);
    return vec4(tintAccum+energy*(1.-clear)*rgb,1.-energy*clear);
}
bool needsSamples(vec2 p,vec2 stepSize) {
    vec3 tilt=abs(cos(yaw));
    float low=max(0.,abs(p.y)-stepSize.y*.5), high=abs(p.y)+stepSize.y*.5;
    float r=radius-5.;
    vec3 highX=tilt*sqrt(max(0.,radius*radius-low*low));
    vec3 lowX=tilt*sqrt(max(0.,r*r-high*high));
    vec3 offset=abs(p.x-centers);
    return any(lessThanEqual(max(offset-highX,lowX-offset),vec3(21.+stepSize.x*.5)));
}
void main() {
    vec2 unit=extent/sizePx;
    vec2 p=corner+gl_FragCoord.xy*unit-pivot;
    vec4 col=vec4(0.);
    if(needsSamples(p,unit)) {
        for(int j=0;j<21;j++){
            vec2 grid=(float(j)+.5)*vec2(1.,13.);
            vec2 tap=fract(grid/21.)-.5;
            col+=shade(p+tap*unit);
        }
        col/=21.;
    }else col=shade(p);
    float opacity=min(densityScale,1./max(col.a,1.e-6));
    gl_FragColor=col*opacity;
}
