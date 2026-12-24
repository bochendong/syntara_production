import { createTreeHover, treeRotation, TREE_X, TREE_Y } from './tree-hover';
import { PARTICLES, CHAPTERS, VARIANTS } from './sculptures';

// The same projected origin anchors the star, its rings and the branches.
const origin = `vec2(${TREE_X},${TREE_Y})`;
const dialVertex = `#version 300 es
uniform float aspect;
uniform vec3 camera,frame;
out vec2 uv;
void main(){
 vec2 corner = vec2(gl_VertexID==1?3.:-1.,gl_VertexID==2?3.:-1.);
 uv=corner*1.56;
 vec2 screen=frame.xy+(uv+${origin})*frame.z*camera.z;
 gl_Position=vec4(screen.x/aspect,screen.y,0.,1.);
}`;

const dialFragment = `#version 300 es
precision highp float;
in vec2 uv;
uniform float clock,strength;
uniform vec4 beacon;
uniform vec4 trace;
uniform float lensSize;
out vec4 pixel;
void main(){
 float d=length(uv);
 float aa=max(.0001,fwidth(d));
 if(d>1.54) discard;
 float angle=atan(uv.y,uv.x+1.e-6);
 float pulse=.9+.1*sin(clock*2.);
 float ring=1.-smoothstep(.0,aa*1.3,abs(d-.54));
 ring+=1.-smoothstep(.0,aa*1.3,abs(d-1.02));
 ring+=1.-smoothstep(.0,aa*1.3,abs(d-1.47));
 ring+=1.-smoothstep(.0,aa,abs(d-1.41));
 float tick=abs(fract(angle*28.648)-.5);
 ring+=step(tick,.04)*step(abs(d-1.44),.021);
 vec3 light=vec3(.52,.73,.9)*ring*.082*smoothstep(-1.4,-.65,uv.x)*(1.-smoothstep(.91,1.39,-uv.y));
 light+=vec3(1.,.63,.24)*pulse*(.29*exp(-d*8.)+.94*exp(-d*28.));
 light+=vec3(1.,.91,.63)*2.9*exp(-d*70.);
 light+=vec3(1.,.83,.42)*exp(-min(abs(uv.x),abs(uv.y))*540.-d*8.)*.7;
 if(trace.w>0.){
   vec2 delta=(uv-beacon.xy)/lensSize;
   float r=length(delta);
   if(r<2.){
     float a=atan(delta.y,delta.x+.00001);
     float wave=fract(beacon.w*.64);
     float arc=pow(.5+.5*cos(3.*a-clock*2.4),5.);
     float pulse=exp(-36.*abs(r-.18-1.6*wave))*sin(wave*3.14159);
     vec3 glow=beacon.x<-.06?vec3(.19,.79,1.):vec3(1.,.62,.17);
     light+=trace.w*(glow*(.46*exp(-r*2.8)+.48*pulse+
       arc*exp(-65.*abs(r-.66))*.9)+vec3(1.,.95,.8)*exp(-r*14.)*2.);
   }
 }
 float peak=max(.001,max(light.r,max(light.g,light.b)));
 pixel=vec4(light/peak,peak*strength);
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
layout(location=8) in vec2 tree;
layout(location=9) in vec2 span;
uniform mat3 basis;
uniform vec4 trace, beacon, previous;
uniform float lensSize;
uniform float opening;
uniform bool lines;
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
   p=basis*p;
   p.xy*=6./(6.-p.z);
   // Magnify the small region around the contact, keeping forks connected.
   if(trace.w>0.){
     vec2 delta=p.xy-beacon.xy;
     float weight=1.-smoothstep(0.,1.55,length(delta)/lensSize);
     p.xy+=delta*(.54*trace.w*weight*weight);
   }
   p.xy=(p.xy+${origin})*camera.z;
   return p;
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
 float front=.12+opening*.52;
 float focus=chapter==0?trace.w*(1.-smoothstep(0.,.16,progress)):0.;
 float path=0., family=0., spark=0., wake=0.;
 if(focus>0.){
   family=step(trace.y,span.x)*step(span.x,trace.z);
   path=step(span.x,trace.x)*step(trace.x,span.y)*step(tree.x,beacon.z+.016);
   // Travel back to the root, then out along this stem and its crown.
   float travel=mod(beacon.w*1.64,beacon.z+1.76)-beacon.z;
   spark=exp(-35.*abs(tree.x-abs(travel)))*(travel<0.?path:family);
   wake=smoothstep(-.09,.09,beacon.w*1.64-beacon.z+tree.x)*path;
   float oldFamily=step(previous.y,span.x)*step(span.x,previous.z);
   float oldPath=step(span.x,previous.x)*step(previous.x,span.y);
   family=mix(family,oldFamily,previous.w);
   wake=mix(wake,oldPath,previous.w);
 }
 float shade=1.-focus*(1.-family)*.57;
 if(lines){
   vec2 pos=pose(a,0).xy*frame.z+frame.xy;
   gl_Position=vec4(pos.x/aspect,pos.y,0.,1.);
   float alpha=(.78-.58*tree.x)*smoothstep(tree.x-.09,tree.x+.04,front);
   vec2 outside=abs(pos-copyArea[0].xy)-copyArea[0].zw;
   alpha*=smoothstep(-.01,.12,max(outside.x,outside.y));
   alpha=alpha*shade+focus*(.18*family+.66*wake+.5*spark);
   tint=vec4(aColor+focus*vec3(.45,.4,.31)*(wake+spark),alpha*(1.-smoothstep(.0,.22,progress)));
   flare=0.;
   return;
 }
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
 if(dust>0.){
   vec2 sky=fract(vec2(sin(id*1.783),cos(id*.57))*4375.345);
   p=vec3((sky.x*2.-1.)*aspect,sky.y*2.06-1.03+.025*sin(id+clock*.08),0.);
 }
 // Cast a thin, depth-dependent reflection across the sculpture. Keep
 // every grain on its original trajectory, including while scrolling.
 float glint=0.;
 if(reflection.z>0.&&dust==0.&&chapter!=0){
   vec2 local=(p.xy-frame.xy)/frame.z;
   vec2 axis=normalize(vec2(1.,.35+.42*reflection.y));
   float plane=dot(local-reflection.xy,axis)-.16*p.z;
   float band=exp(-abs(plane)*12.);
   glint=reflection.z*(1.-cloud)*band;
   color+=glint*vec3(.38,.62,.9);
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
 if(dust>0.)power*=.69+4.5*pow(fract(id*.1873),5.);
 float sweep=exp(-10.*abs(p.x-frame.x+.22*p.y-1.6*sin(clock*.51)));
 color+=sweep*vec3(.22,.27,.36);

 float treeMix=chapter==0?(1.-cloud)*(1.-f)*(1.-dust):0.;
 float pointSize=1.;
 if(treeMix>0.){
   float age=tree.x;
   float node=tree.y;

   float visible=smoothstep(age-.09,age+.04,front);
   float wave=exp(-40.*abs(age-fract(clock*.21)*1.5+.15));
   float flash=wave*(1.-focus)+exp(-18.*abs(front-age));
   float contact=0.;
   if(focus>0.){
     vec2 delta=(p.xy-frame.xy)/(frame.z*camera.z)-${origin}-beacon.xy;
     contact=exp(-length(delta)*2.8/lensSize);
   }
   float energy=focus*(.12*family+.61*wake+.82*spark+.56*contact);
   float branch=.16+.43*pow(1.-min(age,1.),4.);
   float strength=node>0. ? .55+.36*twinkle : branch;
   if(aColor.b>aColor.r)strength*=.76;
   strength=(strength+flash*.6)*shade+energy;
   pointSize=mix(1.,(node>0.?1.58*node:.78)+flash*.47+energy*(node>0.?1.14:.88),treeMix);
   power=mix(power,(strength+.18*twinkle)*visible,treeMix);
   color=mix(color,aColor+vec3(.27,.3,.3)*(twinkle+flash+energy),treeMix);
   float rays=max(step(2.,node)*(.28+.72*twinkle),step(.4,node)*spark*focus*.8);
   flare=mix(flare,halo*rays,treeMix);
 }
 for(int i=0;i<3;i++){
   vec2 outside=abs(p.xy-copyArea[i].xy)-copyArea[i].zw;
   power*=mix(.055,1.,smoothstep(-.01,.16,max(outside.x,outside.y)));
 }
 gl_Position=vec4(p.x/aspect,p.y,0.,1.);
 gl_PointSize=pointSize*density*(1.23+1.05*fract(id*.431)+.66*nearSide+twinkle+.29*glint)*mix(1.,4.45,halo)+density*halo*flare*25.;
 tint=vec4(color+vec3(.3,.27,.24)*twinkle,power*mix(1.,mix(.057,tree.y>0.?.085:.02,treeMix),halo));
}`;

const fragment = `#version 300 es
precision mediump float;
uniform bool lines;
in vec4 tint;
in float flare;
out vec4 pixel;
void main(){
 if(lines){pixel=tint;return;}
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
export function createRenderer(
  gl: WebGL2RenderingContext,
  shapes: Float32Array[],
  traits: Float32Array,
  edges: Uint16Array,
) {
  const program = link(gl, vertex, fragment);
  if (!program) return null;
  const hover = createTreeHover(shapes[0], traits, edges);
  const dial = link(gl, dialVertex, dialFragment);
  const lighting = dial
    ? {
        aspect: gl.getUniformLocation(dial, 'aspect'),
        clock: gl.getUniformLocation(dial, 'clock'),
        camera: gl.getUniformLocation(dial, 'camera'),
        frame: gl.getUniformLocation(dial, 'frame'),
        strength: gl.getUniformLocation(dial, 'strength'),
        trace: gl.getUniformLocation(dial, 'trace'),
        beacon: gl.getUniformLocation(dial, 'beacon'),
        lensSize: gl.getUniformLocation(dial, 'lensSize'),
      }
    : null;
  gl.useProgram(program);
  const buffers = [...shapes, traits, hover.spans].map((data) => {
    const buffer = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, buffer);
    gl.bufferData(gl.ARRAY_BUFFER, data, gl.STATIC_DRAW);
    return buffer;
  });
  const links = gl.createBuffer();
  gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, links);
  gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, edges, gl.STATIC_DRAW);
  gl.bindBuffer(gl.ARRAY_BUFFER, buffers[shapes.length]);
  gl.enableVertexAttribArray(8);
  gl.vertexAttribPointer(8, 2, gl.FLOAT, false, 8, 0);
  gl.bindBuffer(gl.ARRAY_BUFFER, buffers[shapes.length + 1]);
  gl.enableVertexAttribArray(9);
  gl.vertexAttribPointer(9, 2, gl.UNSIGNED_SHORT, false, 4, 0);
  gl.enable(gl.BLEND);
  gl.blendFuncSeparate(gl.SRC_ALPHA, gl.ONE, gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
  const uniform = (name: string) => gl.getUniformLocation(program, name);
  const chapter = uniform('chapter'),
    lines = uniform('lines'),
    basis = uniform('basis'),
    trace = uniform('trace'),
    beacon = uniform('beacon'),
    previous = uniform('previous'),
    lensSize = uniform('lensSize'),
    opening = uniform('opening'),
    progress = uniform('progress'),
    clock = uniform('clock'),
    frame = uniform('frame'),
    camera = uniform('camera'),
    reflection = uniform('reflection'),
    copyArea = uniform('copyArea[0]'),
    selections = uniform('weights'),
    response = uniform('answer'),
    halo = uniform('halo');
  let current = -1,
    height = 1,
    lastTime = 0;
  return {
    resize(w: number, h: number) {
      height = h;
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
      growth: number,
      light: number[],
      pointer: number[] | null,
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
      const pixels = height * box[2] * view[2] * 0.5;
      const size = 46 / Math.max(1, pixels);
      if (index === 0) {
        const matrix = treeRotation(time, view[0], view[1]);
        if (time <= lastTime || page > 0.04) hover.clear();
        else hover.update(matrix, pointer, pixels, time - lastTime);
        gl.uniformMatrix3fv(basis, false, matrix);
        gl.uniform4fv(trace, hover.trace);
        gl.uniform4fv(beacon, hover.beacon);
        gl.uniform4fv(previous, hover.previous);
        gl.uniform1f(lensSize, size);
      } else hover.clear();
      lastTime = time;
      gl.clear(gl.COLOR_BUFFER_BIT);
      if (dial && lighting && page < 0.65) {
        gl.useProgram(dial);
        gl.uniform1f(lighting.aspect, gl.canvas.width / gl.canvas.height);
        gl.uniform1f(lighting.clock, time);
        gl.uniform4fv(lighting.trace, hover.trace);
        gl.uniform4fv(lighting.beacon, hover.beacon);
        gl.uniform1f(lighting.lensSize, size);
        gl.uniform3fv(lighting.camera, view);
        gl.uniform3fv(lighting.frame, box);
        gl.uniform1f(lighting.strength, Math.pow(1 - page / 0.65, 2));
        gl.drawArrays(gl.TRIANGLES, 0, 3);
        gl.useProgram(program);
      }
      gl.uniform1f(opening, growth);
      gl.uniform3fv(selections, weights);
      gl.uniform1f(response, answer);
      gl.uniform1f(progress, page - index);
      gl.uniform1f(clock, time);
      gl.uniform3fv(frame, box);
      gl.uniform3fv(camera, view);
      gl.uniform3fv(reflection, light);
      gl.uniform4fv(copyArea, shade);
      if (page < 0.22) {
        gl.uniform1i(lines, 1);
        gl.drawElements(gl.LINES, edges.length, gl.UNSIGNED_SHORT, 0);
        gl.uniform1i(lines, 0);
      }
      for (let pass = 1; pass >= 0; pass--) {
        gl.uniform1f(halo, pass);
        gl.drawArrays(gl.POINTS, 0, PARTICLES);
      }
    },
    dispose() {
      gl.deleteProgram(dial);
      gl.deleteBuffer(links);
      buffers.forEach((buffer) => gl.deleteBuffer(buffer));
      gl.deleteProgram(program);
    },
  };
}
