/* Rendering: HDR scene pass, planar floor reflection, bloom and quality levels. */
(function () {
  const BS = globalThis.BS, T = globalThis.THREE;

  const QUALITY = {
    low:    { ratio: 0.9,  reflect: 0,    bloom: false, shadow: 0,    samples: 0, particles: 0.4 },
    medium: { ratio: 1.25, reflect: 0.4,  bloom: true,  shadow: 1024, samples: 2, particles: 0.7 },
    high:   { ratio: 1.75, reflect: 0.6,  bloom: true,  shadow: 2048, samples: 4, particles: 1 }
  };

  const VS = 'varying vec2 vUv; void main(){ vUv = uv; gl_Position = vec4(position.xy, 0., 1.); }';
  const pass = (fs, uniforms, extra) => new T.ShaderMaterial({ vertexShader: VS, fragmentShader: 'varying vec2 vUv;' + fs, uniforms, depthTest: false, depthWrite: false, toneMapped: false, ...extra });

  class RenderPipeline {
    constructor(canvas) {
      this.renderer = new T.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' });
      const r = this.renderer;
      r.toneMapping = T.ACESFilmicToneMapping;
      r.shadowMap.type = T.PCFSoftShadowMap;
      r.info.autoReset = false;
      const gl = r.getContext(), info = gl.getExtension('WEBGL_debug_renderer_info');
      this.integrated = /intel|uhd|iris|radeon\(tm\) graphics|swiftshader|basic render/i.test(info ? gl.getParameter(info.UNMASKED_RENDERER_WEBGL) : '');
      this.scale = 1; this.slow = 0; this.fast = 0;
      this.mirrorCam = new T.PerspectiveCamera();
      this.hidden = [];                                   /* floor meshes left out of the reflection */
      this.unmirrored = [];                               /* small or distant parts nobody misses in it */
      this.shared = { uMirror: { value: null }, uRes: { value: new T.Vector2(1, 1) }, uReflect: { value: 0 } };

      this.quad = new T.Mesh(new T.PlaneGeometry(2, 2));
      this.quad.frustumCulled = false;
      this.quadScene = new T.Scene(); this.quadScene.add(this.quad);
      this.quadCam = new T.OrthographicCamera(-1, 1, 1, -1, 0, 1);
      const px = () => ({ value: new T.Vector2() }), tex = () => ({ value: null });
      this.mBright = pass('uniform sampler2D t; uniform float k; void main(){ vec3 c = min(texture2D(t, vUv).rgb, vec3(12.)); float l = max(c.r, max(c.g, c.b)); gl_FragColor = vec4(c * smoothstep(k, k + .6, l), 1.); }', { t: tex(), k: { value: 1.25 } });
      this.mDown = pass('uniform sampler2D t; uniform vec2 px; void main(){ vec3 c = texture2D(t, vUv).rgb * 4.; c += texture2D(t, vUv + px).rgb + texture2D(t, vUv - px).rgb + texture2D(t, vUv + vec2(px.x, -px.y)).rgb + texture2D(t, vUv + vec2(-px.x, px.y)).rgb; gl_FragColor = vec4(c / 8., 1.); }', { t: tex(), px: px() });
      this.mUp = pass('uniform sampler2D t; uniform vec2 px; void main(){ vec3 c = texture2D(t, vUv + vec2(-2.*px.x, 0.)).rgb + texture2D(t, vUv + vec2(2.*px.x, 0.)).rgb + texture2D(t, vUv + vec2(0., 2.*px.y)).rgb + texture2D(t, vUv - vec2(0., 2.*px.y)).rgb; c += 2.*(texture2D(t, vUv + px).rgb + texture2D(t, vUv - px).rgb + texture2D(t, vUv + vec2(px.x, -px.y)).rgb + texture2D(t, vUv + vec2(-px.x, px.y)).rgb); gl_FragColor = vec4(c / 12., 1.); }', { t: tex(), px: px() }, { blending: T.AdditiveBlending, transparent: true });
      this.mFinal = pass('uniform sampler2D t; uniform sampler2D b; uniform float s; void main(){ vec3 c = texture2D(t, vUv).rgb + texture2D(b, vUv).rgb * s; vec2 d = vUv - .5; c *= 1. - dot(d, d) * .5; gl_FragColor = vec4(c, 1.); \n#include <tonemapping_fragment>\n#include <colorspace_fragment>\n gl_FragColor.rgb += (fract(52.9829189 * fract(dot(gl_FragCoord.xy, vec2(.06711056, .00583715)))) - .5) / 255.; }', { t: tex(), b: tex(), s: { value: 0.11 } }, { toneMapped: true });
      this.targets = [];
      this.setQuality('high');
    }

    setQuality(name) {
      this.quality = QUALITY[name]; this.name = name; this.scale = 1;
      this.renderer.shadowMap.enabled = this.quality.shadow > 0;
      this.renderer.shadowMap.needsUpdate = true;
      this.resize();
    }

    resize() {
      const w = Math.max(1, innerWidth), h = Math.max(1, innerHeight), q = this.quality;
      this.w = w; this.h = h;
      const ratio = Math.max(0.5, Math.min(devicePixelRatio || 1, q.ratio) * this.scale);
      this.renderer.setPixelRatio(ratio);
      this.renderer.setSize(w, h, false);
      this.targets.forEach((t) => t.dispose()); this.targets = [];
      const W = Math.floor(w * ratio), H = Math.floor(h * ratio);
      const rt = (a, b, o = {}) => { const t = new T.WebGLRenderTarget(Math.max(2, Math.floor(a)), Math.max(2, Math.floor(b)), { type: T.HalfFloatType, depthBuffer: false, ...o }); this.targets.push(t); return t; };
      this.rtScene = this.rtMirror = null; this.mips = [];
      if (q.bloom) {
        this.rtScene = rt(W, H, { depthBuffer: true, samples: q.samples });
        for (let i = 1; i <= 5; i++) this.mips.push(rt(W >> i, H >> i));
      }
      if (q.reflect) this.rtMirror = rt(W * q.reflect, H * q.reflect, { depthBuffer: true, generateMipmaps: true, minFilter: T.LinearMipmapLinearFilter });
      this.shared.uMirror.value = this.rtMirror ? this.rtMirror.texture : null;
      this.shared.uRes.value.set(W, H);
      this.shared.uReflect.value = this.rtMirror ? 1 : 0;
    }

    /* Trades resolution for frame rate when a device can't keep up. */
    adapt(ms) {
      if (ms > 200) return;
      this.slow = ms > 24 ? this.slow + 1 : Math.max(0, this.slow - 2);
      this.fast = ms < 14 ? this.fast + 1 : 0;
      if (this.slow > 45 && this.scale > 0.55) { this.scale -= 0.15; this.slow = 0; this.resize(); }
      else if (this.fast > 900 && this.scale < 1) { this.scale = Math.min(1, this.scale + 0.15); this.fast = 0; this.resize(); }
    }

    /* Makes a standard material pick up the mirror image. The mirrored camera produces the
       scene flipped vertically in screen space, so sampling needs only a flipped y.
       With wood = { light, dark, pine, board, lane } the surface is also built from real strips:
       every board gets its own tone and its own piece of grain, filtered so it never shimmers. */
    reflective(mat, strength, blur, wood) {
      const c = (h) => ({ value: new T.Color(h) });
      const own = { uStrength: { value: strength }, uBlur: { value: blur } };
      if (wood) Object.assign(own, { uGrain: { value: BS.Tex.grain() }, uLight: c(wood.light), uDark: c(wood.dark), uPine: c(wood.pine || wood.light), uBoard: { value: wood.board }, uLane: { value: wood.lane ? 1 : 0 } });
      mat.customProgramCacheKey = () => (wood ? 'wood' : 'mirror');
      mat.onBeforeCompile = (s) => {
        Object.assign(s.uniforms, this.shared, own);
        s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vW;')
          .replace('#include <project_vertex>', `#include <project_vertex>
            vec4 wp4 = vec4(transformed, 1.);
            #ifdef USE_INSTANCING
              wp4 = instanceMatrix * wp4;
            #endif
            vW = (modelMatrix * wp4).xyz;`);
        s.fragmentShader = s.fragmentShader
          .replace('#include <common>', `#include <common>
            uniform sampler2D uMirror; uniform vec2 uRes; uniform float uReflect, uStrength, uBlur; varying vec3 vW;
            float gGloss = .5;
            ${wood ? `uniform sampler2D uGrain; uniform vec3 uLight, uDark, uPine; uniform float uBoard, uLane;
            float wh(vec2 p){ vec3 q = fract(vec3(p.xyx) * .1031); q += dot(q, q.yzx + 33.33); return fract((q.x + q.y) * q.z); }` : ''}`)
          .replace('#include <map_fragment>', wood ? `
            {
              float px = fwidth(vW.x), pz = fwidth(vW.z);
              float x = vW.x - uLane * ${BS.LANE_PITCH.toFixed(3)} * floor(vW.x / ${BS.LANE_PITCH.toFixed(3)} + .5) + ${BS.DIM.laneHalf.toFixed(5)};
              float lane = floor(vW.x / ${BS.LANE_PITCH.toFixed(3)} + .5) * uLane;
              float b = x / uBoard, id = floor(b) + lane * 57., f = fract(b), aa = px / uBoard;
              float along = vW.z / 2.7 + wh(vec2(id, 3.)) * 5., seg = floor(along), fz = fract(along);
              vec2 r = vec2(wh(vec2(id, seg)), wh(vec2(seg + 19., id + 7.)));
              vec2 k = vec2(3.1, .42);
              vec4 g = textureGrad(uGrain, vec2(f * uBoard, vW.z) * k + r * 9.7, dFdx(vW.xz) * k, dFdy(vW.xz) * k);
              /* Hard maple where the ball lands and at the pins, softer yellow pine between, joined with a staggered splice. */
              float splice = mod(id, 2.) * .32, pine = uLane * smoothstep(.01, -.01, vW.z + 4.62 + splice) * smoothstep(-.01, .01, vW.z + 17.35 + splice);
              vec3 tone = mix(uDark, mix(uLight, uPine, pine), .28 + .72 * g.r);
              float far = smoothstep(1.4, .35, aa);
              tone *= 1. + far * ((r.x - .5) * .30 + (r.y - .5) * .10 * vec3(1., 0., -1.));
              tone *= 1. - .35 * g.b;
              float seam = (1. - smoothstep(0., max(.035, aa), min(f, 1. - f))) * min(1., .055 / aa);
              float joint = (1. - smoothstep(0., max(.0009, pz) , min(fz, 1. - fz) * 2.7)) * min(1., .0011 / max(pz, .0001));
              tone *= 1. - .42 * max(seam, joint);
              diffuseColor.rgb *= tone; gGloss = g.g * (1. - .6 * seam);
            }` : '#include <map_fragment>')
          .replace('#include <roughnessmap_fragment>', `#include <roughnessmap_fragment>
            ${wood ? 'roughnessFactor *= 1.25 - .5 * gGloss;' : ''}`)
          .replace('#include <emissivemap_fragment>', `#include <emissivemap_fragment>
            if (uReflect > .5) {
              vec2 ruv = gl_FragCoord.xy / uRes; ruv.y = 1. - ruv.y; ruv.x += (gGloss - .5) * .0035;
              vec3 rc = vec3(0.);
              for (int i = -1; i <= 1; i++) rc += textureLod(uMirror, ruv + vec2(0., float(i) * uBlur * .008), uBlur).rgb;
              float ndv = clamp(dot(normalize(vViewPosition), normal), 0., 1.), fr = uStrength * (.10 + .90 * pow(1. - ndv, 3.));
              diffuseColor.rgb *= 1. - .55 * min(1., fr);
              totalEmissiveRadiance += min(rc / 3., vec3(3.)) * fr * (.8 + .4 * gGloss);
            }`);
      };
      return mat;
    }

    /* Starts every shader at once so the driver can build them side by side, rather than one by
       one as objects are first drawn. Uses the same settings as drawing into a texture. */
    precompile(scene) {
      const r = this.renderer, tone = r.toneMapping, rt = this.tiny || (this.tiny = new T.WebGLRenderTarget(4, 4, { type: T.HalfFloatType }));
      r.toneMapping = T.NoToneMapping; r.setRenderTarget(rt); r.compile(scene, this.mirrorCam); r.setRenderTarget(null); r.toneMapping = tone;
      if (!this.rtScene) r.compile(scene, this.mirrorCam);
    }

    draw(mat, target) { this.quad.material = mat; this.renderer.setRenderTarget(target); this.renderer.render(this.quadScene, this.quadCam); }

    render(scene, cam) {
      const r = this.renderer;
      r.info.reset();
      if (this.rtMirror) {
        const m = this.mirrorCam, flip = RenderPipeline.FLIP;
        cam.updateMatrixWorld();
        m.matrixAutoUpdate = false; m.matrixWorldAutoUpdate = false;
        m.matrixWorld.copy(flip).multiply(cam.matrixWorld).multiply(flip);
        m.matrixWorldInverse.copy(m.matrixWorld).invert();
        m.projectionMatrix.copy(cam.projectionMatrix); m.projectionMatrixInverse.copy(cam.projectionMatrixInverse);
        const skip = this.hidden.concat(this.unmirrored), was = skip.map((o) => o.visible);
        skip.forEach((o) => (o.visible = false));
        const auto = r.shadowMap.autoUpdate; r.shadowMap.autoUpdate = false;
        r.setRenderTarget(this.rtMirror); r.clear(); r.render(scene, m);
        r.shadowMap.autoUpdate = auto;
        skip.forEach((o, i) => (o.visible = was[i]));
      }
      if (!this.rtScene) { r.setRenderTarget(null); r.render(scene, cam); return; }
      r.setRenderTarget(this.rtScene); r.clear(); r.render(scene, cam);
      const auto = r.autoClear; r.autoClear = false;
      this.mBright.uniforms.t.value = this.rtScene.texture; this.draw(this.mBright, this.mips[0]);
      for (let i = 1; i < this.mips.length; i++) {
        const s = this.mips[i - 1]; this.mDown.uniforms.t.value = s.texture; this.mDown.uniforms.px.value.set(1 / s.width, 1 / s.height); this.draw(this.mDown, this.mips[i]);
      }
      for (let i = this.mips.length - 1; i > 0; i--) {
        const s = this.mips[i]; this.mUp.uniforms.t.value = s.texture; this.mUp.uniforms.px.value.set(0.5 / s.width, 0.5 / s.height); this.draw(this.mUp, this.mips[i - 1]);
      }
      this.mFinal.uniforms.t.value = this.rtScene.texture; this.mFinal.uniforms.b.value = this.mips[0].texture;
      this.draw(this.mFinal, null);
      r.autoClear = auto;
    }
  }
  RenderPipeline.FLIP = new T.Matrix4().makeScale(1, -1, 1);
  BS.RenderPipeline = RenderPipeline;
})();
