// WebGL2 renderer for the deck: an HDR scene buffer (MSAA), a handful of
// instanced primitives, a mip-chain bloom, and a final pass that tone-maps
// and lays the 2D text canvas on top. Everything is a pure function of the
// slide time, so a frame can be rendered for export at any t, in any order.
'use strict';

const Engine = (() => {
    const F32 = Float32Array;

    // ---------- small math ----------
    const M = {
        clamp: (x, a = 0, b = 1) => Math.min(b, Math.max(a, x)),
        mix: (a, b, t) => a + (b - a) * t,
        seg: (t, a, b) => Math.min(1, Math.max(0, (t - a) / (b - a))),
        smooth: (t) => t * t * (3 - 2 * t),
        outCubic: (t) => 1 - Math.pow(1 - t, 3),
        inOutCubic: (t) => (t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2),
        outBack: (t, s = 1.7) => 1 + (s + 1) * Math.pow(t - 1, 3) + s * Math.pow(t - 1, 2),
        outExpo: (t) => (t >= 1 ? 1 : 1 - Math.pow(2, -10 * t)),
        // Deterministic per-index randomness, so a re-render is the same frame.
        hash: (n) => { const s = Math.sin(n * 127.1 + 311.7) * 43758.5453; return s - Math.floor(s); },
        hex: (h, a = 1) => { const n = parseInt(h.slice(1), 16); return [((n >> 16) & 255) / 255, ((n >> 8) & 255) / 255, (n & 255) / 255, a]; },
    };

    const mat4 = {
        perspective(fovy, aspect, near, far) {
            const f = 1 / Math.tan(fovy / 2), nf = 1 / (near - far);
            return new F32([f / aspect, 0, 0, 0, 0, f, 0, 0, 0, 0, (far + near) * nf, -1, 0, 0, 2 * far * near * nf, 0]);
        },
        // Pixel space, y down, so 2D slides place marks in the same units as text.
        ortho(w, h) {
            return new F32([2 / w, 0, 0, 0, 0, -2 / h, 0, 0, 0, 0, -0.001, 0, -1, 1, 0, 1]);
        },
        lookAt(eye, at, up = [0, 1, 0]) {
            let zx = eye[0] - at[0], zy = eye[1] - at[1], zz = eye[2] - at[2];
            let l = Math.hypot(zx, zy, zz); zx /= l; zy /= l; zz /= l;
            let xx = up[1] * zz - up[2] * zy, xy = up[2] * zx - up[0] * zz, xz = up[0] * zy - up[1] * zx;
            l = Math.hypot(xx, xy, xz); xx /= l; xy /= l; xz /= l;
            const yx = zy * xz - zz * xy, yy = zz * xx - zx * xz, yz = zx * xy - zy * xx;
            return new F32([xx, yx, zx, 0, xy, yy, zy, 0, xz, yz, zz, 0,
                -(xx * eye[0] + xy * eye[1] + xz * eye[2]), -(yx * eye[0] + yy * eye[1] + yz * eye[2]), -(zx * eye[0] + zy * eye[1] + zz * eye[2]), 1]);
        },
        mul(a, b) {
            const o = new F32(16);
            for (let i = 0; i < 4; i++) for (let j = 0; j < 4; j++) {
                let s = 0; for (let k = 0; k < 4; k++) s += a[k * 4 + j] * b[i * 4 + k];
                o[i * 4 + j] = s;
            }
            return o;
        },
    };

    // ---------- shaders ----------
    const NOISE = `
    vec3 mod289(vec3 x){return x-floor(x*(1./289.))*289.;}
    vec4 mod289(vec4 x){return x-floor(x*(1./289.))*289.;}
    vec4 permute(vec4 x){return mod289(((x*34.)+1.)*x);}
    vec4 taylorInvSqrt(vec4 r){return 1.79284291400159-.85373472095314*r;}
    float snoise(vec3 v){
      const vec2 C=vec2(1./6.,1./3.);const vec4 D=vec4(0.,.5,1.,2.);
      vec3 i=floor(v+dot(v,C.yyy));vec3 x0=v-i+dot(i,C.xxx);
      vec3 g=step(x0.yzx,x0.xyz);vec3 l=1.-g;vec3 i1=min(g.xyz,l.zxy);vec3 i2=max(g.xyz,l.zxy);
      vec3 x1=x0-i1+C.xxx;vec3 x2=x0-i2+C.yyy;vec3 x3=x0-D.yyy;i=mod289(i);
      vec4 p=permute(permute(permute(i.z+vec4(0.,i1.z,i2.z,1.))+i.y+vec4(0.,i1.y,i2.y,1.))+i.x+vec4(0.,i1.x,i2.x,1.));
      float n_=.142857142857;vec3 ns=n_*D.wyz-D.xzx;vec4 j=p-49.*floor(p*ns.z*ns.z);
      vec4 x_=floor(j*ns.z);vec4 y_=floor(j-7.*x_);vec4 x=x_*ns.x+ns.yyyy;vec4 y=y_*ns.x+ns.yyyy;vec4 h=1.-abs(x)-abs(y);
      vec4 b0=vec4(x.xy,y.xy);vec4 b1=vec4(x.zw,y.zw);vec4 s0=floor(b0)*2.+1.;vec4 s1=floor(b1)*2.+1.;vec4 sh=-step(h,vec4(0.));
      vec4 a0=b0.xzyw+s0.xzyw*sh.xxyy;vec4 a1=b1.xzyw+s1.xzyw*sh.zzww;
      vec3 p0=vec3(a0.xy,h.x);vec3 p1=vec3(a0.zw,h.y);vec3 p2=vec3(a1.xy,h.z);vec3 p3=vec3(a1.zw,h.w);
      vec4 norm=taylorInvSqrt(vec4(dot(p0,p0),dot(p1,p1),dot(p2,p2),dot(p3,p3)));p0*=norm.x;p1*=norm.y;p2*=norm.z;p3*=norm.w;
      vec4 m=max(.6-vec4(dot(x0,x0),dot(x1,x1),dot(x2,x2),dot(x3,x3)),0.);m=m*m;
      return 42.*dot(m*m,vec4(dot(p0,x0),dot(p1,x1),dot(p2,x2),dot(p3,x3)));}
    vec3 curl(vec3 p){
      const float e=.1;
      vec3 dx=vec3(e,0,0),dy=vec3(0,e,0),dz=vec3(0,0,e);
      float x=snoise(p+dy+vec3(31.))-snoise(p-dy+vec3(31.))-(snoise(p+dz+vec3(57.))-snoise(p-dz+vec3(57.)));
      float y=snoise(p+dz)-snoise(p-dz)-(snoise(p+dx+vec3(57.))-snoise(p-dx+vec3(57.)));
      float z=snoise(p+dx+vec3(31.))-snoise(p-dx+vec3(31.))-(snoise(p+dy)-snoise(p-dy));
      return vec3(x,y,z)/(2.*e);}
    `;

    const SRC = {
        quadVS: `#version 300 es
        layout(location=0) in vec2 a_p; out vec2 v_uv;
        void main(){ v_uv=a_p*.5+.5; gl_Position=vec4(a_p,0.,1.); }`,

        // Domain-warped silk: three warps of fbm, lit along its gradient.
        bgFS: `#version 300 es
        precision highp float; in vec2 v_uv; out vec4 o;
        uniform float u_time; uniform vec2 u_res; uniform vec3 u_c0,u_c1,u_c2; uniform float u_energy,u_warp,u_scale,u_sheen,u_glow;
        ${NOISE}
        float fbm(vec3 p){ float a=.5,s=0.; for(int i=0;i<4;i++){ s+=a*snoise(p); p*=2.03; a*=.5;} return s; }
        void main(){
          vec2 p=(v_uv-.5)*vec2(u_res.x/u_res.y,1.)*1.25*u_scale;
          float t=u_time*.05;
          vec2 q=vec2(fbm(vec3(p,t)),fbm(vec3(p+5.2,t)));
          vec2 r=vec2(fbm(vec3(p+3.*u_warp*q+vec2(1.7,9.2),t*1.3)),fbm(vec3(p+3.*u_warp*q+vec2(8.3,2.8),t*1.3)));
          float f=fbm(vec3(p+2.5*u_warp*r,t*.7));
          vec3 col=mix(u_c0,u_c1,smoothstep(-.7,.9,f)*.8);
          col=mix(col,u_c2,smoothstep(.45,1.2,length(r))*.35*u_glow*u_energy);
          float sheen=pow(max(0.,1.-abs(f-.15)*3.),8.)*.22*u_sheen*u_energy;
          col+=u_c2*sheen;
          o=vec4(col,1.);
        }`,

        // Instanced sprite: soft glow, disc, ring arc, or lit sphere.
        spriteVS: `#version 300 es
        layout(location=0) in vec2 a_corner;
        layout(location=1) in vec4 a_posSize;   // xyz, size (world units)
        layout(location=2) in vec4 a_col;       // rgb, intensity
        layout(location=3) in vec4 a_extra;     // shape, arc(0..1), core, unused
        uniform mat4 u_vp; uniform mat4 u_view; uniform float u_ortho;
        out vec2 v_uv; out vec4 v_col; out vec4 v_extra;
        void main(){
          v_uv=a_corner; v_col=a_col; v_extra=a_extra;
          vec3 c=a_posSize.xyz; float s=a_posSize.w;
          vec2 k=vec2(a_corner.x*(a_extra.w==0.?1.:a_extra.w),a_corner.y);  // w squashes x: a coin mid-flip
          vec3 right=u_ortho>.5?vec3(1,0,0):vec3(u_view[0][0],u_view[1][0],u_view[2][0]);
          vec3 up=u_ortho>.5?vec3(0,1,0):vec3(u_view[0][1],u_view[1][1],u_view[2][1]);
          gl_Position=u_vp*vec4(c+(right*k.x+up*k.y)*s,1.);
        }`,
        spriteFS: `#version 300 es
        precision highp float; in vec2 v_uv; in vec4 v_col; in vec4 v_extra; out vec4 o;
        void main(){
          float r=length(v_uv); int shape=int(v_extra.x+.5); vec3 c=v_col.rgb; float k=v_col.a;
          if(shape==0){ // glow: hot core, long falloff
            float g=exp(-r*r*5.)+.35*exp(-r*r*40.)*v_extra.z; if(r>1.) discard; o=vec4(c*g*k,0.); return; }
          if(shape==1){ // disc with soft rim and a glow skirt
            float edge=1.-smoothstep(.62,.66,r); float skirt=exp(-pow(max(r-.6,0.)*7.,2.))*(1.-edge)*.6;
            if(r>1.) discard; o=vec4(c*(edge*(1.+v_extra.z*(1.-r))+skirt)*k,0.); return; }
          if(shape==2){ // ring arc, clockwise from 12 o'clock
            float a=atan(v_uv.x,v_uv.y)/6.2831853; a=a<0.?a+1.:a;
            float w=v_extra.z; float band=1.-smoothstep(w*.5-.02,w*.5,abs(r-(1.-w*.5-.04)));
            float on=step(a,v_extra.y); float track=.10;
            o=vec4(c*band*(on+track*(1.-on))*k,0.); if(r>1.) discard; return; }
          // shape 3: lit sphere with rim light and atmosphere
          if(r>1.) discard;
          float inside=1.-smoothstep(.70,.72,r);
          vec2 p=v_uv/.71; float z=sqrt(max(0.,1.-dot(p,p)));
          vec3 n=vec3(p,z); float l=max(0.,dot(n,normalize(vec3(-.5,.6,.65))));
          float rim=pow(1.-z,3.);
          vec3 body=c*(.18+1.1*l)+c*rim*1.5;
          float atm=exp(-pow(max(r-.7,0.)*9.,2.))*(1.-inside);
          o=vec4((body*inside+c*atm*.9)*k,0.);
        }`,

        // Instanced thick line segment, expanded in screen space.
        segVS: `#version 300 es
        layout(location=0) in vec2 a_corner;    // x: 0..1 along, y: -1..1 across
        layout(location=1) in vec4 a_p0;        // xyz, width px
        layout(location=2) in vec4 a_p1;        // xyz, unused
        layout(location=3) in vec4 a_col;
        uniform mat4 u_vp; uniform vec2 u_res;
        out vec4 v_col; out float v_across;
        void main(){
          vec4 c0=u_vp*vec4(a_p0.xyz,1.), c1=u_vp*vec4(a_p1.xyz,1.);
          vec2 s0=c0.xy/c0.w, s1=c1.xy/c1.w;
          vec2 d=normalize((s1-s0)*u_res+1e-6); vec2 n=vec2(-d.y,d.x);
          vec4 c=mix(c0,c1,a_corner.x);
          c.xy+=n*a_corner.y*a_p0.w/u_res*c.w;
          v_col=a_col; v_across=a_corner.y; gl_Position=c;
        }`,
        segFS: `#version 300 es
        precision highp float; in vec4 v_col; in float v_across; out vec4 o;
        void main(){ float g=exp(-v_across*v_across*3.); o=vec4(v_col.rgb*g*v_col.a,0.); }`,

        // Instanced box: base at y=0, lambert + rim + emissive cap, depth fog.
        boxVS: `#version 300 es
        layout(location=0) in vec3 a_p; layout(location=1) in vec3 a_n;
        layout(location=2) in vec4 a_pos;   // x, z, height, rotY
        layout(location=3) in vec4 a_col;   // rgb, emissive
        layout(location=4) in vec2 a_size;  // width, depth
        uniform mat4 u_vp; uniform vec3 u_eye;
        out vec3 v_n; out vec3 v_w; out vec4 v_col; out float v_top; out float v_h;
        void main(){
          float c=cos(a_pos.w), s=sin(a_pos.w);
          vec3 p=vec3(a_p.x*a_size.x, (a_p.y+.5)*a_pos.z, a_p.z*a_size.y);
          vec3 q=vec3(c*p.x+s*p.z, p.y, -s*p.x+c*p.z);
          vec3 n=vec3(c*a_n.x+s*a_n.z, a_n.y, -s*a_n.x+c*a_n.z);
          v_w=q+vec3(a_pos.x,0.,a_pos.y); v_n=n; v_col=a_col; v_top=step(.5,a_n.y); v_h=a_p.y+.5;
          gl_Position=u_vp*vec4(v_w,1.);
        }`,
        boxFS: `#version 300 es
        precision highp float; in vec3 v_n; in vec3 v_w; in vec4 v_col; in float v_top; in float v_h; out vec4 o;
        uniform vec3 u_eye; uniform vec3 u_fog;
        void main(){
          vec3 n=normalize(v_n); vec3 v=normalize(u_eye-v_w);
          float l=max(0.,dot(n,normalize(vec3(-.4,.9,.3))))*.8+.2;
          float rim=pow(1.-max(0.,dot(n,v)),2.5);
          vec3 c=v_col.rgb*(l*.55+v_h*.35)+v_col.rgb*rim*.6;
          c+=v_col.rgb*v_top*v_col.a*1.6;
          float d=length(u_eye-v_w); c=mix(c,u_fog,smoothstep(16.,60.,d)*.8);
          o=vec4(c,1.);
        }`,

        // GPU particles: each moves from a_from to a_to through a curl-noise
        // field, staggered by its own random so the swarm arrives in waves.
        partVS: `#version 300 es
        layout(location=0) in vec3 a_from; layout(location=1) in vec3 a_to; layout(location=2) in vec4 a_r;
        uniform mat4 u_vp; uniform float u_k; uniform float u_time; uniform float u_size; uniform float u_turb;
        uniform vec3 u_c0; uniform vec3 u_c1; uniform float u_scale;
        out vec3 v_col; out float v_a;
        ${NOISE}
        void main(){
          float k=clamp((u_k-a_r.x*.35)/.65,0.,1.);
          float e=k<.5?4.*k*k*k:1.-pow(-2.*k+2.,3.)/2.;
          vec3 p=mix(a_from,a_to,e);
          float free=1.-e;
          p+=curl(p*.0035+vec3(0.,0.,u_time*.08+a_r.y))*u_turb*(free*free+.012);
          gl_Position=u_vp*vec4(p,1.);
          gl_PointSize=u_size*(.6+a_r.z*.9)*u_scale*(1.+free*1.2);
          v_col=mix(u_c0,u_c1,a_r.w*a_r.w); v_a=.85+.15*e;
        }`,
        partFS: `#version 300 es
        precision highp float; in vec3 v_col; in float v_a; out vec4 o;
        void main(){ vec2 d=gl_PointCoord*2.-1.; float r=dot(d,d); if(r>1.) discard; o=vec4(v_col*exp(-r*3.)*v_a,0.); }`,

        // Bloom: bright-pass on the first step, then box-filtered mips.
        downFS: `#version 300 es
        precision highp float; in vec2 v_uv; out vec4 o; uniform sampler2D u_tex; uniform vec2 u_texel; uniform float u_first;
        void main(){
          vec3 c=texture(u_tex,v_uv+u_texel*vec2(-1,-1)).rgb+texture(u_tex,v_uv+u_texel*vec2(1,-1)).rgb
                +texture(u_tex,v_uv+u_texel*vec2(-1,1)).rgb+texture(u_tex,v_uv+u_texel*vec2(1,1)).rgb;
          c*=.25;
          if(u_first>.5){ float b=max(c.r,max(c.g,c.b)); c*=smoothstep(.35,1.1,b); }
          o=vec4(c,1.);
        }`,
        upFS: `#version 300 es
        precision highp float; in vec2 v_uv; out vec4 o; uniform sampler2D u_tex; uniform vec2 u_texel;
        void main(){
          vec3 c=texture(u_tex,v_uv).rgb*4.;
          c+=(texture(u_tex,v_uv+vec2(u_texel.x,0)).rgb+texture(u_tex,v_uv-vec2(u_texel.x,0)).rgb+texture(u_tex,v_uv+vec2(0,u_texel.y)).rgb+texture(u_tex,v_uv-vec2(0,u_texel.y)).rgb)*2.;
          c+=texture(u_tex,v_uv+u_texel).rgb+texture(u_tex,v_uv-u_texel).rgb+texture(u_tex,v_uv+vec2(u_texel.x,-u_texel.y)).rgb+texture(u_tex,v_uv+vec2(-u_texel.x,u_texel.y)).rgb;
          o=vec4(c/16.,1.);
        }`,
        compFS: `#version 300 es
        precision highp float; in vec2 v_uv; out vec4 o;
        uniform sampler2D u_scene, u_bloom, u_text; uniform float u_bloomK, u_time, u_fade, u_aberr;
        uniform vec2 u_res;
        vec3 aces(vec3 x){ return clamp((x*(2.51*x+.03))/(x*(2.43*x+.59)+.14),0.,1.); }
        // Per channel, a bright pink or gold clips every channel and reads as white;
        // scaling by the brightest channel keeps its hue. A little of the per-channel
        // curve stays so hot cores still bloom toward white.
        vec3 tone(vec3 x){ float m=max(max(x.r,x.g),x.b); vec3 h=m>1e-4?x*(aces(vec3(m)).r/m):x; return mix(aces(x),h,.8); }
        float hash(vec2 p){ return fract(sin(dot(p,vec2(12.9898,78.233)))*43758.5453); }
        void main(){
          vec2 d=(v_uv-.5); float r2=dot(d,d);
          vec2 off=d*r2*u_aberr;
          vec3 c=vec3(texture(u_scene,v_uv+off).r, texture(u_scene,v_uv).g, texture(u_scene,v_uv-off).b);
          c+=texture(u_bloom,v_uv).rgb*u_bloomK;
          c=tone(c*1.05);
          c*=1.-r2*.55;                                   // vignette
          c+=(hash(v_uv*u_res+fract(u_time*7.))-.5)*.035;  // grain, which also kills banding
          vec4 t=texture(u_text,vec2(v_uv.x,1.-v_uv.y));
          c=c*(1.-t.a)+t.rgb;
          o=vec4(c*u_fade,1.);
        }`,
    };

    // ---------- GL plumbing ----------
    function compile(gl, vs, fs) {
        const mk = (type, src) => {
            const s = gl.createShader(type); gl.shaderSource(s, src); gl.compileShader(s);
            if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(s) + '\n' + src.split('\n').map((l, i) => (i + 1) + ': ' + l).join('\n'));
            return s;
        };
        const p = gl.createProgram();
        gl.attachShader(p, mk(gl.VERTEX_SHADER, vs)); gl.attachShader(p, mk(gl.FRAGMENT_SHADER, fs));
        gl.linkProgram(p);
        if (!gl.getProgramParameter(p, gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(p));
        const u = {};
        const n = gl.getProgramParameter(p, gl.ACTIVE_UNIFORMS);
        for (let i = 0; i < n; i++) { const info = gl.getActiveUniform(p, i); u[info.name] = gl.getUniformLocation(p, info.name); }
        return { p, u };
    }

    class Renderer {
        constructor(canvas) {
            this.canvas = canvas;
            const gl = canvas.getContext('webgl2', { antialias: false, alpha: false, preserveDrawingBuffer: true, powerPreference: 'high-performance' });
            if (!gl) throw new Error('WebGL2 is not available in this browser.');
            this.gl = gl;
            this.hdr = !!gl.getExtension('EXT_color_buffer_float');
            gl.getExtension('OES_texture_float_linear');
            this.prog = {
                bg: compile(gl, SRC.quadVS, SRC.bgFS),
                sprite: compile(gl, SRC.spriteVS, SRC.spriteFS),
                seg: compile(gl, SRC.segVS, SRC.segFS),
                box: compile(gl, SRC.boxVS, SRC.boxFS),
                part: compile(gl, SRC.partVS, SRC.partFS),
                down: compile(gl, SRC.quadVS, SRC.downFS),
                up: compile(gl, SRC.quadVS, SRC.upFS),
                comp: compile(gl, SRC.quadVS, SRC.compFS),
            };
            this._geometry();
            this.text = document.createElement('canvas');
            this.g = this.text.getContext('2d');
            this.textTex = gl.createTexture();
            this.resize(canvas.width, canvas.height);
        }

        _geometry() {
            const gl = this.gl;
            const buf = (data) => { const b = gl.createBuffer(); gl.bindBuffer(gl.ARRAY_BUFFER, b); gl.bufferData(gl.ARRAY_BUFFER, data, gl.STATIC_DRAW); return b; };
            this.quad = gl.createVertexArray(); gl.bindVertexArray(this.quad);
            buf(new F32([-1, -1, 1, -1, -1, 1, 1, 1])); gl.enableVertexAttribArray(0); gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);
            this.cornerBuf = buf(new F32([-1, -1, 1, -1, -1, 1, 1, 1]));
            this.segCornerBuf = buf(new F32([0, -1, 1, -1, 0, 1, 1, 1]));
            // Unit cube centred on the origin, 36 verts with normals.
            const v = [], f = [[0, 1, 0], [0, -1, 0], [1, 0, 0], [-1, 0, 0], [0, 0, 1], [0, 0, -1]];
            for (const n of f) {
                const [a, b] = n[0] ? [[0, 1, 0], [0, 0, 1]] : n[1] ? [[1, 0, 0], [0, 0, 1]] : [[1, 0, 0], [0, 1, 0]];
                const corner = (s, t) => [0, 1, 2].map(i => n[i] * .5 + a[i] * s * .5 + b[i] * t * .5);
                for (const [s, t] of [[-1, -1], [1, -1], [1, 1], [-1, -1], [1, 1], [-1, 1]]) v.push(...corner(s, t), ...n);
            }
            this.cubeBuf = buf(new F32(v));
        }

        // A reusable instanced batch. `layout` lists [location, components].
        batch(kind, capacity) {
            const gl = this.gl;
            const layouts = {
                sprite: { base: [this.cornerBuf, 0, 2], inst: [[1, 4], [2, 4], [3, 4]], verts: 4, mode: gl.TRIANGLE_STRIP },
                seg: { base: [this.segCornerBuf, 0, 2], inst: [[1, 4], [2, 4], [3, 4]], verts: 4, mode: gl.TRIANGLE_STRIP },
                box: { base: [this.cubeBuf, 0, 3, 1], inst: [[2, 4], [3, 4], [4, 2]], verts: 36, mode: gl.TRIANGLES },
            }[kind];
            const stride = layouts.inst.reduce((s, [, n]) => s + n, 0);
            const vao = gl.createVertexArray(); gl.bindVertexArray(vao);
            gl.bindBuffer(gl.ARRAY_BUFFER, layouts.base[0]);
            if (kind === 'box') {
                gl.enableVertexAttribArray(0); gl.vertexAttribPointer(0, 3, gl.FLOAT, false, 24, 0);
                gl.enableVertexAttribArray(1); gl.vertexAttribPointer(1, 3, gl.FLOAT, false, 24, 12);
            } else {
                gl.enableVertexAttribArray(0); gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);
            }
            const ibuf = gl.createBuffer(); gl.bindBuffer(gl.ARRAY_BUFFER, ibuf);
            gl.bufferData(gl.ARRAY_BUFFER, capacity * stride * 4, gl.DYNAMIC_DRAW);
            let off = 0;
            for (const [loc, n] of layouts.inst) {
                gl.enableVertexAttribArray(loc); gl.vertexAttribPointer(loc, n, gl.FLOAT, false, stride * 4, off * 4); gl.vertexAttribDivisor(loc, 1); off += n;
            }
            gl.bindVertexArray(null);
            const data = new F32(capacity * stride);
            return { kind, vao, ibuf, data, stride, count: 0, capacity, layout: layouts,
                reset() { this.count = 0; },
                push(...vals) { if (this.count >= capacity) return; data.set(vals, this.count * stride); this.count++; } };
        }

        // Particles: from/to/random packed once; only uniforms change per frame.
        particles(from, to) {
            const gl = this.gl, n = from.length / 3;
            const vao = gl.createVertexArray(); gl.bindVertexArray(vao);
            const r = new F32(n * 4); for (let i = 0; i < r.length; i++) r[i] = M.hash(i * 1.37 + 0.5);
            for (const [loc, arr, k] of [[0, from, 3], [1, to, 3], [2, r, 4]]) {
                const b = gl.createBuffer(); gl.bindBuffer(gl.ARRAY_BUFFER, b); gl.bufferData(gl.ARRAY_BUFFER, arr, gl.STATIC_DRAW);
                gl.enableVertexAttribArray(loc); gl.vertexAttribPointer(loc, k, gl.FLOAT, false, 0, 0);
            }
            gl.bindVertexArray(null);
            return { vao, n };
        }

        resize(w, h) {
            const gl = this.gl;
            this.W = w; this.H = h; this.canvas.width = w; this.canvas.height = h;
            this.text.width = w; this.text.height = h;
            const fmt = this.hdr ? [gl.RGBA16F, gl.RGBA, gl.HALF_FLOAT] : [gl.RGBA8, gl.RGBA, gl.UNSIGNED_BYTE];
            const tex = (tw, th) => {
                const t = gl.createTexture(); gl.bindTexture(gl.TEXTURE_2D, t);
                gl.texImage2D(gl.TEXTURE_2D, 0, fmt[0], tw, th, 0, fmt[1], fmt[2], null);
                for (const [k, v] of [[gl.TEXTURE_MIN_FILTER, gl.LINEAR], [gl.TEXTURE_MAG_FILTER, gl.LINEAR], [gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE], [gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE]]) gl.texParameteri(gl.TEXTURE_2D, k, v);
                const fb = gl.createFramebuffer(); gl.bindFramebuffer(gl.FRAMEBUFFER, fb);
                gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, t, 0);
                return { t, fb, w: tw, h: th };
            };
            // Multisampled scene target, resolved into a plain texture.
            this.msaa = gl.createFramebuffer(); gl.bindFramebuffer(gl.FRAMEBUFFER, this.msaa);
            const samples = Math.min(4, gl.getParameter(gl.MAX_SAMPLES));
            const rbC = gl.createRenderbuffer(); gl.bindRenderbuffer(gl.RENDERBUFFER, rbC);
            gl.renderbufferStorageMultisample(gl.RENDERBUFFER, samples, fmt[0], w, h);
            gl.framebufferRenderbuffer(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.RENDERBUFFER, rbC);
            const rbD = gl.createRenderbuffer(); gl.bindRenderbuffer(gl.RENDERBUFFER, rbD);
            gl.renderbufferStorageMultisample(gl.RENDERBUFFER, samples, gl.DEPTH_COMPONENT24, w, h);
            gl.framebufferRenderbuffer(gl.FRAMEBUFFER, gl.DEPTH_ATTACHMENT, gl.RENDERBUFFER, rbD);
            this.scene = tex(w, h);
            this.mips = [];
            let mw = w, mh = h;
            for (let i = 0; i < 6; i++) { mw = Math.max(1, mw >> 1); mh = Math.max(1, mh >> 1); this.mips.push(tex(mw, mh)); }
            gl.bindFramebuffer(gl.FRAMEBUFFER, null);
        }

        // ---- per-frame API used by slides ----
        begin(bg) {
            const gl = this.gl;
            gl.bindFramebuffer(gl.FRAMEBUFFER, this.msaa);
            gl.viewport(0, 0, this.W, this.H);
            gl.clearColor(0, 0, 0, 1); gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
            gl.disable(gl.DEPTH_TEST); gl.disable(gl.BLEND);
            const P = this.prog.bg; gl.useProgram(P.p);
            gl.uniform1f(P.u.u_time, bg.time); gl.uniform2f(P.u.u_res, this.W, this.H);
            gl.uniform3fv(P.u.u_c0, bg.c0); gl.uniform3fv(P.u.u_c1, bg.c1); gl.uniform3fv(P.u.u_c2, bg.c2);
            gl.uniform1f(P.u.u_energy, bg.energy ?? 1);
            gl.uniform1f(P.u.u_warp, bg.warp ?? 1); gl.uniform1f(P.u.u_scale, bg.scale ?? 1);
            gl.uniform1f(P.u.u_sheen, bg.sheen ?? 1); gl.uniform1f(P.u.u_glow, bg.glow ?? 1);
            gl.bindVertexArray(this.quad); gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
            this.g.setTransform(1, 0, 0, 1, 0, 0);
            this.g.clearRect(0, 0, this.W, this.H);
        }

        camera2D(ox = 0, oy = 0) {
            const vp = mat4.ortho(this.W, this.H);
            vp[12] += 2 * ox / this.W; vp[13] -= 2 * oy / this.H;
            return { vp, view: new F32(16), ortho: 1 };
        }
        camera3D(eye, at, fov = 0.8, up) {
            const view = mat4.lookAt(eye, at, up);
            return { vp: mat4.mul(mat4.perspective(fov, this.W / this.H, 0.1, 200), view), view, eye, ortho: 0 };
        }
        // World → pixel, for pinning a 2D label to a 3D mark.
        project(cam, p) {
            const m = cam.vp, x = p[0], y = p[1], z = p[2];
            const cx = m[0] * x + m[4] * y + m[8] * z + m[12], cy = m[1] * x + m[5] * y + m[9] * z + m[13], cw = m[3] * x + m[7] * y + m[11] * z + m[15];
            return [(cx / cw * .5 + .5) * this.W, (1 - (cy / cw * .5 + .5)) * this.H, cw];
        }

        draw(batch, cam, { additive = true, depth = false } = {}) {
            if (!batch.count) return;
            const gl = this.gl;
            gl.bindBuffer(gl.ARRAY_BUFFER, batch.ibuf);
            gl.bufferSubData(gl.ARRAY_BUFFER, 0, batch.data, 0, batch.count * batch.stride);
            const P = this.prog[batch.kind]; gl.useProgram(P.p);
            gl.uniformMatrix4fv(P.u.u_vp, false, cam.vp);
            if (P.u.u_view) gl.uniformMatrix4fv(P.u.u_view, false, cam.view);
            if (P.u.u_ortho) gl.uniform1f(P.u.u_ortho, cam.ortho);
            if (P.u.u_res) gl.uniform2f(P.u.u_res, this.W, this.H);
            if (P.u.u_eye) gl.uniform3fv(P.u.u_eye, cam.eye ?? [0, 0, 10]);
            if (P.u.u_fog) gl.uniform3fv(P.u.u_fog, batch.fog ?? [0.05, 0.03, 0.1]);
            if (depth) { gl.enable(gl.DEPTH_TEST); gl.depthMask(true); } else gl.disable(gl.DEPTH_TEST);
            if (additive) { gl.enable(gl.BLEND); gl.blendFunc(gl.ONE, gl.ONE); } else gl.disable(gl.BLEND);
            gl.bindVertexArray(batch.vao);
            gl.drawArraysInstanced(batch.layout.mode, 0, batch.layout.verts, batch.count);
            gl.disable(gl.BLEND); gl.disable(gl.DEPTH_TEST);
        }

        drawParticles(ps, cam, u) {
            const gl = this.gl, P = this.prog.part; gl.useProgram(P.p);
            gl.uniformMatrix4fv(P.u.u_vp, false, cam.vp);
            gl.uniform1f(P.u.u_k, u.k); gl.uniform1f(P.u.u_time, u.time); gl.uniform1f(P.u.u_size, u.size ?? 3);
            gl.uniform1f(P.u.u_turb, u.turb ?? 200); gl.uniform1f(P.u.u_scale, this.W / 1080);
            gl.uniform3fv(P.u.u_c0, u.c0); gl.uniform3fv(P.u.u_c1, u.c1);
            gl.enable(gl.BLEND); gl.blendFunc(gl.ONE, gl.ONE);
            gl.bindVertexArray(ps.vao); gl.drawArrays(gl.POINTS, 0, ps.n);
            gl.disable(gl.BLEND);
        }

        end({ bloom = 1.0, time = 0, fade = 1, aberr = 0.012 } = {}) {
            const gl = this.gl, W = this.W, H = this.H;
            gl.bindFramebuffer(gl.READ_FRAMEBUFFER, this.msaa);
            gl.bindFramebuffer(gl.DRAW_FRAMEBUFFER, this.scene.fb);
            gl.blitFramebuffer(0, 0, W, H, 0, 0, W, H, gl.COLOR_BUFFER_BIT, gl.NEAREST);
            gl.bindVertexArray(this.quad);
            // Down the chain…
            const D = this.prog.down; gl.useProgram(D.p);
            let src = this.scene;
            this.mips.forEach((m, i) => {
                gl.bindFramebuffer(gl.FRAMEBUFFER, m.fb); gl.viewport(0, 0, m.w, m.h);
                gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D, src.t);
                gl.uniform1i(D.u.u_tex, 0); gl.uniform2f(D.u.u_texel, 1 / src.w, 1 / src.h); gl.uniform1f(D.u.u_first, i === 0 ? 1 : 0);
                gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4); src = m;
            });
            // …and back up, adding each level into the one above.
            const U = this.prog.up; gl.useProgram(U.p);
            gl.enable(gl.BLEND); gl.blendFunc(gl.ONE, gl.ONE);
            for (let i = this.mips.length - 1; i > 0; i--) {
                const s = this.mips[i], d = this.mips[i - 1];
                gl.bindFramebuffer(gl.FRAMEBUFFER, d.fb); gl.viewport(0, 0, d.w, d.h);
                gl.bindTexture(gl.TEXTURE_2D, s.t); gl.uniform1i(U.u.u_tex, 0); gl.uniform2f(U.u.u_texel, 1 / s.w, 1 / s.h);
                gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
            }
            gl.disable(gl.BLEND);
            // Text canvas → texture.
            gl.activeTexture(gl.TEXTURE2); gl.bindTexture(gl.TEXTURE_2D, this.textTex);
            gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, true);
            gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, this.text);
            gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, false);
            gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
            gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
            // Composite to the screen.
            gl.bindFramebuffer(gl.FRAMEBUFFER, null); gl.viewport(0, 0, W, H);
            const C = this.prog.comp; gl.useProgram(C.p);
            gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D, this.scene.t);
            gl.activeTexture(gl.TEXTURE1); gl.bindTexture(gl.TEXTURE_2D, this.mips[0].t);
            gl.uniform1i(C.u.u_scene, 0); gl.uniform1i(C.u.u_bloom, 1); gl.uniform1i(C.u.u_text, 2);
            gl.uniform1f(C.u.u_bloomK, bloom); gl.uniform1f(C.u.u_time, time); gl.uniform1f(C.u.u_fade, fade);
            gl.uniform1f(C.u.u_aberr, aberr); gl.uniform2f(C.u.u_res, W, H);
            gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
            gl.activeTexture(gl.TEXTURE0);
        }
    }

    return { Renderer, M, mat4 };
})();
