import { useEffect, useRef, type MutableRefObject, type RefObject } from 'react'
import type { FxTier } from '../motion/effectsCanvas'

/**
 * Shared, mutable display state written by EnergyBlade and read by the WebGL
 * loop each frame (no React re-render per frame).
 */
export interface BladeRuntime {
  /** Smoothed blade length 0..1. */
  fill: number
  /** Retract fade 1..0. */
  fade: number
  /** Ignite flash 0..1. */
  flash: number
  /** Bleed progress 0..1 (0 = base colour, 1 = fully red). */
  bleed: number
  /** Base colour RGB (blue / amber / orange / off), never red. */
  base: readonly [number, number, number]
  /** True while the low-battery red state is wanted. */
  redGoal: boolean
  /** Set on any state change so reduced-motion renders on demand only. */
  dirty: boolean
}

interface BladeCanvasProps {
  runtime: MutableRefObject<BladeRuntime>
  reducedMotion: boolean
  tier: FxTier
  /** True while the CSS fallback is showing (loop paused, context kept). */
  hidden: boolean
  onUnavailable: () => void
  onLost: () => void
  onRestored: () => void
  /** The blade anchor element (position/size reference) in the stage. */
  anchorRef: RefObject<HTMLDivElement | null>
}

const VERTEX_SHADER = 'attribute vec2 a;void main(){gl_Position=vec4(a,0.,1.);}'

// Ported from design/energy-blade-mockup.html with the same maths and
// constants. Changes are limited to: transparent premultiplied output (the
// mockup background is dropped), haze/streaming tier toggles, ignite flash,
// retract fade, and the cracked-core layer gated to a completed bleed.
const FRAGMENT_SHADER = `precision highp float;
uniform vec2 R;uniform float T,L,U,B;uniform vec3 C;
uniform float UHZ,UST,FLS,FADE,CR;
uniform vec3 O;uniform vec3 E;
float h(vec2 p){return fract(sin(dot(p,vec2(127.1,311.7)))*43758.5453);}
float n(vec2 p){vec2 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);
return mix(mix(h(i),h(i+vec2(1,0)),f.x),mix(h(i+vec2(0,1)),h(i+vec2(1,1)),f.x),f.y);}
void main(){
 vec2 p=(gl_FragCoord.xy-O.xy)/O.z;
 float pxL=(-O.x)/O.z,pxR=(R.x-O.x)/O.z;
 float pyB=(-O.y)/O.z,pyT=(R.y-O.y)/O.z;
 float win=smoothstep(0.,1.,clamp((p.x-pxL-E.x)/E.y,0.,1.))
  *smoothstep(0.,1.,clamp((pxR-p.x-E.x)/E.y,0.,1.))
  *smoothstep(0.,1.,clamp((p.y-pyB-E.x)/E.z,0.,1.))
  *smoothstep(0.,1.,clamp((pyT-p.y-E.x)/E.z,0.,1.));
 float Lc=max(L,.0001);
 float y0=-.27,top=y0+Lc*.7;
 vec2 a=vec2(0.,y0),b=vec2(0.,top);
 vec2 pa=p-a,ba=b-a;
 float t=clamp(dot(pa,ba)/dot(ba,ba),0.,1.);
 float d=length(pa-ba*t);
 float wob=n(vec2(p.y*30.-T*5.,T*2.));
 float w=.013*(1.+U*.5*(wob-.5)*2.);
 float beat=U*.35*pow(sin(T*5.5)*.5+.5,3.);
 float fl=1.+.05*n(vec2(T*9.,1.))+beat;
 float core=smoothstep(w,w*.3,d);
 float g=exp(-d*46.)*1.1+exp(-d*14.)*.55+exp(-d*5.)*.2;
 float hz=n(vec2(p.x*9.,p.y*6.-T*.6))*.6+n(vec2(p.x*20.+3.,p.y*12.-T*1.1))*.4;
 float haze=exp(-d*7.)*hz*.35*step(y0,p.y)*smoothstep(top+.12,top-.1,p.y)*UHZ;
 float st=pow(max(0.,sin(p.y*38.-T*9.)),6.)*exp(-d*60.)*.35*UST;
 float tt=clamp((p.y-y0)/(top-y0),0.,1.);
 float vein=n(vec2(p.x*70.,p.y*5.-T*.35));
 float fr=B*1.2+.16*(vein-.5)*B;
 float mk=(1.-smoothstep(fr-.06,fr+.06,tt))*smoothstep(0.,.04,B);
 vec3 RED=vec3(1.,.07,.05);
 vec3 Cb=mix(C,RED,mk);
 vec3 Cm=mix(C,RED,smoothstep(0.,.25,B));
 vec3 Cf=mix(C,RED,smoothstep(.75,1.,B));
 vec3 Cwide=mix(C,RED,clamp(B,0.,1.));
 vec3 Cg=mix(Cb,Cwide,smoothstep(.025,.16,d));
 float edge=exp(-pow((tt-fr)*13.,2.))*smoothstep(0.,.06,B)*(1.-smoothstep(.8,1.,B))*step(y0,p.y);
 vec3 col=Cg*(g*fl*1.7+st)+Cwide*haze+vec3(1.)*core*2.2+Cb*smoothstep(w*2.2,w*.6,d)*.9;
 col+=vec3(1.,.55,.45)*edge*(exp(-d*30.)*.9+core*.8);
 col*=step(.0,p.y-y0+.01)*.0+1.;
 float inB=step(y0,p.y);
 col*=mix(1.,1.,inB);
 // cracked core: zero unless the bleed is complete (CR = 1)
 float cs=tt*11.;
 float ci=floor(cs),cf=fract(cs);
 float ja=h(vec2(ci,7.))-.5,jb=h(vec2(ci+1.,7.))-.5;
 float cx=mix(ja,jb,cf)*w*2.8;
 float crackLine=1.-smoothstep(0.,w*.16+.0006,abs(p.x-cx));
 float crackMask=step(y0,p.y)*smoothstep(0.,.05,tt)*smoothstep(1.,.95,tt)*CR;
 col+=vec3(1.,.86,.82)*crackLine*crackMask*1.35;
 // ignite flash around the emitter
 vec2 flp=p-vec2(0.,y0);
 float fls=exp(-(flp.x*flp.x*22.+flp.y*flp.y*22.))*FLS;
 col+=mix(C,vec3(1.),.65)*fls*1.4;
 col*=FADE*win;
 // hilt
 float hy0=y0-.21,hx=.024;
 float yy=(p.y-hy0)/(y0-hy0);
 float rr=hx*(1.+.18*(1.-smoothstep(0.,.12,yy))+.05*step(.62,yy)*step(yy,.74)+.25*smoothstep(.84,1.,yy));
 if(yy>0.&&yy<1.&&abs(p.x)<rr){
  float nx=p.x/rr;
  float v=.28+.22*(.5-.5*nx)+exp(-pow((nx+.45)*4.,2.))*.95+exp(-pow((nx-.5)*7.,2.))*.35-smoothstep(.7,1.,abs(nx))*.6;
  v*=mix(.55,1.,smoothstep(.05,.12,nx));
  v*=.92+.16*n(vec2(p.x*500.,p.y*6.));
  vec3 chrome=vec3(.80,.82,.86)*max(v,.04);
  chrome+=Cm*L*pow(max(0.,1.-abs(nx-.4)*2.),2.)*smoothstep(.3,1.,yy)*.5;
  vec3 blk=vec3(.03)+vec3(.25)*exp(-pow((nx+.4)*5.,2.));
  float ringA=step(.12,yy)*step(yy,.24);
  float ringB=step(.74,yy)*step(yy,.84);
  float alt=step(.5,fract((yy-.12)/.12*3.));
  float altB=step(.5,fract((yy-.74)/.10*3.));
  float isBlk=clamp(step(yy,.12)+step(.62,yy)*step(yy,.74)+ringA*alt+ringB*altB,0.,1.);
  vec3 m=mix(chrome,blk,isBlk);
  float seam=(1.-smoothstep(0.,.006,abs(yy-.12)))+(1.-smoothstep(0.,.006,abs(yy-.24)))+(1.-smoothstep(0.,.006,abs(yy-.62)))+(1.-smoothstep(0.,.006,abs(yy-.74)))+(1.-smoothstep(0.,.006,abs(yy-.84)));
  m*=1.-clamp(seam,0.,1.)*.85;
  float vent=step(yy,.1)*(1.-smoothstep(.2,.3,length(fract(vec2(p.x*180.,p.y*180.))-.5)));
  m*=1.-vent*.8;
  float sl=step(abs(sin(nx*4.5+.3)),.06)*step(.9,yy)*step(yy,.985);
  m*=1.-sl*.9;
  float bd=length(vec2((nx-.2)*rr,(yy-.68)*.21));
  m=mix(m,vec3(.75,.77,.82)*max(v,.3),1.-smoothstep(.0095,.0105,bd));
  m=mix(m,vec3(.95,.12,.08)*(.6+.6*L),1.-smoothstep(.0065,.0075,bd));
  m=mix(m,vec3(.02),1.-smoothstep(.002,.0028,bd));
  m+=Cm*smoothstep(.8,1.,yy)*.45*L+Cm*smoothstep(.96,.99,yy)*2.2;
  col=m;
 }
 // contact + floor cast light
 vec2 fp=p-vec2(0.,hy0-.01);
 col+=Cf*exp(-(fp.x*fp.x*14.+fp.y*fp.y*420.))*.7*L*FADE*win;
 col+=Cf*exp(-(p.x*p.x*3.+pow(p.y-(y0-.05),2.)*2.))*.05*L*FADE*win;
 col=1.-exp(-col*1.25);
 col=pow(max(col,vec3(0.)),vec3(.9));
 float alpha=max(col.r,max(col.g,col.b));
 gl_FragColor=vec4(col,alpha);
}`

interface Uniforms {
  R: WebGLUniformLocation | null
  T: WebGLUniformLocation | null
  L: WebGLUniformLocation | null
  U: WebGLUniformLocation | null
  B: WebGLUniformLocation | null
  C: WebGLUniformLocation | null
  UHZ: WebGLUniformLocation | null
  UST: WebGLUniformLocation | null
  FLS: WebGLUniformLocation | null
  FADE: WebGLUniformLocation | null
  CR: WebGLUniformLocation | null
  O: WebGLUniformLocation | null
  E: WebGLUniformLocation | null
}

interface Renderer {
  gl: WebGLRenderingContext
  program: WebGLProgram
  buffer: WebGLBuffer
  uniforms: Uniforms
}

const MAX_DPR = 2

function compile(gl: WebGLRenderingContext, type: number, source: string): WebGLShader | null {
  const shader = gl.createShader(type)
  if (!shader) return null
  gl.shaderSource(shader, source)
  gl.compileShader(shader)
  if (!gl.getShaderParameter(shader, gl.COMPILE_STATUS)) {
    gl.deleteShader(shader)
    return null
  }
  return shader
}

function createRenderer(gl: WebGLRenderingContext): Renderer | null {
  const vs = compile(gl, gl.VERTEX_SHADER, VERTEX_SHADER)
  const fs = compile(gl, gl.FRAGMENT_SHADER, FRAGMENT_SHADER)
  if (!vs || !fs) {
    if (vs) gl.deleteShader(vs)
    if (fs) gl.deleteShader(fs)
    return null
  }
  const program = gl.createProgram()
  if (!program) {
    gl.deleteShader(vs)
    gl.deleteShader(fs)
    return null
  }
  gl.attachShader(program, vs)
  gl.attachShader(program, fs)
  gl.linkProgram(program)
  gl.deleteShader(vs)
  gl.deleteShader(fs)
  if (!gl.getProgramParameter(program, gl.LINK_STATUS)) {
    gl.deleteProgram(program)
    return null
  }

  const buffer = gl.createBuffer()
  if (!buffer) {
    gl.deleteProgram(program)
    return null
  }
  gl.bindBuffer(gl.ARRAY_BUFFER, buffer)
  gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 1, -1, -1, 1, 1, 1]), gl.STATIC_DRAW)
  const loc = gl.getAttribLocation(program, 'a')
  if (loc < 0) {
    gl.deleteBuffer(buffer)
    gl.deleteProgram(program)
    return null
  }
  gl.enableVertexAttribArray(loc)
  gl.vertexAttribPointer(loc, 2, gl.FLOAT, false, 0, 0)

  const uniforms: Uniforms = {
    R: gl.getUniformLocation(program, 'R'),
    T: gl.getUniformLocation(program, 'T'),
    L: gl.getUniformLocation(program, 'L'),
    U: gl.getUniformLocation(program, 'U'),
    B: gl.getUniformLocation(program, 'B'),
    C: gl.getUniformLocation(program, 'C'),
    UHZ: gl.getUniformLocation(program, 'UHZ'),
    UST: gl.getUniformLocation(program, 'UST'),
    FLS: gl.getUniformLocation(program, 'FLS'),
    FADE: gl.getUniformLocation(program, 'FADE'),
    CR: gl.getUniformLocation(program, 'CR'),
    O: gl.getUniformLocation(program, 'O'),
    E: gl.getUniformLocation(program, 'E')
  }

  gl.disable(gl.BLEND)
  gl.clearColor(0, 0, 0, 0)
  return { gl, program, buffer, uniforms }
}

/**
 * One small WebGL canvas for the energy blade. Draws only while the Bay is
 * mounted, visible and the window is not hidden; pauses while the CSS fallback
 * is active, and renders on demand under reduced motion.
 */
export function BladeCanvas({
  runtime,
  reducedMotion,
  tier,
  hidden,
  onUnavailable,
  onLost,
  onRestored,
  anchorRef
}: BladeCanvasProps) {
  const canvasRef = useRef<HTMLCanvasElement>(null)
  const callbacksRef = useRef({ onUnavailable, onLost, onRestored })
  const propsRef = useRef({ reducedMotion, tier, hidden })
  const syncRef = useRef<(() => void) | null>(null)

  callbacksRef.current = { onUnavailable, onLost, onRestored }
  propsRef.current = { reducedMotion, tier, hidden }

  useEffect(() => {
    runtime.current.dirty = true
    syncRef.current?.()
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [reducedMotion, tier, hidden])

  useEffect(() => {
    const canvas = canvasRef.current
    if (!canvas) return

    let renderer: Renderer | null = null
    let raf = 0
    let last = 0
    let elapsed = 0
    let visible = true

    // Virtual mockup-canvas mapping: keeps the blade/hilt at the same pixel
    // size and position while the real canvas fills the left stage backdrop.
    let originX = 0
    let originY = 0
    let scale = 1
    let edgeInset = 0.006
    let edgeFadeX = 0.095
    let edgeFadeY = 0.05
    let maxFill = 1

    const getContext = (): WebGLRenderingContext | null => {
      try {
        return canvas.getContext('webgl', {
          alpha: true,
          premultipliedAlpha: true,
          antialias: false,
          depth: false,
          stencil: false,
          preserveDrawingBuffer: false,
          powerPreference: 'high-performance'
        })
      } catch {
        return null
      }
    }

    const resize = (): void => {
      const rect = canvas.getBoundingClientRect()
      if (rect.width <= 0 || rect.height <= 0) return
      const dpr = Math.min(window.devicePixelRatio || 1, MAX_DPR)
      const w = Math.max(1, Math.round(rect.width * dpr))
      const h = Math.max(1, Math.round(rect.height * dpr))
      if (canvas.width !== w || canvas.height !== h) {
        canvas.width = w
        canvas.height = h
      }
      runtime.current.dirty = true

      const anchor = anchorRef.current
      if (!anchor) return
      const ar = anchor.getBoundingClientRect()
      if (ar.height <= 0) return

      const sx = canvas.width / rect.width
      const sy = canvas.height / rect.height
      // Wrapper height is --blade-max + 92px hilt; virtual canvas height is
      // --blade-max / 0.7 (the shader's max blade length at L = 1).
      const virtualH = Math.max(1, (ar.height - 92) / 0.7)
      const axisX = ar.left + ar.width / 2
      const virtualCenterY = ar.bottom - 0.48 * virtualH

      originX = (axisX - rect.left) * sx
      originY = (rect.bottom - virtualCenterY) * sy
      scale = virtualH * sy

      const pyT = (canvas.height - originY) / scale
      const pyB = -originY / scale
      const leftMargin = originX / scale
      const topMargin = pyT - 0.43
      const bottomMargin = -0.48 - pyB

      edgeInset = 0.006
      edgeFadeX = Math.min(0.095, Math.max(0.02, leftMargin - edgeInset - 0.008))
      edgeFadeY = Math.min(
        0.05,
        Math.max(0.012, Math.min(topMargin, bottomMargin) - edgeInset - 0.008)
      )
      // Keep the tip inside the canvas/top bar with a small clear margin.
      maxFill = Math.min(1, Math.max(0, (pyT - edgeInset - 0.006 - -0.27) / 0.7))
    }

    const init = (): boolean => {
      const gl = getContext()
      if (!gl) return false
      const next = createRenderer(gl)
      if (!next) return false
      renderer = next
      resize()
      return true
    }

    const draw = (reduce: boolean, time: number, quality: boolean): void => {
      if (!renderer) return
      const { gl, program, uniforms } = renderer
      const r = runtime.current
      const redFull = r.redGoal && r.bleed >= 0.999
      gl.viewport(0, 0, canvas.width, canvas.height)
      gl.clear(gl.COLOR_BUFFER_BIT)
      gl.useProgram(program)
      gl.bindBuffer(gl.ARRAY_BUFFER, renderer.buffer)
      gl.uniform2f(uniforms.R, canvas.width, canvas.height)
      gl.uniform1f(uniforms.T, reduce ? 0 : time)
      gl.uniform1f(uniforms.L, Math.min(r.fill, maxFill))
      gl.uniform1f(uniforms.U, reduce ? 0 : Math.max(redFull ? 1 : 0, r.bleed))
      gl.uniform1f(uniforms.B, r.bleed)
      gl.uniform3f(uniforms.C, r.base[0], r.base[1], r.base[2])
      gl.uniform1f(uniforms.UHZ, reduce || !quality ? 0 : 1)
      gl.uniform1f(uniforms.UST, reduce || !quality ? 0 : 1)
      gl.uniform1f(uniforms.FLS, r.flash)
      gl.uniform1f(uniforms.FADE, r.fade)
      gl.uniform1f(uniforms.CR, redFull ? 1 : 0)
      gl.uniform3f(uniforms.O, originX, originY, scale)
      gl.uniform3f(uniforms.E, edgeInset, edgeFadeX, edgeFadeY)
      gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4)
    }

    const canRun = (): boolean =>
      renderer !== null &&
      !propsRef.current.hidden &&
      !document.hidden &&
      visible &&
      canvas.isConnected

    const tick = (now: number): void => {
      raf = 0
      if (!canRun()) {
        last = 0
        return
      }
      const dt = last ? Math.min(0.1, (now - last) / 1000) : 0
      last = now
      const { reducedMotion: reduce, tier: qualityTier } = propsRef.current
      if (!reduce) elapsed += dt

      const shouldDraw = !reduce || runtime.current.dirty
      if (shouldDraw) {
        draw(reduce, elapsed, qualityTier >= 1)
        runtime.current.dirty = false
      }
      raf = requestAnimationFrame(tick)
    }

    const sync = (): void => {
      if (canRun()) {
        if (!raf) {
          last = 0
          raf = requestAnimationFrame(tick)
        }
      } else if (raf) {
        cancelAnimationFrame(raf)
        raf = 0
        last = 0
      }
    }
    syncRef.current = sync

    if (!init()) {
      callbacksRef.current.onUnavailable()
      return
    }

    const onLostEvent = (event: Event): void => {
      event.preventDefault()
      renderer = null
      sync()
      callbacksRef.current.onLost()
    }

    const onRestoredEvent = (): void => {
      if (init()) {
        runtime.current.dirty = true
        callbacksRef.current.onRestored()
        sync()
      }
    }

    const onVisibility = (): void => sync()
    canvas.addEventListener('webglcontextlost', onLostEvent)
    canvas.addEventListener('webglcontextrestored', onRestoredEvent)
    document.addEventListener('visibilitychange', onVisibility)

    const observer = new ResizeObserver(() => {
      resize()
      runtime.current.dirty = true
    })
    observer.observe(canvas)

    let intersection: IntersectionObserver | null = null
    if (typeof IntersectionObserver !== 'undefined') {
      intersection = new IntersectionObserver(
        (entries) => {
          const entry = entries[0]
          visible = entry ? entry.isIntersecting : true
          sync()
        },
        { threshold: 0.01 }
      )
      intersection.observe(canvas)
    }

    sync()

    return () => {
      syncRef.current = null
      cancelAnimationFrame(raf)
      canvas.removeEventListener('webglcontextlost', onLostEvent)
      canvas.removeEventListener('webglcontextrestored', onRestoredEvent)
      document.removeEventListener('visibilitychange', onVisibility)
      observer.disconnect()
      intersection?.disconnect()
      if (renderer) {
        renderer.gl.deleteBuffer(renderer.buffer)
        renderer.gl.deleteProgram(renderer.program)
        renderer = null
      }
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  return (
    <canvas
      ref={canvasRef}
      className="blade-canvas"
      data-hidden={hidden ? 'true' : 'false'}
      aria-hidden="true"
    />
  )
}
