/*!
 * Shared WebGL renderer for the glass figure. DOM and animation state stay in glass-figure.js.
 */
(function (root) {
  'use strict';

  function createGlassFigureRenderer(canvas, accent, failIfMajorPerformanceCaveat = false) {
    const gl = canvas.getContext('webgl', {
      antialias: false,
      alpha: false,
      powerPreference: 'default',
      failIfMajorPerformanceCaveat,
    });
    if (!gl) return null;

    // GL ES 드라이버가 몸체 거리 함수를 법선 샘플마다 복제하지 않도록 반복 횟수를 전달한다.
    const nativeGL = canvas.nativeGL === true;
    var VERT = 'attribute vec2 a;void main(){gl_Position=vec4(a,0.,1.);}';
    var FRAG = [
    '#ifdef GL_FRAGMENT_PRECISION_HIGH',
    'precision highp float;',
    '#else',
    'precision mediump float;',
    '#endif',
    nativeGL ? '#define MOBILE_GL' : '',
    '#ifdef MOBILE_GL',
    'uniform int uNormalSamples;',
    'uniform int uFingerCount;',
    '#endif',
    'uniform vec2 uRes;uniform float uTime;uniform vec2 uLook;uniform float uShift;uniform float uPulse;uniform float uBreath;uniform float uZoom;',
    'uniform float uHand;uniform float uSlide;uniform vec3 uE;uniform vec3 uW;uniform vec3 uHc;uniform vec3 uH[20];uniform vec3 uAccent;',
    'const float FL=2.2;',
    'const vec3 RO=vec3(0.,-.42,3.4);',
    'const vec3 PIV=vec3(0.,-.55,-.02);',
    'const vec3 PIV2=vec3(0.,-1.7,0.);',
    'vec2 cH,sH,cT,sT;', // cos/sin of (yaw,pitch) for head and torso
    'float smin(float a,float b,float k){float h=clamp(.5+.5*(b-a)/k,0.,1.);return mix(b,a,h)-k*h*(1.-h);}',
    'float smax(float a,float b,float k){return -smin(-a,-b,k);}',
    'float ell(vec3 p,vec3 r){float k0=length(p/r);float k1=length(p/(r*r));return k0*(k0-1.)/k1;}',
    'float cap(vec3 p,vec3 a,vec3 b,float r){vec3 pa=p-a,ba=b-a;float h=clamp(dot(pa,ba)/dot(ba,ba),0.,1.);return length(pa-ba*h)-r;}',
    'float cap2(vec3 p,vec3 a,vec3 b,float r1,float r2){vec3 pa=p-a,ba=b-a;float h=clamp(dot(pa,ba)/dot(ba,ba),0.,1.);return length(pa-ba*h)-mix(r1,r2,h);}',
    'vec3 spin(vec3 p,vec3 piv,vec2 c,vec2 s){p-=piv;',
    '  p.xz=vec2(c.x*p.x-s.x*p.z,s.x*p.x+c.x*p.z);',
    '  p.yz=vec2(c.y*p.y-s.y*p.z,s.y*p.y+c.y*p.z);',
    '  return p+piv;}',
    'vec3 toHead(vec3 p){return spin(p,PIV,cH,sH);}',
    'float sdHead(vec3 p){',
    '  vec3 q=vec3(abs(p.x),p.y,p.z);',
    '  float d=ell(p-vec3(0.,.12,-.03),vec3(.40,.46,.47));',
    '  d=smin(d,ell(p-vec3(0.,-.17,.08),vec3(.285,.35,.33)),.16);',
    '  d=smin(d,ell(p-vec3(0.,-.405,.245),vec3(.09,.07,.08)),.11);',
    '  d=smin(d,ell(q-vec3(.13,.09,.375),vec3(.12,.028,.05)),.09);',
    '  d=smin(d,cap(p,vec3(0.,.07,.405),vec3(0.,-.12,.482),.024),.045);',
    '  d=smin(d,length(p-vec3(0.,-.143,.482))-.029,.06);',
    '  d=smin(d,length(q-vec3(.03,-.166,.448))-.017,.045);',
    '  d=smax(d,-(length(q-vec3(.165,-.005,.48))-.08),.09);',
    '  d=smin(d,ell(p-vec3(0.,-.262,.377),vec3(.1,.021,.042)),.03);',
    '  d=smin(d,ell(p-vec3(0.,-.303,.372),vec3(.086,.026,.042)),.03);',
    '  d=smax(d,-ell(p-vec3(0.,-.283,.425),vec3(.104,.005,.03)),.012);',
    '  d=smax(d,-ell(p-vec3(0.,-.215,.462),vec3(.012,.026,.018)),.02);',
    '  vec3 e=q-vec3(.398,-.045,-.04);e.xy=vec2(e.x*.985-e.y*.17,e.x*.17+e.y*.985);',
    '  float er=ell(e-vec3(0.,.015,0.),vec3(.026,.1,.058));',
    '  er=smin(er,ell(e-vec3(-.004,-.095,.012),vec3(.02,.034,.026)),.03);',
    '  er=smax(er,-ell(e-vec3(.03,.02,.008),vec3(.024,.062,.03)),.018);',
    '  d=smin(d,er,.022);',
    '  return d;}',
    'float fing(vec3 p,vec3 a,vec3 b,vec3 c,vec3 e,float r){',
    '  float m=cap2(p,a,b,r*1.55,r*1.4);',
    '  float f=smin(cap2(p,b,c,r*1.06,r*.96),cap2(p,c,e,r*.96,r*.8),.006);',
    '  return smin(m,f,.02);}',
    'float sdHand(vec3 p){',
    '#ifdef MOBILE_GL',
    '  float d=1e3;',
    '  for(int i=0;i<uFingerCount;i++){',
    '    int j=i*4;',
    '    float r=i==0?.033:i==1?.029:i==2?.031:i==3?.029:.025;',
    '    d=smin(d,fing(p,uH[j],uH[j+1],uH[j+2],uH[j+3],r),.04);',
    '  }',
    '#else',
    '  float d=fing(p,uH[0],uH[1],uH[2],uH[3],.033);',
    '  d=smin(d,fing(p,uH[4],uH[5],uH[6],uH[7],.029),.04);',
    '  d=smin(d,fing(p,uH[8],uH[9],uH[10],uH[11],.031),.04);',
    '  d=smin(d,fing(p,uH[12],uH[13],uH[14],uH[15],.029),.04);',
    '  d=smin(d,fing(p,uH[16],uH[17],uH[18],uH[19],.025),.04);',
    '#endif',
    '  return d;}',
    'float sdBody(vec3 p){',
    '  float d=sdHead(toHead(p));',
    '  vec3 t=spin(p,PIV2,cT,sT);',
    '  vec3 q=vec3(abs(t.x),t.y,t.z);',
    '  d=smin(d,cap(t,vec3(0.,-.40,-.04),vec3(0.,-.9,-.08),.15),.1);',
    '  float s=ell(t-vec3(0.,-1.28+uBreath,-.06),vec3(.86,.34,.32));',
    '  s=smin(s,length(q-vec3(.77,-1.27+uBreath,-.06))-.25,.2);',
    '  s=smin(s,cap(t,vec3(-.83,-1.36,-.06),vec3(-.9,-2.6,-.04),.2),.12);',
    '  float a=cap2(t,vec3(.79,-1.3,-.06),uE,.2,.155);',
    '  float fa=cap2(t,uE,uW,.155,.076);',
    '  a=smin(a,fa,.05);',
    '  s=smin(s,a,.12);',
    '  float hb=length(t-uHc)-.52;',
    '  if(hb<.08)hb=smin(sdHand(t),fa,.03);',
    '  s=smin(s,ell(t-vec3(0.,-1.84,-.0),vec3(.76,.78,.38+uBreath)),.25);',
    '  s=smin(s,cap(q,vec3(.11,-.74,-.11),vec3(.5,-1.0+uBreath,-.11),.07),.17);',
    '  s=smin(s,cap(q,vec3(.08,-1.035+uBreath,.165),vec3(.58,-.975+uBreath,.065),.026),.07);',
    '  return min(smin(d,s,.22),hb);}',
    'float folds(vec3 p){',
    '  float f=sin(p.x*44.+sin(p.y*29.)*1.8)*sin(p.y*38.+sin(p.z*33.)*1.8)*sin(p.z*36.+sin(p.x*31.)*1.8);',
    '  return smoothstep(0.,.4,abs(f));}',
    'float sdBrain(vec3 p){',
    '  vec3 q=vec3(abs(p.x),p.y,p.z);',
    '  float d=ell(p-vec3(0.,.24,-.03),vec3(.25,.16,.28));',
    '  d=smin(d,ell(q-vec3(.07,.1,-.2),vec3(.095,.06,.1)),.06);',
    '  return d;}',
    'float brainAt(vec3 h){float bb=length(h-vec3(0.,.02,-.06))-.56;if(bb>.08)return bb;return sdBrain(h);}',
    'float lensOpening(vec2 lensPoint){',
    '  vec2 edge=abs(lensPoint)-vec2(.07,.03);',
    '  return length(max(edge,0.))+min(max(edge.x,edge.y),0.)-.022;}',
    'float sdGl(vec3 p){',
    '  p.y+=.05*uSlide;p.z-=.022*uSlide;',
    '  vec3 q=vec3(abs(p.x),p.y,p.z);',
    '  float zc=.472-q.x*q.x*1.1;',
    '  float r2=lensOpening(q.xy-vec2(.155,-.01));',
    '  float band=abs(r2-.011)-.011;',
    '  vec2 bw=abs(q.xy-vec2(0.,.024))-vec2(.045,.018);',
    '  band=min(band,length(max(bw,0.))+min(max(bw.x,bw.y),0.));',
    '  float d=length(max(vec2(band,abs(p.z-zc)-.01),0.))-.007;',
    '  d=smin(d,cap(q,vec3(.265,.03,.395),vec3(.41,.05,-.04),.014),.015);',
    '  return d;}',
    'float glAt(vec3 p){vec3 h=toHead(p);float b=length(h-vec3(0.,0.,.2))-.62;if(b>.1)return b;return sdGl(h)*.8;}',
    'vec3 nGl(vec3 p){vec2 e=vec2(.002,-.002);',
    '  return normalize(e.xyy*glAt(p+e.xyy)+e.yyx*glAt(p+e.yyx)+e.yxy*glAt(p+e.yxy)+e.xxx*glAt(p+e.xxx));}',
    'vec3 nBody(vec3 p){vec2 e=vec2(.0025,-.0025);',
    '#ifdef MOBILE_GL',
    '  vec3 n=vec3(0.);',
    '  for(int i=0;i<uNormalSamples;i++){',
    '    vec3 v=i==0?e.xyy:i==1?e.yyx:i==2?e.yxy:e.xxx;',
    '    n+=v*sdBody(p+v);',
    '  }',
    '  return normalize(n);}',
    '#else',
    '  return normalize(e.xyy*sdBody(p+e.xyy)+e.yyx*sdBody(p+e.yyx)+e.yxy*sdBody(p+e.yxy)+e.xxx*sdBody(p+e.xxx));}',
    '#endif',
    'vec3 nBrain(vec3 p){vec2 e=vec2(.003,-.003);',
    '  return normalize(e.xyy*sdBrain(p+e.xyy)+e.yyx*sdBrain(p+e.yyx)+e.yxy*sdBrain(p+e.yxy)+e.xxx*sdBrain(p+e.xxx));}',
    'float l2(vec2 v){return dot(v,v);}',
    'vec3 bg(vec2 uv){', // uv in absolute screen units (y in -1..1)
    '  float asp=uRes.x/uRes.y;',
    '  vec3 c=mix(vec3(.800,.830,.975),vec3(.925,.912,.988),smoothstep(-1.,.9,uv.y));',
    '  c=mix(c,vec3(1.,.82,.93),.8*exp(-l2(uv-vec2(asp*.78+.08*sin(uTime*.23),.55+.06*cos(uTime*.19)))*1.1));',
    '  c=mix(c,vec3(.70,.84,1.),.75*exp(-l2(uv-vec2(uShift-.75+.07*cos(uTime*.17),-.55))*1.3));',
    '  c=mix(c,vec3(1.),.55*exp(-l2(uv-vec2(uShift,.25))*.9));',
    '  return c;}',
    'vec3 env(vec3 d){',
    '  vec3 c=mix(vec3(.60,.65,.93),vec3(.97,.95,1.),smoothstep(-.7,.8,d.y));',
    '  c=mix(c,vec3(1.,.80,.93),smoothstep(.1,1.,d.x)*.55);',
    '  c+=vec3(1.7)*smoothstep(.90,.965,dot(d,normalize(vec3(-.55,.6,.58))));',
    '  c+=vec3(1.2,1.05,1.3)*smoothstep(.07,.0,abs(d.x-.72))*smoothstep(-.35,.05,d.y)*smoothstep(.85,.45,d.y)*step(-.5,d.z);',
    '  c+=vec3(.8)*smoothstep(.86,.99,d.y);',
    '  c+=vec3(1.3)*smoothstep(.05,.0,abs(d.x+.2)-.12)*smoothstep(.04,.0,abs(d.y-.25)-.16)*step(.2,d.z);',
    '  return c;}',
    'vec3 shadeFrame(vec3 hit,vec3 rd){',
    '  vec3 n=nGl(hit);',
    '  vec3 L=normalize(vec3(-.45,.6,.66));',
    '  float dif=clamp(dot(n,L),0.,1.);',
    '  vec3 c=uAccent*(.62+.5*dif);',
    '  float f=.04+.96*pow(1.-max(dot(n,-rd),0.),5.);',
    '  c=mix(c,env(reflect(rd,n)),f*.55+.05);',
    '  c+=vec3(1.)*pow(max(dot(reflect(rd,n),L),0.),50.)*.55;',
    '  vec3 framePoint=toHead(hit);',
    '  vec2 pinOffset=vec2(abs(framePoint.x)-.252,framePoint.y+.05*uSlide-.026);',
    '  float rivet=1.-smoothstep(.005,.011,length(pinOffset));',
    '  return mix(c,vec3(.94,.82,.66)*(.66+.42*dif),rivet);}',
    // A single plane per pair of lenses catches the light without a second ray march.
    'vec3 coatLenses(vec3 color,vec3 ray,float surfaceDistance){',
    '  vec3 origin=toHead(RO);',
    '  vec3 direction=toHead(RO+ray)-origin;',
    '  if(direction.z>=-.001)return color;',
    '  float distanceToLens=(.446+.022*uSlide-origin.z)/direction.z;',
    '  if(distanceToLens<=0.||distanceToLens>=surfaceDistance)return color;',
    '  vec2 hit=origin.xy+direction.xy*distanceToLens;',
    '  vec2 lensPoint=vec2(abs(hit.x)-.155,hit.y+.05*uSlide+.01);',
    '  float edge=lensOpening(lensPoint);',
    '  if(edge>=0.)return color;',
    '  float stripe=hit.y+.05*uSlide+hit.x*.36+direction.x*.18;',
    '  float glint=1.-smoothstep(.003,.019,abs(stripe));',
    '  float coverage=1.-smoothstep(-.006,0.,edge);',
    '  vec3 coated=mix(color,vec3(.58,.75,.9),.14);',
    '  return mix(color,mix(coated,vec3(.96,.98,1.),.32*glint),coverage);}',
    'void main(){',
    '  cH=cos(uLook);sH=sin(uLook);cT=cos(uLook*.22);sT=sin(uLook*.22);',
    '  vec2 uvA=(gl_FragCoord.xy*2.-uRes)/uRes.y;',
    '  vec2 uv=uvA-vec2(uShift,0.);',
    '  vec3 rd=normalize(vec3(uv,-FL*uZoom));',
    '  vec3 col=bg(uvA);',
    '  float t=2.1,minD=1e3,d=1.;',
    '  float mat=0.;',
    '  for(int i=0;i<76;i++){vec3 pp=RO+rd*t;d=sdBody(pp);float g=glAt(pp);mat=0.;if(g<d){d=g;mat=1.;}minD=min(minD,d);if(d<.0016||t>6.5)break;t+=d;}',
    '  if(d<.0016&&mat>.5){col=shadeFrame(RO+rd*t,rd);}else if(d<.0016){',
    '    vec3 p=RO+rd*t;vec3 n=nBody(p);',
    '    float ndv=max(dot(n,-rd),0.);',
    '    float F=.045+.955*pow(1.-ndv,3.4);',
    '    vec3 refl=env(reflect(rd,n));',
    '    vec3 rr=refract(rd,n,1./1.16);',
    '    vec3 pi=p-n*.02;float ti=0.,glow=0.;bool hitB=false;',
    '    for(int i=0;i<46;i++){',
    '      vec3 x=pi+rr*ti;float db=brainAt(toHead(x));',
    '#ifdef MOBILE_GL',
    // 모바일은 표면의 각도로 유리 두께를 추정해 내부 광선마다 전신을 다시 계산하지 않는다.
    '      float dout=.78*ndv-ti;',
    '#else',
    '      float dout=-sdBody(x);',
    '#endif',
    '      float st=max(min(db*.7,max(dout,.02)),.008);',
    '      glow+=exp(-max(db,0.)*8.)*st;',
    '      if(db<.003){hitB=true;break;}',
    '      if(dout<.004)break;',
    '      ti+=st;if(ti>3.)break;}',
    '    vec3 tint=exp(-min(ti,1.1)*vec3(.58,.27,.05));',
    '    vec3 x=pi+rr*ti;vec3 inner;',
    '    if(hitB){',
    '      vec3 h=toHead(x);vec3 nb=nBrain(h);',
    '      float dif=clamp(dot(nb,normalize(vec3(-.45,.55,.7))),0.,1.);',
    '      vec3 bc=mix(vec3(.90,.52,.66),vec3(1.,.76,.84),dif*.75+.25);',
    '      bc*=mix(.90,1.,folds(h));',
    '      bc*=1.+uPulse*.3;',
    '      vec3 rh=toHead(x+rr)-h;',
    '      float al=smoothstep(.0,.6,dot(nb,-rh))*.58;',
    '      inner=mix(bg(uvA)*vec3(.72,.84,.97),bc,al);',
    '    }else{',
    '#ifdef MOBILE_GL',
    '      vec3 n2=reflect(-n,rr);',
    '#else',
    '      vec3 n2=-nBody(x);',
    '#endif',
    '      vec3 d2=refract(rr,n2,1.16);',
    '      if(dot(d2,d2)<.01)d2=reflect(rr,n2);',
    '      vec3 P=x+d2*1.6;',
    '      vec2 uvP=(P.xy-RO.xy)/max(RO.z-P.z,.6)*FL*uZoom+vec2(uShift,0.);',
    '      inner=bg(uvP);',
    '      float F2=.04+.96*pow(1.-max(dot(n2,-rr),0.),3.);',
    '      inner=mix(inner,env(reflect(rr,n2))*.9,F2*.6);',
    '#ifndef MOBILE_GL',
    '      if(uHand>.01){',
    '        float t2=.05,d3=1.,m3=0.;vec3 x2=x;',
    '        for(int j=0;j<28;j++){x2=x+d2*t2;d3=sdBody(x2);float g=glAt(x2);m3=0.;if(g<d3){d3=g;m3=1.;}if(d3<.003||t2>2.5)break;t2+=d3;}',
    '        if(d3<.003){',
    '          if(m3>.5){inner=shadeFrame(x2,d2);}',
    '          else{vec3 n3=nBody(x2);float f3=.05+.95*pow(1.-max(dot(n3,-d2),0.),3.4);inner=mix(bg(uvA)*vec3(.76,.86,.97),env(reflect(d2,n3)),f3);}',
    '        }',
    '      }',
    '#endif',
    '      inner*=tint;',
    '    }',
    '    inner+=vec3(1.,.52,.68)*glow*(.30+uPulse*.9);',
    '    inner=mix(inner,vec3(.86,.89,1.),(1.-exp(-ti*.8))*.42);',
    '    float frm=clamp(dot(n,normalize(vec3(-.5,.55,.67))),0.,1.);',
    '    inner*=.86+.17*frm;',
    '    inner+=vec3(.9,.95,1.)*pow(frm,10.)*.10;',
    '    col=mix(inner,refl,F);',
    '    vec3 ir=.5+.5*cos(6.2832*(vec3(0.,.33,.67)+ndv*1.5+n.y*.5+n.x*.3+uTime*.03));',
    '    col+=ir*F*(1.-F)*.55;',
    '    col+=vec3(1.)*pow(max(dot(reflect(rd,n),normalize(vec3(-.5,.62,.6))),0.),160.)*.9;',
    '  }else{',
    '    col=mix(col,vec3(.80,.84,1.),smoothstep(.014,0.,minD)*.55);',
    '  }',
    '  col=coatLenses(col,rd,d<.0016?t:6.5);',
    '  col+=(fract(sin(dot(gl_FragCoord.xy,vec2(12.9898,78.233)))*43758.5453)-.5)/255.;',
    '  gl_FragColor=vec4(col,1.);',
    '}'
    ].join('\n');

    let vertexShader = null;
    let fragmentShader = null;
    let program = null;
    let vertexBuffer = null;
    let isDestroyed = false;
    const uniforms = {};
    let viewportWidth = 0;
    let viewportHeight = 0;
    let restPoseUploaded = false;

    function compileShader(shader, source) {
      if (!shader) return false;
      gl.shaderSource(shader, source);
      gl.compileShader(shader);
      if (gl.getShaderParameter(shader, gl.COMPILE_STATUS)) return true;
      console.error(gl.getShaderInfoLog(shader));
      return false;
    }

    function destroy() {
      if (isDestroyed) return;
      isDestroyed = true;
      if (vertexBuffer) gl.deleteBuffer(vertexBuffer);
      if (program) gl.deleteProgram(program);
      if (vertexShader) gl.deleteShader(vertexShader);
      if (fragmentShader) gl.deleteShader(fragmentShader);
      const contextLoss = gl.getExtension('WEBGL_lose_context');
      if (contextLoss) contextLoss.loseContext();
    }

    try {
      vertexShader = gl.createShader(gl.VERTEX_SHADER);
      fragmentShader = gl.createShader(gl.FRAGMENT_SHADER);
      const vertexCompiled = compileShader(vertexShader, VERT);
      const fragmentCompiled = compileShader(fragmentShader, FRAG);
      if (!vertexCompiled || !fragmentCompiled) {
        destroy();
        return null;
      }

      program = gl.createProgram();
      if (!program) {
        destroy();
        return null;
      }
      gl.attachShader(program, vertexShader);
      gl.attachShader(program, fragmentShader);
      gl.linkProgram(program);
      if (!gl.getProgramParameter(program, gl.LINK_STATUS)) {
        destroy();
        return null;
      }

      gl.useProgram(program);
      vertexBuffer = gl.createBuffer();
      if (!vertexBuffer) {
        destroy();
        return null;
      }
      gl.bindBuffer(gl.ARRAY_BUFFER, vertexBuffer);
      gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW);
      const position = gl.getAttribLocation(program, 'a');
      gl.enableVertexAttribArray(position);
      gl.vertexAttribPointer(position, 2, gl.FLOAT, false, 0, 0);
      for (const name of ['uRes', 'uTime', 'uLook', 'uShift', 'uPulse', 'uBreath', 'uZoom', 'uHand', 'uSlide', 'uE', 'uW', 'uHc', 'uH[0]', 'uAccent']) {
        uniforms[name] = gl.getUniformLocation(program, name);
      }
      gl.uniform3fv(uniforms.uAccent, accent);
      if (nativeGL) {
        gl.uniform1i(gl.getUniformLocation(program, 'uNormalSamples'), 4);
        gl.uniform1i(gl.getUniformLocation(program, 'uFingerCount'), 5);
      }
    } catch (error) {
      destroy();
      throw error;
    }

    function resize(width, height) {
      if (isDestroyed || (viewportWidth === width && viewportHeight === height)) return;
      if (canvas.width !== width) canvas.width = width;
      if (canvas.height !== height) canvas.height = height;
      gl.viewport(0, 0, width, height);
      viewportWidth = width;
      viewportHeight = height;
    }

    function draw(frame) {
      if (isDestroyed) return;
      resize(frame.width, frame.height);
      if (frame.hand > 0 || !restPoseUploaded) {
        if (!nativeGL) gl.uniform1f(uniforms.uHand, frame.hand);
        gl.uniform3fv(uniforms.uE, frame.armPose.E);
        gl.uniform3fv(uniforms.uW, frame.armPose.W);
        gl.uniform3fv(uniforms.uHc, frame.armPose.C);
        gl.uniform3fv(uniforms['uH[0]'], frame.armPose.joints);
        restPoseUploaded = frame.hand === 0;
      }
      gl.uniform1f(uniforms.uSlide, frame.slide);
      gl.uniform2f(uniforms.uRes, canvas.width, canvas.height);
      gl.uniform1f(uniforms.uTime, frame.time);
      gl.uniform2f(uniforms.uLook, frame.yaw, frame.pitch);
      gl.uniform1f(uniforms.uShift, frame.shift);
      gl.uniform1f(uniforms.uZoom, frame.zoom);
      gl.uniform1f(uniforms.uPulse, frame.pulse);
      gl.uniform1f(uniforms.uBreath, frame.breath);
      gl.drawArrays(gl.TRIANGLES, 0, 3);
    }

    // GPU 처리까지 완료된 시점을 측정할 때 Worker에서만 호출합니다.
    function finish() {
      if (isDestroyed) return;
      gl.finish();
      if (gl.isContextLost()) throw new Error('WebGL context lost');
    }

    return { resize, draw, finish, destroy };
  }

  root.createGlassFigureRenderer = createGlassFigureRenderer;
  if (typeof module === 'object' && module.exports) module.exports = createGlassFigureRenderer;
})(typeof window !== 'undefined' ? window : (globalThis.self || globalThis));
