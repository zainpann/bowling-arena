/* Rendering: HDR scene pass, planar floor reflection, bloom and quality levels. */
(function () {
  const BS = globalThis.BS, T = globalThis.THREE;

  const QUALITY = {
    low:    { ratio: 1,    reflect: 0,    bloom: false, shadow: 0,    samples: 0, particles: 0.4 },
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
      this.shared = { uMirror: { value: null }, uRes: { value: new T.Vector2(1, 1) }, uReflect: { value: 0 } };

      this.quad = new T.Mesh(new T.PlaneGeometry(2, 2));
      this.quad.frustumCulled = false;
      this.quadScene = new T.Scene(); this.quadScene.add(this.quad);
      this.quadCam = new T.OrthographicCamera(-1, 1, 1, -1, 0, 1);
      const px = () => ({ value: new T.Vector2() }), tex = () => ({ value: null });
      this.mBright = pass('uniform sampler2D t; uniform float k; void main(){ vec3 c = min(texture2D(t, vUv).rgb, vec3(12.)); float l = max(c.r, max(c.g, c.b)); gl_FragColor = vec4(c * smoothstep(k, k + .6, l), 1.); }', { t: tex(), k: { value: 1.25 } });
      this.mDown = pass('uniform sampler2D t; uniform vec2 px; void main(){ vec3 c = texture2D(t, vUv).rgb * 4.; c += texture2D(t, vUv + px).rgb + texture2D(t, vUv - px).rgb + texture2D(t, vUv + vec2(px.x, -px.y)).rgb + texture2D(t, vUv + vec2(-px.x, px.y)).rgb; gl_FragColor = vec4(c / 8., 1.); }', { t: tex(), px: px() });
      this.mUp = pass('uniform sampler2D t; uniform vec2 px; void main(){ vec3 c = texture2D(t, vUv + vec2(-2.*px.x, 0.)).rgb + texture2D(t, vUv + vec2(2.*px.x, 0.)).rgb + texture2D(t, vUv + vec2(0., 2.*px.y)).rgb + texture2D(t, vUv - vec2(0., 2.*px.y)).rgb; c += 2.*(texture2D(t, vUv + px).rgb + texture2D(t, vUv - px).rgb + texture2D(t, vUv + vec2(px.x, -px.y)).rgb + texture2D(t, vUv + vec2(-px.x, px.y)).rgb); gl_FragColor = vec4(c / 12., 1.); }', { t: tex(), px: px() }, { blending: T.AdditiveBlending, transparent: true });
      this.mFinal = pass('uniform sampler2D t; uniform sampler2D b; uniform float s; void main(){ vec3 c = texture2D(t, vUv).rgb + texture2D(b, vUv).rgb * s; vec2 d = vUv - .5; c *= 1. - dot(d, d) * .55; gl_FragColor = vec4(c, 1.); \n#include <tonemapping_fragment>\n#include <colorspace_fragment>\n }', { t: tex(), b: tex(), s: { value: 0.15 } }, { toneMapped: true });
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
       scene flipped vertically in screen space, so sampling needs only a flipped y. */
    reflective(mat, strength, blur) {
      mat.onBeforeCompile = (s) => {
        Object.assign(s.uniforms, this.shared, { uStrength: { value: strength }, uBlur: { value: blur } });
        s.fragmentShader = s.fragmentShader
          .replace('#include <common>', '#include <common>\nuniform sampler2D uMirror; uniform vec2 uRes; uniform float uReflect, uStrength, uBlur;')
          .replace('#include <emissivemap_fragment>', `#include <emissivemap_fragment>
            if (uReflect > .5) {
              vec2 ruv = gl_FragCoord.xy / uRes; ruv.y = 1. - ruv.y;
              vec3 rc = vec3(0.);
              for (int i = -2; i <= 2; i++) rc += textureLod(uMirror, ruv + vec2(0., float(i) * uBlur * .006), uBlur).rgb;
              float ndv = clamp(dot(normalize(vViewPosition), normal), 0., 1.);
              totalEmissiveRadiance += min(rc / 5., vec3(4.)) * uStrength * (.12 + .88 * pow(1. - ndv, 3.));
            }`);
      };
      return mat;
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
        const was = this.hidden.map((o) => o.visible);
        this.hidden.forEach((o) => (o.visible = false));
        const auto = r.shadowMap.autoUpdate; r.shadowMap.autoUpdate = false;
        r.setRenderTarget(this.rtMirror); r.clear(); r.render(scene, m);
        r.shadowMap.autoUpdate = auto;
        this.hidden.forEach((o, i) => (o.visible = was[i]));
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
