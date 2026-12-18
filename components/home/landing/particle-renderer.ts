import { PARTICLES, CHAPTERS, VARIANTS } from './sculptures';

// A translucent shell behind the grains. Use the same model rotation as
// the point cloud so the illuminated bands follow a drag or zoom.
const shellVertex = `#version 300 es
uniform float aspect;
uniform vec3 camera,frame;
out vec2 uv;
out vec2 screen;
void main(){
 vec2 corner = vec2(gl_VertexID==1?3.:-1.,gl_VertexID==2?3.:-1.);
 float r=.86*camera.z;
 uv=corner*1.7;
 screen=frame.xy+uv*frame.z*r*inversesqrt(1.-r*r/36.);
 gl_Position=vec4(screen.x/aspect,screen.y,0.,1.);
}`;

const shellFragment = `#version 300 es
precision highp float;
in vec2 uv;
in vec2 screen;
uniform float clock,strength;
uniform vec3 camera,reflection;
uniform vec4 copyArea[3];
out vec4 pixel;
mat2 turn(float a){return mat2(cos(a),sin(a),-sin(a),cos(a));}
void main(){
 float d=length(uv);
 if(d>1.7)discard;
 float edge=abs(d-1.);
 vec3 n=vec3(uv,sqrt(max(0.,1.-d*d)));
 vec3 light=normalize(vec3(-.65,.77,.08));
 float crescent=max(0.,dot(normalize(n),light));
 float hot=pow(crescent,14.);
 vec3 rim=mix(vec3(.21,.32,1.),vec3(.11,.91,1.),.5+.5*uv.y);
 vec3 glow=rim*(.36+.9*hot)*(exp(-edge*7.)+.95*exp(-edge*47.));
 glow+=vec3(.58,.84,1.)*(.25+hot)*exp(-edge*210.);
 // A grazing highlight rolls around the rim. A second, softer reflection
 // follows the curvature of the glass inside it.
 if(reflection.z>0.){
   vec3 source=normalize(vec3(reflection.xy,.46));
   float facing=max(0.,dot(normalize(n),source));
   float arc=max(0.,dot(uv/max(d,.001),source.xy));
   float gloss=reflection.z*pow(arc,8.);
   glow+=vec3(.38,.79,1.)*gloss*(.84*exp(-edge*13.)+1.6*exp(-edge*92.));
   if(d<1.){
     float sheen=exp(-24.*abs(facing-.78));
     glow+=reflection.z*(vec3(.16,.24,.52)*pow(facing,8.)+
       vec3(.18,.42,.56)*sheen*(.23+.77*d*d));
   }
 }
 if(d<1.){
   float t=clock*.24;
   vec3 p=n;
   p.xy=turn(-.06*sin(clock*.3))*p.xy;
   p.yz=turn(-camera.x-.105*sin(clock*.45))*p.yz;
   p.xz=turn(-camera.y-.27*sin(clock*.32))*p.xz;
   // Distort the latitude lines into narrow flowing caustics.
   p+=.18*sin(p.yzx*4.+t)+.084*cos(p.zxy*8.-t);
   float band=5.*p.y+2.1*p.x+.9*sin(5.*p.z+t);
   float ridge=1.-abs(sin(band+.24*sin(7.*p.x-2.*t)));
   vec3 ink=mix(vec3(.26,.11,.92),vec3(.02,.73,1.),.5+.5*cos(band*.74+t));
   glow+=ink*(.08+.24*pow(ridge,3.)+.35*pow(ridge,20.))*(.32+.68*n.z);
   glow+=vec3(.07,.25,.51)*(.22+crescent*.43);
 }
 float mask=strength*(1.-smoothstep(1.38,1.69,d));
 for(int i=0;i<3;i++){
   vec2 outside=abs(screen-copyArea[i].xy)-copyArea[i].zw;
   mask*=smoothstep(-.02,.2,max(outside.x,outside.y));
 }
 float alpha=max(.001,max(glow.r,max(glow.g,glow.b)));
 pixel=vec4(glow/alpha,alpha*mask);
}`;

const vertex = `#version 300 es
layout(location=0) in vec3 a;
layout(location=1) in vec3 aColor;
layout(location=2) in vec3 b;
layout(location=3) in vec3 bColor;
layout(location=4) in vec3 option1;
layout(location=5) in vec3 color1;
layout(location=6) in vec3 option2;
layout(location=7) in vec3 color2;
uniform vec3 weights;
uniform float answer;
uniform int chapter;
uniform float progress,clock,aspect,density,halo;
uniform vec3 camera,frame,reflection;
uniform vec4 copyArea[3];
out vec4 tint;
out float flare;

mat2 rotate(float a){return mat2(cos(a),sin(a),-sin(a),cos(a));}
vec3 pose(vec3 p,int index){
 float t=clock;
 if(index==0){
   // Move the gold satellites in the inclined plane of their orbit.
   if(dot(p,p)>1.12){
     p.xy=rotate(-.401)*p.xy;
     p.yz=rotate(1.287)*p.yz;
     p.xy=rotate(.085*t)*p.xy;
     p.yz=rotate(-1.287)*p.yz;
     p.xy=rotate(.401)*p.xy;
   }
   p.xz=rotate(camera.y+.27*sin(t*.32))*p.xz;
   p.yz=rotate(camera.x+.105*sin(t*.45))*p.yz;
   p.xy=rotate(.06*sin(t*.3))*p.xy;
   p*=camera.z;
 }else if(index==1){
   p.xz=rotate(.18*sin(t*.55))*p.xz;
   p.yz=rotate(.09*sin(t*.63))*p.yz;
   p.xy=rotate(.09)*p.xy;
 }else if(index==2){
   p.xz=rotate(.12*sin(t*.52))*p.xz;
   p.yz=rotate(.08*cos(t*.55))*p.yz;
   p.xy=rotate(-.14+.11*sin(t*.53)+answer*.22)*p.xy;
   p*=1.+.16*max(answer,0.);
   p.x+=.13*min(0.,answer);
 }else if(index==3){
   p.xy=rotate(.24*weights.x+.09*sin(t*.56))*p.xy;
   p.xz=rotate(.31*cos(t*.51))*p.xz;
 }else{
   p.y+=.014*sin(p.x*4.+t);
   p.xz=rotate(.055*sin(t))*p.xz;
 }
 p.xy*=6./(6.-p.z);
 return p;
}

void main(){
 float id=float(gl_VertexID);
 float seed=fract(id*.618034);
 float phase=seed*67.+clock;
 float twinkle=pow(.5+.5*sin(phase*2.4+id*.013),9.);
 float start=.32*seed;
 float f=smoothstep(start,start+.68,progress);
 float cloud=smoothstep(0.,.48,progress)*(1.-smoothstep(.52,1.,progress));
 // Every adjacent pair contains one selectable (odd) chapter.
 bool first=chapter%2==1;
 vec3 second=option1;
 vec3 third=option2;
 if(chapter<2){
   if(length(second.xy)>.7)second.xy=rotate(clock*.24)*second.xy;
   if(color2.r>.65)third.y+=.077*sin(4.*clock-4.5*third.x);
 }else{
   if(color1.r>.5&&length(second.xz)<.027)second.y=mod(second.y-clock*.74+.72,1.44)-.72;
   if(color2.r>.8)third.z+=.09*sin(3.*clock);
 }
 vec3 alternate=(first?a:b)*weights.x+second*weights.y+third*weights.z;
 vec3 hue=(first?aColor:bColor)*weights.x+color1*weights.y+color2*weights.z;
 float burst=1.-dot(weights,weights);
 alternate+=burst*vec3(sin(phase),cos(phase*1.6),sin(phase*2.7));
 vec3 p=mix(pose(first?alternate:a,chapter),pose(first?b:alternate,chapter+1),f);
 vec3 color=mix(first?hue:aColor,first?bColor:hue,f);
 float die=chapter==1?f:chapter==2?1.-f:0.;
 color+=die*abs(answer)*(answer>0.?vec3(.04,.59,.38):vec3(.71,.24,.07));
 p.xy=p.xy*frame.z+frame.xy;
 // Every transition has a different silhouette at its midpoint. All
 // offsets decay at the boundaries, including when scrolling backwards.
 if(cloud>0.){
   float strand=fract(id*.2387);
   float x=strand*2.-1.;
   float group=mod(id,3.);
   float theta=4.8*x+progress*5.+group*2.0944+.07*sin(phase);
   float spread=(.023+.31*pow(seed,4.))*sin(id*1.35);
   float width=min(aspect,2.);
   vec2 path;
   if(chapter==0){
     path=vec2(x*width*1.25,(.32+spread)*sin(theta)+.27*x+.14*cos(3.*x+progress*3.));
   }else if(chapter==1){
     // Tilted three-arm spiral.
     float angle=theta-progress*10.;
     float radius=.05+strand+spread*.88;
     path=rotate(.26)*vec2(width*.77*cos(angle),min(.78,width)*sin(angle))*radius;
   }else if(chapter==2){
     // Fold a wave back on itself as it joins the infinity symbol.
     float angle=x*3.14159+progress*3.;
     path=vec2(width*.76*cos(angle),(.43+spread)*sin(angle*2.+group*.28));
     path.y+=.13*sin(theta*3.)+.11*cos(angle);
   }else{
     // Fan outward in fine rays before settling into the wordmark.
     float angle=6.28318*(floor(seed*137.)/137.)+spread*.07+progress*.3;
     float radius=.12+strand*(.88+.4*sin(floor(seed*137.)*4.));
     path=vec2(width*cos(angle),.85*sin(angle))*radius-vec2(frame.x,0.);
   }
   p.xy=mix(p.xy,frame.xy+path,cloud*cloud);
   p.xy+=cloud*(1.-cloud)*vec2(cos(phase),sin(phase))*.52;
   color=mix(color,group<1.?vec3(1.,.58,.24):mix(vec3(.27,.28,1.),vec3(.1,1.,.98),strand),cloud*.7);
 }
 float dust=step(.953,seed);
 p=mix(p,vec3((fract(id*.358717)*2.-1.)*aspect,1.15*sin(id*.024+clock*.036),0.),dust);
 // Cast a thin, depth-dependent reflection across the sculpture. Keep
 // every grain on its original trajectory, including while scrolling.
 float glint=0.;
 if(reflection.z>0.&&dust==0.){
   bool hero=chapter==0&&f<.5;
   vec2 local=(p.xy-frame.xy)/(frame.z*(hero?camera.z:1.));
   vec2 axis=normalize(vec2(1.,.35+.42*reflection.y));
   float plane=dot(local-reflection.xy,axis)-.16*p.z;
   float band=exp(-abs(plane)*12.);
   glint=reflection.z*(1.-cloud)*band;
   bool orbit=hero&&dot(a,a)>1.12;
   color+=glint*(orbit?vec3(1.,.73,.34):vec3(.38,.62,.9));
 }
 // Rare diffraction spikes on the brightest grains and distant stars.
 float star=step(.995,fract(id*.17231));
 flare=halo*star*pow(.5+.5*sin(phase*1.35),4.);
 if(dust>0.)color=mix(vec3(.42,.63,1.),vec3(.87,.93,1.),twinkle);
 float nearSide=smoothstep(-.78,.8,p.z);
 float power=mix(.22,.87,nearSide)+.24*twinkle+.29*glint;
 if(chapter==0)power*=mix(.38+nearSide*.88,1.,f);
 power=mix(power,.49,cloud)*mix(1.,.34,dust);
 power+=flare*.64;
 float sweep=exp(-10.*abs(p.x-frame.x+.22*p.y-1.6*sin(clock*.51)));
 color+=sweep*vec3(.22,.27,.36);

 for(int i=0;i<3;i++){
   vec2 outside=abs(p.xy-copyArea[i].xy)-copyArea[i].zw;
   power*=mix(.055,1.,smoothstep(-.01,.16,max(outside.x,outside.y)));
 }
 gl_Position=vec4(p.x/aspect,p.y,0.,1.);
 gl_PointSize=density*(1.23+1.05*fract(id*.431)+.66*nearSide+twinkle+.29*glint)*mix(1.,4.45,halo)+density*halo*flare*25.;
 tint=vec4(color+vec3(.3,.27,.24)*twinkle,power*mix(1.,.057,halo));
}`;

const fragment = `#version 300 es
precision mediump float;
in vec4 tint;
in float flare;
out vec4 pixel;
void main(){
 vec2 q=abs(gl_PointCoord-.5)*2.;
 float dist=length(q);
 if(flare>.05){
    float rays=exp(-55.*min(q.x,q.y))*pow(max(0.,1.-dist),2.);
    pixel=vec4(tint.rgb,tint.a*((1.-smoothstep(.05,1.,dist))*(1.-flare*.82)+rays*flare*9.));
    return;
 }
 pixel=vec4(tint.rgb,tint.a*(1.-smoothstep(.05,1.,dist)));
}`;

function link(gl: WebGL2RenderingContext, vertex: string, fragment: string) {
  const program = gl.createProgram()!;
  for (const [kind, source] of [
    [gl.VERTEX_SHADER, vertex],
    [gl.FRAGMENT_SHADER, fragment],
  ] as const) {
    const shader = gl.createShader(kind)!;
    gl.shaderSource(shader, source);
    gl.compileShader(shader);
    gl.attachShader(program, shader);
    gl.deleteShader(shader);
  }
  gl.linkProgram(program);
  if (!gl.getProgramParameter(program, gl.LINK_STATUS)) {
    gl.deleteProgram(program);
    return null;
  }
  return program;
}
export function createRenderer(gl: WebGL2RenderingContext, shapes: Float32Array[]) {
  const program = link(gl, vertex, fragment);
  if (!program) return null;
  const shell = link(gl, shellVertex, shellFragment);
  const lighting = shell
    ? {
        aspect: gl.getUniformLocation(shell, 'aspect'),
        clock: gl.getUniformLocation(shell, 'clock'),
        camera: gl.getUniformLocation(shell, 'camera'),
        reflection: gl.getUniformLocation(shell, 'reflection'),
        frame: gl.getUniformLocation(shell, 'frame'),
        copy: gl.getUniformLocation(shell, 'copyArea[0]'),
        strength: gl.getUniformLocation(shell, 'strength'),
      }
    : null;
  gl.useProgram(program);
  const buffers = shapes.map((data) => {
    const buffer = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, buffer);
    gl.bufferData(gl.ARRAY_BUFFER, data, gl.STATIC_DRAW);
    return buffer;
  });
  gl.enable(gl.BLEND);
  gl.blendFuncSeparate(gl.SRC_ALPHA, gl.ONE, gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
  const uniform = (name: string) => gl.getUniformLocation(program, name);
  const chapter = uniform('chapter'),
    progress = uniform('progress'),
    clock = uniform('clock'),
    frame = uniform('frame'),
    camera = uniform('camera'),
    reflection = uniform('reflection'),
    copyArea = uniform('copyArea[0]'),
    selections = uniform('weights'),
    response = uniform('answer'),
    halo = uniform('halo');
  let current = -1;
  return {
    resize(w: number, h: number) {
      const ratio = Math.min(window.devicePixelRatio, 2, Math.sqrt(2600000 / (w * h)));
      gl.canvas.width = Math.round(w * ratio);
      gl.canvas.height = Math.round(h * ratio);
      gl.viewport(0, 0, gl.canvas.width, gl.canvas.height);
      gl.uniform1f(uniform('aspect'), w / h);
      gl.uniform1f(
        uniform('density'),
        ratio * Math.min(1.45, Math.max(0.48, Math.min(w / 1160, h / 800))),
      );
    },
    draw(
      page: number,
      time: number,
      box: number[],
      view: number[],
      light: number[],
      shade: number[],
      weights: number[],
      answer: number,
    ) {
      const index = Math.min(CHAPTERS - 2, Math.floor(page));
      if (current !== index) {
        current = index;
        gl.uniform1i(chapter, index);
        const options = index < 2 ? VARIANTS.study : VARIANTS.review;
        const targets = [index, index + 1, ...options];
        for (let i = 0; i < 8; i++) {
          gl.bindBuffer(gl.ARRAY_BUFFER, buffers[targets[i >> 1]]);
          gl.enableVertexAttribArray(i);
          gl.vertexAttribPointer(i, 3, gl.FLOAT, false, 24, (i % 2) * 12);
        }
      }
      gl.clear(gl.COLOR_BUFFER_BIT);
      if (shell && lighting && page < 0.65) {
        gl.useProgram(shell);
        gl.uniform1f(lighting.aspect, gl.canvas.width / gl.canvas.height);
        gl.uniform1f(lighting.clock, time);
        gl.uniform3fv(lighting.camera, view);
        gl.uniform3fv(lighting.reflection, light);
        gl.uniform3fv(lighting.frame, box);
        gl.uniform4fv(lighting.copy, shade);
        gl.uniform1f(lighting.strength, Math.pow(1 - page / 0.65, 2));
        gl.drawArrays(gl.TRIANGLES, 0, 3);
        gl.useProgram(program);
      }
      gl.uniform3fv(selections, weights);
      gl.uniform1f(response, answer);
      gl.uniform1f(progress, page - index);
      gl.uniform1f(clock, time);
      gl.uniform3fv(frame, box);
      gl.uniform3fv(camera, view);
      gl.uniform3fv(reflection, light);
      gl.uniform4fv(copyArea, shade);
      for (let pass = 1; pass >= 0; pass--) {
        gl.uniform1f(halo, pass);
        gl.drawArrays(gl.POINTS, 0, PARTICLES);
      }
    },
    dispose() {
      gl.deleteProgram(shell);
      buffers.forEach((buffer) => gl.deleteBuffer(buffer));
      gl.deleteProgram(program);
    },
  };
}
