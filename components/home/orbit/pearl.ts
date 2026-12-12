// The sky and orbit paths remain visible on devices without a GL context.
const vertex = `#version 300 es
out vec2 p;
void main(){
  p = vec2(gl_VertexID==1?3.:-1., gl_VertexID==2?3.:-1.);
  gl_Position=vec4(p,0.,1.);
}`;

const fragment = `#version 300 es
precision highp float;
in vec2 p;
out vec4 pixel;
uniform float time;
uniform vec2 view;
float hash(vec2 p) {
  vec3 q=fract(p.xyx*vec3(.1031,.1030,.0973));
  q+=dot(q,q.yzx+33.33);
  return fract((q.x+q.y)*q.z);
}
float noise(vec2 p){
  vec2 i=floor(p), f=fract(p);
  f=f*f*(3.-2.*f);
  return mix(mix(hash(i),hash(i+vec2(1,0)),f.x),
             mix(hash(i+vec2(0,1)),hash(i+1.),f.x),f.y);
}
float cloud(vec2 p){
  float a=.52, v=0.;
  for(int i=0;i<6;i++){
    v+=noise(p)*a;
    p=mat2(1.68,1.18,-1.18,1.68)*p+3.7;
    a*=.49;
  }
  return v;
}
float glow(float d,float b){return exp(-abs(d)*b);}
void main(){
  float r=length(p);
  if(r>1.)discard;
  float z=sqrt(max(0.,1.-r*r));
  vec3 n=vec3(p,z);
  float t=time*.135;
  vec2 uv=p*(1.48-.58*z)+view*z*.13;
  uv=mat2(.93,-.37,.37,.93)*uv;
  float x=uv.x, y=uv.y;
  float a=cloud(uv*2.1+vec2(-t,.2*t));
  float b=cloud(uv*3.6+vec2(a+.23*t,a-.4*t));
  float f=cloud(uv*vec2(4.,9.)+vec2(-t,b*2.));
  float w=y+.29*sin(3.5*x+1.9*y+t)+.48*(a-.5)+.14*(b-.5);
  float v=y-.36*sin(3.2*x-1.7*y-t*.7)+.32*(b-.5);
  vec3 ice=vec3(.19,.76,1.), violet=vec3(.51,.26,1.);
  vec3 silk=mix(ice,violet,smoothstep(-.5,.52,x+.4*y));
  vec3 c=vec3(.012,.028,.145)+vec3(.025,.095,.36)*a;
  c+=mix(vec3(.025,.12,.48),vec3(.56,.17,.59),smoothstep(-.2,.73,y))*b;
  c+=silk*(.5+f)*glow(w-.08,4.)*.76;
  c+=mix(violet,ice,smoothstep(-.4,.4,x))*(.3+f)*glow(v+.29,5.);
  float thread=sin(125.*w+9.*f)*.5+.5;
  c+=silk*(.32+.52*thread)*glow(w-.14-.09*f,13.);
  c+=vec3(.77,.94,1.)*glow(w-.18-.06*f,65.)*.85;
  c+=vec3(.35,.56,1.)*glow(v+.17-.04*f,34.)*.78;
  c+=vec3(.82,.49,.65)*glow(w-.43-.19*f,12.)*smoothstep(-.6,.6,x);
  c+=vec3(.7,.86,1.)*pow(f,5.)*.8;
  // Internal reflection, iridescent limb and the reflected softbox.
  float edge=pow(1.-z,2.);
  vec3 rim=mix(vec3(.35,.79,1.),vec3(1.,.61,.91),smoothstep(-.7,.65,p.x));
  c=mix(c,c*.31,glow(z-.31,8.)*.86);
  c+=rim*(edge*1.15+.46*glow(z-.21-.08*a,33.));
  c+=rim*glow(z-.48-.16*b,23.)*.27;
  vec3 h=normalize(vec3(-.53+view.x*.13,.7+view.y*.1,.49));
  float light=max(0.,dot(n,h));
  c+=vec3(.69,.85,1.)*(pow(light,9.)*.57+pow(light,56.)*.79);
  c+=vec3(.57,.8,1.)*glow(z-.55+.12*p.x,42.)*pow(light,10.);
  c+=vec3(.44,.64,1.)*pow(max(0.,dot(n,normalize(vec3(.65,-.61,.3)))),18.);
  c+=pow(hash(floor(uv*280.)),220.)*(.28+.57*f);
  pixel=vec4(c,1.-smoothstep(.994,1.,r));
}`;

export function createPearl(canvas: HTMLCanvasElement) {
  const gl = canvas.getContext('webgl2', {
    alpha: true,
    premultipliedAlpha: false,
    antialias: false,
  });
  if (!gl) return;
  const program = gl.createProgram();
  if (!program) return;
  for (const [type, source] of [
    [gl.VERTEX_SHADER, vertex],
    [gl.FRAGMENT_SHADER, fragment],
  ] as const) {
    const shader = gl.createShader(type);
    if (!shader) {
      gl.deleteProgram(program);
      return;
    }
    gl.shaderSource(shader, source);
    gl.compileShader(shader);
    gl.attachShader(program, shader);
    gl.deleteShader(shader);
  }
  gl.linkProgram(program);
  if (!gl.getProgramParameter(program, gl.LINK_STATUS)) {
    gl.deleteProgram(program);
    return;
  }
  gl.useProgram(program);
  const time = gl.getUniformLocation(program, 'time');
  const view = gl.getUniformLocation(program, 'view');
  return {
    draw(seconds: number, x: number, y: number) {
      gl.viewport(0, 0, canvas.width, canvas.height);
      gl.uniform1f(time, seconds);
      gl.uniform2f(view, x, y);
      gl.clear(gl.COLOR_BUFFER_BIT);
      gl.drawArrays(gl.TRIANGLES, 0, 3);
    },
    dispose() {
      gl.deleteProgram(program);
    },
  };
}
