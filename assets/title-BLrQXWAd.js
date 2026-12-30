import{$ as e,O as t,T as n,et as r,f as i,i as a,k as o,m as s,u as c,y as l}from"./Geometry-lwIoISIJ.js";import{_ as u,h as d,m as f}from"./device-Dgj_z6m3.js";import{I as p,S as m,a as h,f as g,g as _,i as v,k as y,l as b,n as x,o as S,r as C,s as w,t as T,u as E,y as D}from"./hair-CpFFZC81.js";var O={5:[.153388,.221461,.250301],7:[.071303,.131514,.189879,.214607],9:[.028532,.067234,.124009,.179044,.20236],11:[.0093,.028002,.065984,.121703,.175713,.198596],13:[.002406,.009255,.027867,.065666,.121117,.174868,.197641],15:[489e-6,.002403,.009246,.02784,.065602,.120999,.174697,.197448]},k=[`in vec2 vBlurTexCoords[%size%];`,`uniform sampler2D uTexture;`,`uniform vec4 uInputClamp;`,`out vec4 finalColor;`,`void main(void)`,`{`,`    %blur%`,`}`].join(`
`);function A(e){let t=O[e],n=t.length,r=``;for(let i=0;i<e;i++){let a=i===0?`finalColor = `:`    + `,o=i<n?i:e-i-1,s=`texture(uTexture, clamp(vBlurTexCoords[%index%], uInputClamp.xy, uInputClamp.zw)) * %value%`.replace(`%index%`,i.toString()).replace(`%value%`,t[o].toString());r+=`${a}${s}
`}return k.replace(`%blur%`,`${r};`).replace(`%size%`,e.toString())}var j=`
    in vec2 aPosition;

    uniform float uStrength;

    out vec2 vBlurTexCoords[%size%];

    uniform vec4 uInputSize;
    uniform vec4 uOutputFrame;
    uniform vec4 uOutputTexture;

    vec4 filterVertexPosition( void )
{
    vec2 position = aPosition * uOutputFrame.zw + uOutputFrame.xy;

    position.x = position.x * (2.0 / uOutputTexture.x) - 1.0;
    position.y = position.y * (2.0*uOutputTexture.z / uOutputTexture.y) - uOutputTexture.z;

    return vec4(position, 0.0, 1.0);
}

    vec2 filterTextureCoord( void )
    {
        return aPosition * (uOutputFrame.zw * uInputSize.zw);
    }

    void main(void)
    {
        gl_Position = filterVertexPosition();

        float pixelStrength = uInputSize.%dimension% * uStrength;

        vec2 textureCoord = filterTextureCoord();
        %blur%
    }`;function M(e,t){let n=Math.ceil(e/2),r=j,i=``,a;a=t?`vBlurTexCoords[%index%] =  textureCoord + vec2(%sampleIndex% * pixelStrength, 0.0);`:`vBlurTexCoords[%index%] =  textureCoord + vec2(0.0, %sampleIndex% * pixelStrength);`;for(let t=0;t<e;t++){let e=a.replace(`%index%`,t.toString());e=e.replace(`%sampleIndex%`,`${t-(n-1)}.0`),i+=e,i+=`
`}return r=r.replace(`%blur%`,i),r=r.replace(`%size%`,e.toString()),r=r.replace(`%dimension%`,t?`z`:`w`),r}function N(e,t){let n=M(t,e),r=A(t);return s.from({vertex:n,fragment:r,name:`blur-${e?`horizontal`:`vertical`}-pass-filter`})}var P=`

struct GlobalFilterUniforms {
  uInputSize:vec4<f32>,
  uInputPixel:vec4<f32>,
  uInputClamp:vec4<f32>,
  uOutputFrame:vec4<f32>,
  uGlobalFrame:vec4<f32>,
  uOutputTexture:vec4<f32>,
};

struct BlurUniforms {
  uStrength:f32,
};

@group(0) @binding(0) var<uniform> gfu: GlobalFilterUniforms;
@group(0) @binding(1) var uTexture: texture_2d<f32>;
@group(0) @binding(2) var uSampler : sampler;

@group(1) @binding(0) var<uniform> blurUniforms : BlurUniforms;


struct VSOutput {
    @builtin(position) position: vec4<f32>,
    %blur-struct%
  };

fn filterVertexPosition(aPosition:vec2<f32>) -> vec4<f32>
{
    var position = aPosition * gfu.uOutputFrame.zw + gfu.uOutputFrame.xy;

    position.x = position.x * (2.0 / gfu.uOutputTexture.x) - 1.0;
    position.y = position.y * (2.0*gfu.uOutputTexture.z / gfu.uOutputTexture.y) - gfu.uOutputTexture.z;

    return vec4(position, 0.0, 1.0);
}

fn filterTextureCoord( aPosition:vec2<f32> ) -> vec2<f32>
{
    return aPosition * (gfu.uOutputFrame.zw * gfu.uInputSize.zw);
}

fn globalTextureCoord( aPosition:vec2<f32> ) -> vec2<f32>
{
  return  (aPosition.xy / gfu.uGlobalFrame.zw) + (gfu.uGlobalFrame.xy / gfu.uGlobalFrame.zw);
}

fn getSize() -> vec2<f32>
{
  return gfu.uGlobalFrame.zw;
}


@vertex
fn mainVertex(
  @location(0) aPosition : vec2<f32>,
) -> VSOutput {

  let filteredCord = filterTextureCoord(aPosition);

  let pixelStrength = gfu.uInputSize.%dimension% * blurUniforms.uStrength;

  return VSOutput(
   filterVertexPosition(aPosition),
    %blur-vertex-out%
  );
}

@fragment
fn mainFragment(
  @builtin(position) position: vec4<f32>,
  %blur-fragment-in%
) -> @location(0) vec4<f32> {

    var   finalColor = vec4(0.0);

    %blur-sampling%

    return finalColor;
}
`;function F(e,t){let n=O[t],r=n.length,a=[],o=[],s=[];for(let i=0;i<t;i++){a[i]=`@location(${i}) offset${i}: vec2<f32>,`,e?o[i]=`filteredCord + vec2(${i-r+1} * pixelStrength, 0.0),`:o[i]=`filteredCord + vec2(0.0, ${i-r+1} * pixelStrength),`;let c=n[i<r?i:t-i-1].toString();s[i]=`finalColor += textureSample(uTexture, uSampler,
            clamp(offset${i}, gfu.uInputClamp.xy, gfu.uInputClamp.zw)) * ${c};`}let c=a.join(`
`),l=o.join(`
`),u=s.join(`
`),d=P.replace(`%blur-struct%`,c).replace(`%blur-vertex-out%`,l).replace(`%blur-fragment-in%`,c).replace(`%blur-sampling%`,u).replace(`%dimension%`,e?`z`:`w`);return i.from({vertex:{source:d,entryPoint:`mainVertex`},fragment:{source:d,entryPoint:`mainFragment`}})}var I=class e extends a{constructor(t){t={...e.defaultOptions,...t};let n=N(t.horizontal,t.kernelSize),r=F(t.horizontal,t.kernelSize);super({glProgram:n,gpuProgram:r,resources:{blurUniforms:{uStrength:{value:0,type:`f32`}}},...t}),this.horizontal=t.horizontal,this.legacy=t.legacy??!1,this._quality=0,this.quality=t.quality,this.blur=t.strength,this._blurUniforms=this.resources.blurUniforms,this._uniforms=this._blurUniforms.uniforms}apply(e,t,n,r){this.legacy?this._applyLegacy(e,t,n,r):this._applyOptimized(e,t,n,r)}_applyLegacy(e,n,r,i){if(this._uniforms.uStrength=this.strength/this.passes,this.passes===1)e.applyFilter(this,n,r,i);else{let a=t.getSameSizeTexture(n),o=n,s=a;this._state.blend=!1;let l=e.renderer.type===c.WEBGPU;for(let t=0;t<this.passes-1;t++){e.applyFilter(this,o,s,t===0||l);let n=s;s=o,o=n}this._state.blend=!0,e.applyFilter(this,o,r,i),t.returnTexture(a)}}_applyOptimized(e,n,r,i){if(this._uniforms.uStrength=this._calculateInitialStrength(),this.passes===1)e.applyFilter(this,n,r,i);else{let a=t.getSameSizeTexture(n),o=n,s=a;this._state.blend=!1;let l=e.renderer,u=l.type===c.WEBGPU,d=u?l.renderPipes.uniformBatch:null;for(let t=0;t<this.passes-1;t++){d&&this.groups[1].setResource(d.getUboResource(this._blurUniforms),0),e.applyFilter(this,o,s,u);let t=s;s=o,o=t,this._uniforms.uStrength*=.5}d&&this.groups[1].setResource(d.getUboResource(this._blurUniforms),0),this._state.blend=!0,e.applyFilter(this,o,r,i),t.returnTexture(a)}}_calculateInitialStrength(){let e=1,t=.5;for(let n=1;n<this.passes;n++)e+=t*t,t*=.5;return this.strength/Math.sqrt(e)}get blur(){return this.strength}set blur(e){this.padding=1+Math.abs(e)*2,this.strength=e}get quality(){return this._quality}set quality(e){this._quality=e,this.passes=e}};I.defaultOptions={strength:8,quality:4,kernelSize:5,legacy:!1};var L=I,R=class extends a{constructor(...t){let n=t[0]??{};typeof n==`number`&&(e(r,`BlurFilter constructor params are now options object. See params: { strength, quality, resolution, kernelSize }`),n={strength:n},t[1]!==void 0&&(n.quality=t[1]),t[2]!==void 0&&(n.resolution=t[2]||`inherit`),t[3]!==void 0&&(n.kernelSize=t[3])),n={...L.defaultOptions,...n};let{strength:i,strengthX:a,strengthY:o,quality:s,...l}=n;super({...l,compatibleRenderers:c.BOTH,resources:{}}),this._repeatEdgePixels=!1,this.blurXFilter=new L({horizontal:!0,...n}),this.blurYFilter=new L({horizontal:!1,...n}),this.quality=s,this.strengthX=a??i,this.strengthY=o??i,this.repeatEdgePixels=!1}apply(e,n,r,i){let a=Math.abs(this.blurXFilter.strength),o=Math.abs(this.blurYFilter.strength);if(a&&o){let a=t.getSameSizeTexture(n);this.blurXFilter.blendMode=`normal`,this.blurXFilter.apply(e,n,a,!0),this.blurYFilter.blendMode=this.blendMode,this.blurYFilter.apply(e,a,r,i),t.returnTexture(a)}else o?(this.blurYFilter.blendMode=this.blendMode,this.blurYFilter.apply(e,n,r,i)):(this.blurXFilter.blendMode=this.blendMode,this.blurXFilter.apply(e,n,r,i))}updatePadding(){this.padding=this._repeatEdgePixels?0:Math.max(Math.abs(this.blurXFilter.blur),Math.abs(this.blurYFilter.blur))*2}get strength(){if(this.strengthX!==this.strengthY)throw Error(`BlurFilter's strengthX and strengthY are different`);return this.strengthX}set strength(e){this.blurXFilter.blur=this.blurYFilter.blur=e,this.updatePadding()}get quality(){return this.blurXFilter.quality}set quality(e){this.blurXFilter.quality=this.blurYFilter.quality=e}get strengthX(){return this.blurXFilter.blur}set strengthX(e){this.blurXFilter.blur=e,this.updatePadding()}get strengthY(){return this.blurYFilter.blur}set strengthY(e){this.blurYFilter.blur=e,this.updatePadding()}get blur(){return e(`8.3.0`,`BlurFilter.blur is deprecated, please use BlurFilter.strength instead.`),this.strength}set blur(t){e(`8.3.0`,`BlurFilter.blur is deprecated, please use BlurFilter.strength instead.`),this.strength=t}get blurX(){return e(`8.3.0`,`BlurFilter.blurX is deprecated, please use BlurFilter.strengthX instead.`),this.strengthX}set blurX(t){e(`8.3.0`,`BlurFilter.blurX is deprecated, please use BlurFilter.strengthX instead.`),this.strengthX=t}get blurY(){return e(`8.3.0`,`BlurFilter.blurY is deprecated, please use BlurFilter.strengthY instead.`),this.strengthY}set blurY(t){e(`8.3.0`,`BlurFilter.blurY is deprecated, please use BlurFilter.strengthY instead.`),this.strengthY=t}get repeatEdgePixels(){return this._repeatEdgePixels}set repeatEdgePixels(e){this._repeatEdgePixels=e,this.updatePadding()}};R.defaultOptions={strength:8,quality:4,kernelSize:5,legacy:!1};var z=[16773314,16756782,16738842],B=[15006463,8052735,2073599],V=420,H=5,U=`in vec2 aPosition;
out vec2 vTextureCoord;
uniform vec4 uInputSize;
uniform vec4 uOutputFrame;
uniform vec4 uOutputTexture;
void main(void) {
  vec2 position = aPosition * uOutputFrame.zw + uOutputFrame.xy;
  position.x = position.x * (2.0 / uOutputTexture.x) - 1.0;
  position.y = position.y * (2.0 * uOutputTexture.z / uOutputTexture.y) - uOutputTexture.z;
  gl_Position = vec4(position, 0.0, 1.0);
  vTextureCoord = aPosition * (uOutputFrame.zw * uInputSize.zw);
}`,W=`in vec2 vTextureCoord;
out vec4 finalColor;
uniform sampler2D uTexture;
uniform highp vec4 uInputSize; // the vertex shader's precision, or the program won't link
uniform vec2 uLight;
uniform vec3 uKey;
uniform vec3 uRim;
uniform float uReach;
uniform float uHere; // 1 = in the light, 0 = a dark figure (not in the room yet)

// How much of the figure lies ahead in that direction: 0 = an edge right next to this pixel, 1 = solid all
// the way to "reach". Averaged (not "first gap") so the light falls off smoothly, without bands.
float gap(vec2 dir, float reach) {
  float sum = 0.0;
  for (int i = 1; i <= 12; i++) {
    vec2 o = dir * (reach * float(i) / 12.0) * uInputSize.zw;
    sum += texture(uTexture, vTextureCoord + o).a;
  }
  return sum / 12.0;
}

void main(void) {
  vec4 c = texture(uTexture, vTextureCoord);
  if (c.a < 0.02) { finalColor = c; return; }
  float lit = 1.0 - gap(uLight, uReach);
  float dark = 1.0 - gap(-uLight, uReach * 2.2);
  float rim = 1.0 - gap(-uLight, uReach * 0.22);
  float low = gap(vec2(0.0, -1.0), uReach * 4.0); // far from the top edge: a little darker toward the feet
  vec3 col = c.rgb * (1.0 - 0.6 * dark * dark) * (1.0 - 0.18 * low * low);
  col += uKey * c.a * 0.55 * lit * lit;
  col += uRim * c.a * rim * rim;
  finalColor = vec4(col * mix(0.16, 1.0, uHere), c.a);
}`;function G(e,t,n){let r=e=>new Float32Array([(e>>16&255)/255,(e>>8&255)/255,(e&255)/255]),i=Math.hypot(e[0],e[1]);return new a({glProgram:s.from({vertex:U,fragment:W,name:`title-portrait-light`}),resources:{portrait:{uLight:{value:new Float32Array([e[0]/i,e[1]/i]),type:`vec2<f32>`},uKey:{value:r(t),type:`vec3<f32>`},uRim:{value:r(n),type:`vec3<f32>`},uReach:{value:10,type:`f32`},uHere:{value:1,type:`f32`}}},padding:24,resolution:`inherit`,antialias:`inherit`})}function K(){let e=document.createElement(`canvas`);e.width=e.height=256;let t=e.getContext(`2d`),n=t.createRadialGradient(128,118,40,128,128,182);return n.addColorStop(0,`rgba(0,0,0,0)`),n.addColorStop(.6,`rgba(0,0,0,0.25)`),n.addColorStop(1,`rgba(0,0,0,0.85)`),t.fillStyle=n,t.fillRect(0,0,256,256),o.from(e)}var q=class{app;root=new n;glowTex=d(64);back=new n;bg=new u;scenery=new u;air=new f(this.glowTex,160,`normal`);shade=new u;beam=new l({texture:this.glowTex,anchor:{x:.5,y:.5},blendMode:`add`});fog=[];lights=new n;shadows=new n;ledges=new u;contact=new u;heroLayer=new n;fxLayer=new n;fx=new f(this.glowTex,600);vignette=new l(K());heroes;absent=null;theme=null;time=0;airDue=0;k=3;feetY=0;constructor(e){this.app=e,this.back.addChild(this.bg,this.scenery,this.air.view),this.back.filters=[new R({strength:5,quality:2,resolution:.5})],this.beam.tint=16767392;for(let e=0;e<3;e++){let e=new l({texture:this.glowTex,anchor:.5});e.alpha=.07,this.fog.push(e)}this.shadows.filters=[new R({strength:7,quality:2,resolution:.5})],this.contact.filters=[new R({strength:4,quality:2})],this.fxLayer.addChild(this.fx.view),this.root.addChild(this.back,this.shade,...this.fog,this.beam,this.lights,this.shadows,this.ledges,this.contact,this.heroLayer,this.fxLayer,this.vignette),this.heroes={fire:this.makeHero(`fire`),water:this.makeHero(`water`)},this.root.visible=!1,e.stage.addChild(this.root),this.setChapter(1),e.ticker.add(this.tick)}get visible(){return this.root.visible}set visible(e){if(e&&!this.root.visible)for(let e of[`fire`,`water`])this.heroes[e].hairReset=!0;this.root.visible=e}tryOn(e,t){this.setHair(e,t);let n=this.heroes[e].view.headPoint(0,-10);this.hop(e,n.x,n.y)}tryOnOutfit(e,t){this.setOutfit(e,t),this.hop(e,0,-20)}hop(e,t,n){let r=this.heroes[e];r.idle=0,r.sy=1.12,r.sx=.9,r.vsy=0,this.burst(r.holder.x+t*this.k,r.holder.y+n*this.k,e===`fire`?z:B,16)}setOutfit(e,t){let n=this.heroes[e];n.view.outfit=n.shadowView.outfit=t}setHair(e,t){let n=this.heroes[e];n.view.hair!==t&&(n.view.hair=n.shadowView.hair=t,e===`water`&&([n.hair,n.hair2]=h(t),n.hairReset=!0))}setChapter(e){let t=_(e);if(t!==this.theme){this.theme=t,E(this.bg,t),this.air.clear();for(let e of this.fog)e.tint=t.farEdge}}tap(e,t){for(let n of[`fire`,`water`]){if(n===this.absent)continue;let r=this.heroes[n],i=r.holder.x,a=r.holder.y;if(!(Math.abs(e-i)>24*this.k||t>a+6*this.k||t<a-62*this.k)){if(r.idle=0,n===`fire`){if(r.igniteT>=0&&r.igniteT<1)return n;r.igniteT=0,r.sy=1.15,r.sx=.88,r.vsy=0,r.excite=1;let e=r.view.headPoint(0,-12);this.burst(i+e.x*this.k,a+e.y*this.k,z,34,!0),p(`fire`,-.6)}else r.victory=0,this.burst(i,a-30*this.k,B,14),p(`water`,.6),setTimeout(()=>y([1046.5,1318.5],.07,.07),330);return n}}return null}makeHero(e){let t=new n,r=new n,i=new D(e);i.trailHair=!0,i.facing=e===`fire`?1:-1;let a=new u;r.addChild(a,i),t.addChild(r);let o=G([e===`fire`?1:-1,-.9],16767392,e===`fire`?16747050:6279423);r.filters=[o],this.heroLayer.addChild(t);let s=new n,c=new D(e);c.trailHair=!0;let d=new u;s.addChild(d,c),s.tint=0,s.alpha=.75,this.shadows.addChild(s);let f=new l({texture:this.glowTex,anchor:.5,blendMode:`add`});f.tint=e===`fire`?16742946:3123455;let p=new l({texture:this.glowTex,anchor:.5,blendMode:`add`});return p.tint=e===`fire`?16756782:8052735,this.lights.addChild(f,p),{elem:e,holder:t,lit:r,view:i,hair:new v(e===`water`?T:x),hair2:e===`water`?null:new v(C),hairG:a,shadow:s,shadowView:c,shadowHairG:d,wallLight:f,wallCore:p,light:o,time:Math.random()*10,idle:e===`fire`?0:1,igniteT:-1,victory:-1,sx:1,sy:1,vsy:0,excite:0,auraT:0,hairReset:!0,here:1}}burst(e,t,n,r,i=!1){this.fx.emit({x:e/this.k,y:t/this.k,count:r,colors:n,speed:i?[120,320]:[60,190],life:[.3,i?1.1:.8],size:[3,7],angle:-Math.PI/2,spread:i?.7:1.4,gravity:i?160:240})}layout(e,t){let n=Math.max(e/1024,t/576)*1.06;this.back.scale.set(n),this.back.position.set((e-1024*n)/2,(t-576*n)/2),this.shade.clear().rect(0,0,e,t).fill({color:0,alpha:.12}),this.vignette.width=e,this.vignette.height=t,this.beam.scale.set(e*.55/64,t*2.2/64),this.beam.position.set(e/2,-t*.1);let r=Math.max(120,(e-Math.min(V,e*.5))/2);this.k=Math.max(1.4,Math.min(t*.44/52,r/62)),this.feetY=t*.84;let i=Math.min(r*.5,r-22*this.k);this.place(this.heroes.fire,i,e,t),this.place(this.heroes.water,e-i,e,t),this.fxLayer.scale.set(this.k);let a=this.theme,o=a.stone,s=this.ledges.clear(),c=this.feetY,l=Math.max(22,t*.1);for(let n of[!0,!1]){let r=n?16756782:8052735,u=n?i:e-i,d=n?i+30*this.k:e-i-30*this.k,f=n?-10:d,p=n?d:e+10;s.rect(f,c,p-f,t-c).fill({color:o.deep,alpha:.85}),s.rect(f,c,p-f,l).fill(o.mid),s.rect(f,c+l*.65,p-f,l*.35).fill({color:o.dark,alpha:.9}),s.rect(f,c,p-f,3).fill(o.light);for(let e=0;e<6;e++){let t=(6-e)*9*this.k;s.rect(Math.max(f,u-t),c,Math.min(p,u+t)-Math.max(f,u-t),3+e*.6).fill({color:r,alpha:.09}),s.rect(Math.max(f,u-t),c+4,Math.min(p,u+t)-Math.max(f,u-t),l*.5).fill({color:r,alpha:.025})}for(let t=n?d-26*this.k:d+26*this.k;n?t>0:t<e;t+=n?-40*this.k:40*this.k)s.rect(t,c+3,2,l-3).fill({color:o.deep,alpha:.8});let m=n?p:f;if(s.poly([m,c,m+(n?8:-8),c+l*.4,m,c+l]).fill(o.dark),a.top!==null)for(let e=f+6;e<p-6;e+=9)s.ellipse(e,c+1,4+e*7%3,2).fill({color:a.top,alpha:.7})}}place(e,t,n,r){e.holder.scale.set(this.k),e.holder.position.set(t,this.feetY);let i=t<n/2?-1:1;e.shadow.scale.set(this.k*1.08),e.shadow.position.set(t+i*9*this.k,this.feetY-r*.03),e.wallLight.position.set(t+i*6*this.k,this.feetY-30*this.k),e.wallCore.position.set(t+i*10*this.k,this.feetY-26*this.k),e.light.resources.portrait.uniforms.uReach=5.5*this.k}tick=e=>{if(!this.root.visible)return;let t=Math.min(e.deltaMS/1e3,.1);this.time+=t;let n=this.app.screen.width,r=this.app.screen.height;for(let e of[`fire`,`water`])this.step(this.heroes[e],t);this.layout(n,r);for(let e of[`fire`,`water`])this.draw(this.heroes[e],t);let i=this.theme;for(g(this.scenery,i,this.time,0),this.airDue+=t*i.air.rate;this.airDue>=1;this.airDue--)this.air.emit(b(i));this.air.update(t),this.fx.update(t),this.beam.alpha=.22+Math.sin(this.time*.7)*.03,this.fog.forEach((e,t)=>{let i=(this.time*(.012+t*.006)+t*.37)%1;e.position.set(-n*.3+i*n*1.6,r*(.35+t*.2)),e.scale.set(n*.9/64,r*.5/64)});let a=this.heroes.fire,o=this.heroes.water,s=Math.sin(this.time*13)*.04+Math.sin(this.time*29)*.03;a.wallLight.scale.set(150*this.k*(1+a.excite*.25+s)/64),a.wallLight.alpha=(.55+a.excite*.2+s)*a.here,a.wallCore.scale.set(60*this.k*(1+s)/64),a.wallCore.alpha=(.32+a.excite*.2+s)*a.here;let c=Math.sin(this.time*2.2)*.03;o.wallLight.scale.set(140*this.k*(1+c)/64),o.wallLight.alpha=(.5+Math.sin(this.time*5.1)*.02)*o.here,o.wallCore.scale.set(56*this.k*(1+c)/64),o.wallCore.alpha=.28*o.here;let l=this.contact.clear();for(let e of[a,o])l.ellipse(e.holder.x,this.feetY+2,17*this.k,3*this.k).fill({color:0,alpha:.6})};step(e,t){e.time+=t;let n=this.absent===e.elem?0:1;e.here+=(n-e.here)*Math.min(1,t*4),e.light.resources.portrait.uniforms.uHere=e.here,e.excite=Math.max(0,e.excite-t*1.2),e.igniteT>=0?(e.igniteT+=t,e.excite=Math.max(e.excite,m(e.igniteT)),e.igniteT>=2&&(e.igniteT=-1,e.idle=0)):e.idle+=t,e.victory>=0&&(e.victory+=t,e.victory>H&&(e.victory=-1,e.idle=0)),e.vsy+=(1-e.sy)*260*t,e.vsy*=Math.exp(-t*14),e.sy+=e.vsy*t,e.sx=1/Math.max(.5,e.sy)}draw(e,t){let n=e.igniteT>=0?m(e.igniteT):0,r={time:e.time,speed:0,grounded:!0,vy:0,runPhase:0,ignite:n,idle:e.idle,animate:!0,danger:0,whiten:0,excite:e.excite,victory:e.victory<0?-1:Math.min(e.victory,.6)};for(let t of[e.view,e.shadowView])t.sx=e.sx,t.sy=e.sy,t.facing=e.elem===`fire`?1:-1,t.draw(r);if(e.elem===`water`?w(e.view.hair,e.hair,e.hair2,e.view,e.hairReset,t,e.time,0,[e.hairG,e.shadowHairG]):e.hair2&&(S(e.hair,e.hair2,e.view,e.hairReset,t,e.time,0,e.hairG.clear()),e.shadowHairG.clear(),e.hair.tail(e.shadowHairG,3,2.3,0,0),e.hair2.tail(e.shadowHairG,2.6,2,0,0)),e.hairReset=!1,e.auraT-=t,e.auraT>0||e.here<.5)return;let i=e.elem===`fire`?e.view.headPoint((Math.random()-.5)*14,-14-n*14):e.view.hair===`curly`?e.view.headPoint(-12,8):e.hair.tip(),a=(e.holder.x+i.x*this.k)/this.k,o=(e.holder.y+i.y*this.k)/this.k;e.elem===`fire`?(e.auraT=n>0?.03:.11,this.fx.emit({x:a,y:o,count:1,colors:z,speed:n>0?[60,140]:[20,50],life:[.5,1.1],size:[3,6],angle:-Math.PI/2,spread:.5,gravity:-60})):(e.auraT=.14,this.fx.emit({x:a,y:o,count:1,colors:B,speed:[5,20],life:[.5,.9],size:[2,4],angle:Math.PI/2,spread:.6,gravity:140,alpha:.8}))}};export{G as n,q as t};