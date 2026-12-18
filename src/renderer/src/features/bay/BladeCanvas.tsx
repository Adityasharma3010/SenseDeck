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
  /** Failing-ignition emission envelope 0..1 (1 outside 1-9% failing state). */
  burst: number
  /** True while charge is 1-9% (failing ignition: no idle redraws, no cracks). */
  failing: boolean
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
// constants. Rendering-only changes: transparent premultiplied output, a
// radial/elliptical falloff around the blade+hilt (zero before every canvas
// edge), haze/streaming tier toggles, ignite flash, retract fade, a split
// between a low-resolution glow pass and a full-resolution sharp box
// (PASS / SB / SF), a crisper full-red core, position-based bleed colour and a
// cracked-core layer gated to a completed bleed (CR = 1).
const FRAGMENT_SHADER = `precision highp float;
uniform vec2 R;uniform float T,L,U,B;uniform vec3 C;
uniform float UHZ,UST,FLS,FADE,CR,BURST;
uniform vec3 O;uniform vec4 ER;uniform vec4 SB;uniform float SF;uniform float PASS;
float h(vec2 p){return fract(sin(dot(p,vec2(127.1,311.7)))*43758.5453);}
float n(vec2 p){vec2 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);
return mix(mix(h(i),h(i+vec2(1,0)),f.x),mix(h(i+vec2(0,1)),h(i+vec2(1,1)),f.x),f.y);}
void main(){
 vec2 p=(gl_FragCoord.xy-O.xy)/O.z;
 float nxr=p.x>=0.?p.x/ER.x:-p.x/ER.y;
 float nyr=p.y>0.43?(p.y-0.43)/ER.z:(p.y<-.48?(-.48-p.y)/ER.w:0.);
 float win=1.-smoothstep(.30,1.,length(vec2(nxr,nyr)));
 // Hard zero on the outer pixel rows/cols of the canvas, independent of
 // float rounding, so no term can ever touch a canvas edge.
 float edgePx=min(min(gl_FragCoord.x,R.x-gl_FragCoord.x),min(gl_FragCoord.y,R.y-gl_FragCoord.y));
 float fall=win*smoothstep(.5,2.5,edgePx);
 float wX=smoothstep(SB.x,SB.x+SF,p.x)*(1.-smoothstep(SB.y-SF,SB.y,p.x));
 float wY=smoothstep(SB.z,SB.z+SF,p.y)*(1.-smoothstep(SB.w-SF,SB.w,p.y));
 float smask=wX*wY;
 float pmix=PASS>.5?smask:1.-smask;
 float Lc=max(L,.0001);
 float y0=-.27,top=y0+Lc*.7;
 // Fade blade emission to zero as the blade length reaches 0 (hilt stays).
 float onFill=smoothstep(0.,.006,L);
 // Smooth blend across the hilt top (blade base) so haze/edge/cracks have no step.
 float baseBlend=smoothstep(y0-.085,y0+.045,p.y);
 vec2 a=vec2(0.,y0),b=vec2(0.,top);
 vec2 pa=p-a,ba=b-a;
 float t=clamp(dot(pa,ba)/dot(ba,ba),0.,1.);
 float d=length(pa-ba*t);
 float wob=n(vec2(p.y*30.-T*5.,T*2.));
 float w=.013*(1.+U*.25*(wob-.5)*2.);
 float beat=U*.35*pow(sin(T*5.5)*.5+.5,3.);
 float fl=1.+.05*n(vec2(T*9.,1.))+beat;
 float core=smoothstep(w,w*.55,d);
 float g=exp(-d*46.)*1.1+exp(-d*14.)*.55+exp(-d*5.)*.2;
 float hz=n(vec2(p.x*9.,p.y*6.-T*.6))*.6+n(vec2(p.x*20.+3.,p.y*12.-T*1.1))*.4;
 float haze=exp(-d*7.)*hz*.35*baseBlend*smoothstep(top+.12,top-.1,p.y)*UHZ;
 float st=pow(max(0.,sin(p.y*38.-T*9.)),6.)*exp(-d*60.)*.35*UST;
 float tt=clamp((p.y-y0)/(top-y0),0.,1.);
 // Bleed front measured along the blade axis only: the colour at every
 // pixel is the blade's colour at the nearest axis point (blue above the
 // front, red below, smooth blend at the front). No global red term.
 float vein=n(vec2(0.,p.y*5.-T*.35));
 float fr=B*1.2+.16*(vein-.5)*B;
 float on=smoothstep(0.,.04,B);
 // Signed distance along the blade from the bleed front (p units). The
 // blade core/shell/edge use a tight front; the halo glow blends over ~0.15
 // shader units so red fades into the base colour with no horizontal edge.
 float bl=(tt-fr)*.7*Lc;
 float fullRed=smoothstep(.86,1.,B);
 float mkT=mix((1.-smoothstep(-.012,.012,bl))*on,1.,fullRed);
 float mkS=mix((1.-smoothstep(-.075,.075,bl))*on,1.,fullRed);
 float mk0=mix((1.-smoothstep(-.012,.012,-fr*.7*Lc))*on,1.,fullRed);
 vec3 RED=vec3(1.,.07,.05);
 vec3 Ctight=mix(C,RED,mkT);
 vec3 Csoft=mix(C,RED,mkS);
 vec3 Cfloor=mix(C,RED,mk0);
 float edge=exp(-pow(bl/.028,2.))*smoothstep(0.,.06,B)*(1.-smoothstep(.8,1.,B))*baseBlend;
 vec3 coreCol=mix(vec3(1.),vec3(1.,.42,.36),max(CR,mkT)*.85);
 vec3 col=Csoft*(g*fl*1.7)+Ctight*st+Csoft*haze+coreCol*core*2.2+Ctight*smoothstep(w*1.9,w*.7,d)*.9;
 col+=vec3(1.,.55,.45)*edge*(exp(-d*30.)*.9+core*.8);
 if(PASS>.5){
  // cracked core: zero unless the bleed is complete (CR = 1)
  float cs=tt*9.;
  float ci=floor(cs),cf=fract(cs);
  float ja=h(vec2(ci,7.))-.5,jb=h(vec2(ci+1.,7.))-.5;
  float cx=mix(ja,jb,cf)*w*1.5;
  float lw=w*.22+.001;
  float crack=1.-smoothstep(0.,lw,abs(p.x-cx));
  float crackMask=baseBlend*smoothstep(0.,.05,tt)*smoothstep(1.,.97,tt)*CR;
  col+=vec3(1.,.92,.88)*crack*crackMask*2.6;
 }
 // ignite flash around the emitter
 vec2 flp=p-vec2(0.,y0);
 float fls=exp(-(flp.x*flp.x*22.+flp.y*flp.y*22.))*FLS;
 col+=mix(Ctight,vec3(1.),.65)*fls*1.4;
 col*=FADE*onFill*BURST;
 // hilt (sharp pass only)
 float hy0=y0-.21,hx=.024;
 float yy=(p.y-hy0)/(y0-hy0);
 float rr=hx*(1.+.18*(1.-smoothstep(0.,.12,yy))+.05*step(.62,yy)*step(yy,.74)+.25*smoothstep(.84,1.,yy));
 if(PASS>.5 && yy>0.&&yy<1.&&abs(p.x)<rr){
  float nx=p.x/rr;
  float v=.28+.22*(.5-.5*nx)+exp(-pow((nx+.45)*4.,2.))*.95+exp(-pow((nx-.5)*7.,2.))*.35-smoothstep(.7,1.,abs(nx))*.6;
  v*=mix(.55,1.,smoothstep(.05,.12,nx));
  v*=.92+.16*n(vec2(p.x*500.,p.y*6.));
  vec3 chrome=vec3(.80,.82,.86)*max(v,.04);
  chrome+=Cfloor*L*pow(max(0.,1.-abs(nx-.4)*2.),2.)*smoothstep(.3,1.,yy)*.5;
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
  m+=Cfloor*smoothstep(.8,1.,yy)*.45*L+Cfloor*smoothstep(.96,.99,yy)*2.2;
  col=m;
 }
 // floor pool: hilt-end colour, distance falloff identical for every colour
 vec2 fp=p-vec2(0.,hy0-.01);
 col+=Cfloor*exp(-(fp.x*fp.x*14.+fp.y*fp.y*420.))*.7*L*FADE*onFill*BURST;
 // ONE shared falloff on every light term (glow, haze, floor, flash, hilt).
 col*=fall;
 col=1.-exp(-col*1.25);
 col=pow(max(col,vec3(0.)),vec3(.9));
 col*=pmix;
 // Premultiplied output: alpha = peak channel, rgb = straight * alpha, so
 // rgb <= alpha always and alpha = 0 where the falloff is 0.
 float alpha=max(col.r,max(col.g,col.b));
 vec3 straight=alpha>.00001?col/alpha:vec3(0.);
 gl_FragColor=vec4(straight*alpha,alpha);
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
  BURST: WebGLUniformLocation | null
  O: WebGLUniformLocation | null
  ER: WebGLUniformLocation | null
  SB: WebGLUniformLocation | null
  SF: WebGLUniformLocation | null
  PASS: WebGLUniformLocation | null
}

interface Renderer {
  gl: WebGLRenderingContext
  program: WebGLProgram
  buffer: WebGLBuffer
  uniforms: Uniforms
}

interface PassGeom {
  w: number
  h: number
  originX: number
  originY: number
  scale: number
}

const MAX_DPR = 2
/** Glow canvas resolution relative to the capped device DPR (half). */
const GLOW_SCALE = 0.5
const SHARP_HALF_W = 40
const SHARP_PAD_TOP = 16
// Bottom pad >= feather so the hilt base stays fully inside the sharp mask.
const SHARP_PAD_BOTTOM = 16
const SHARP_FEATHER = 14
const EDGE_INSET = 0.012
/** Idle shimmer redraw cadence while the blade is lit (Hz). */
const IDLE_HZ = 30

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
    BURST: gl.getUniformLocation(program, 'BURST'),
    O: gl.getUniformLocation(program, 'O'),
    ER: gl.getUniformLocation(program, 'ER'),
    SB: gl.getUniformLocation(program, 'SB'),
    SF: gl.getUniformLocation(program, 'SF'),
    PASS: gl.getUniformLocation(program, 'PASS')
  }

  gl.disable(gl.BLEND)
  gl.clearColor(0, 0, 0, 0)
  return { gl, program, buffer, uniforms }
}

/**
 * The energy blade renderer: a half-resolution glow canvas across the left
 * stage backdrop plus a small full-resolution sharp canvas over the blade and
 * hilt (cross-faded in the shader). Draws only while the Bay is mounted,
 * visible and the window is not hidden; pauses while the CSS fallback is
 * active, renders on demand under reduced motion, and skips redraws when
 * nothing changes.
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
  const glowRef = useRef<HTMLCanvasElement>(null)
  const sharpRef = useRef<HTMLCanvasElement>(null)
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
    const glowCanvas = glowRef.current
    const sharpCanvas = sharpRef.current
    if (!glowCanvas || !sharpCanvas) return

    let glowRenderer: Renderer | null = null
    let sharpRenderer: Renderer | null = null
    let glowGl: WebGLRenderingContext | null = null
    let sharpGl: WebGLRenderingContext | null = null
    let raf = 0
    let last = 0
    let elapsed = 0
    let lastDraw = -1e9
    let visible = true
    let maxFill = 1

    let glowGeom: PassGeom = { w: 1, h: 1, originX: 0, originY: 0, scale: 1 }
    let sharpGeom: PassGeom = { w: 1, h: 1, originX: 0, originY: 0, scale: 1 }
    const radii = { right: 0.4, left: 0.24, top: 0.3, bottom: 0.34 }
    const sharpBox = { x0: -0.06, x1: 0.06, y0: -0.5, y1: 0.46, feather: 0.01 }

    // State key for skipping redraws when nothing changed.
    let lastKey = ''

    const getContext = (canvas: HTMLCanvasElement): WebGLRenderingContext | null => {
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
      const backdrop = glowCanvas.getBoundingClientRect()
      const anchor = anchorRef.current?.getBoundingClientRect()
      if (backdrop.width <= 0 || backdrop.height <= 0 || !anchor || anchor.height <= 0) return

      const dpr = Math.min(window.devicePixelRatio || 1, MAX_DPR)
      const glowDpr = Math.max(0.5, dpr * GLOW_SCALE)
      const gw = Math.max(1, Math.round(backdrop.width * glowDpr))
      const gh = Math.max(1, Math.round(backdrop.height * glowDpr))
      if (glowCanvas.width !== gw || glowCanvas.height !== gh) {
        glowCanvas.width = gw
        glowCanvas.height = gh
      }

      // Wrapper height is --blade-max + 92px hilt; virtual canvas height is
      // --blade-max / 0.7 (the shader's max blade length at L = 1).
      const scaleCss = Math.max(1, (anchor.height - 92) / 0.7)
      const axisX = anchor.left + anchor.width / 2
      const bottomY = anchor.bottom
      const yZero = bottomY - 0.48 * scaleCss

      const sx = gw / backdrop.width
      const sy = gh / backdrop.height
      glowGeom = {
        w: gw,
        h: gh,
        originX: (axisX - backdrop.left) * sx,
        originY: (backdrop.bottom - yZero) * sy,
        scale: scaleCss * sy
      }

      // Full-resolution box around the blade + hilt, positioned in CSS px.
      const sharpCssW = SHARP_HALF_W * 2
      const sharpCssH = 0.91 * scaleCss + SHARP_PAD_TOP + SHARP_PAD_BOTTOM
      const sharpLeft = axisX - backdrop.left - SHARP_HALF_W
      const sharpTop = bottomY - backdrop.top - 0.91 * scaleCss - SHARP_PAD_TOP
      sharpCanvas.style.left = `${sharpLeft}px`
      sharpCanvas.style.top = `${sharpTop}px`
      sharpCanvas.style.width = `${sharpCssW}px`
      sharpCanvas.style.height = `${sharpCssH}px`

      const sw = Math.max(1, Math.round(sharpCssW * dpr))
      const sh = Math.max(1, Math.round(sharpCssH * dpr))
      if (sharpCanvas.width !== sw || sharpCanvas.height !== sh) {
        sharpCanvas.width = sw
        sharpCanvas.height = sh
      }
      const ssx = sw / sharpCssW
      const ssy = sh / sharpCssH
      // In the sharp canvas, the hilt bottom (blade y = -0.48) is this far
      // above the canvas bottom, in CSS px.
      sharpGeom = {
        w: sw,
        h: sh,
        originX: SHARP_HALF_W * ssx,
        originY: (SHARP_PAD_BOTTOM + 0.48 * scaleCss) * ssy,
        scale: scaleCss * ssy
      }

      // Radial falloff radii around the blade + hilt, kept inside the canvas.
      const leftMargin = glowGeom.originX / glowGeom.scale
      const rightMargin = (gw - glowGeom.originX) / glowGeom.scale
      const topMargin = (gh - glowGeom.originY) / glowGeom.scale - 0.43
      const bottomMargin = glowGeom.originY / glowGeom.scale - 0.48
      // Falloff reaches 0 strictly before every canvas edge (margin - inset).
      const fit = (margin: number, cap: number): number =>
        Math.max(0.0005, Math.min(cap, margin - EDGE_INSET))
      radii.right = fit(rightMargin, 0.4)
      radii.left = fit(leftMargin, 0.24)
      radii.top = fit(topMargin, 0.3)
      radii.bottom = fit(bottomMargin, 0.34)

      // Sharp box in p-space (shared by both passes for the cross-fade).
      sharpBox.x0 = -SHARP_HALF_W / scaleCss
      sharpBox.x1 = SHARP_HALF_W / scaleCss
      sharpBox.y0 = -0.48 - SHARP_PAD_BOTTOM / scaleCss
      sharpBox.y1 = 0.43 + SHARP_PAD_TOP / scaleCss
      sharpBox.feather = SHARP_FEATHER / scaleCss

      // Keep the tip inside the canvas with a small clear margin.
      const pyT = (gh - glowGeom.originY) / glowGeom.scale
      maxFill = Math.min(1, Math.max(0, (pyT - EDGE_INSET - -0.27) / 0.7))
      runtime.current.dirty = true
    }

    const init = (): boolean => {
      if (!glowGl) glowGl = getContext(glowCanvas)
      if (!sharpGl) sharpGl = getContext(sharpCanvas)
      if (!glowGl || !sharpGl) return false
      if (glowGl.isContextLost() || sharpGl.isContextLost()) return false
      glowRenderer = glowRenderer ?? createRenderer(glowGl)
      sharpRenderer = sharpRenderer ?? createRenderer(sharpGl)
      if (!glowRenderer || !sharpRenderer) return false
      resize()
      return true
    }

    const drawPass = (
      renderer: Renderer,
      geom: PassGeom,
      sharp: boolean,
      reduce: boolean,
      time: number,
      quality: boolean
    ): void => {
      const { gl, program, uniforms } = renderer
      const r = runtime.current
      const redFull = r.redGoal && r.bleed >= 0.999
      gl.viewport(0, 0, geom.w, geom.h)
      gl.clear(gl.COLOR_BUFFER_BIT)
      gl.useProgram(program)
      gl.bindBuffer(gl.ARRAY_BUFFER, renderer.buffer)
      gl.uniform2f(uniforms.R, geom.w, geom.h)
      gl.uniform1f(uniforms.T, reduce ? 0 : time)
      gl.uniform1f(uniforms.L, Math.min(r.fill, maxFill))
      gl.uniform1f(uniforms.U, reduce ? 0 : Math.max(redFull ? 1 : 0, r.bleed))
      gl.uniform1f(uniforms.B, r.bleed)
      gl.uniform3f(uniforms.C, r.base[0], r.base[1], r.base[2])
      gl.uniform1f(uniforms.UHZ, reduce || !quality ? 0 : 1)
      gl.uniform1f(uniforms.UST, reduce || !quality ? 0 : 1)
      gl.uniform1f(uniforms.FLS, r.flash)
      gl.uniform1f(uniforms.FADE, r.fade)
      gl.uniform1f(uniforms.CR, redFull && !r.failing ? 1 : 0)
      gl.uniform1f(uniforms.BURST, r.burst)
      gl.uniform3f(uniforms.O, geom.originX, geom.originY, geom.scale)
      gl.uniform4f(uniforms.ER, radii.right, radii.left, radii.top, radii.bottom)
      gl.uniform4f(uniforms.SB, sharpBox.x0, sharpBox.x1, sharpBox.y0, sharpBox.y1)
      gl.uniform1f(uniforms.SF, sharpBox.feather)
      gl.uniform1f(uniforms.PASS, sharp ? 1 : 0)
      gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4)
    }

    const canRun = (): boolean =>
      glowRenderer !== null &&
      sharpRenderer !== null &&
      !propsRef.current.hidden &&
      !document.hidden &&
      visible &&
      glowCanvas.isConnected &&
      sharpCanvas.isConnected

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

      const r = runtime.current
      const quality = qualityTier >= 1
      const key = `${glowCanvas.width}x${glowCanvas.height}|${sharpCanvas.width}x${sharpCanvas.height}|${glowGeom.originX.toFixed(2)},${glowGeom.originY.toFixed(2)},${glowGeom.scale.toFixed(2)}|${r.fill.toFixed(4)}|${r.fade.toFixed(4)}|${r.flash.toFixed(4)}|${r.bleed.toFixed(4)}|${r.base[0]},${r.base[1]},${r.base[2]}|${r.redGoal}|${r.burst.toFixed(3)}|${r.failing}|${quality}|${reduce}`
      const stateChanged = key !== lastKey || r.dirty
      const lit = r.fill > 0.001 && r.fade > 0.001
      // Failing ignition only redraws on burst changes (no idle shimmer).
      const idleDraw = !reduce && lit && !r.failing && now - lastDraw >= 1000 / IDLE_HZ - 2

      if (stateChanged || idleDraw) {
        if (glowRenderer && sharpRenderer) {
          drawPass(glowRenderer, glowGeom, false, reduce, elapsed, quality)
          drawPass(sharpRenderer, sharpGeom, true, reduce, elapsed, quality)
        }
        lastKey = key
        lastDraw = now
        r.dirty = false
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
      glowRenderer = null
      sharpRenderer = null
      lastKey = ''
      sync()
      callbacksRef.current.onLost()
    }

    const onRestoredEvent = (): void => {
      if (init()) {
        runtime.current.dirty = true
        lastKey = ''
        callbacksRef.current.onRestored()
        sync()
      }
    }

    const onVisibility = (): void => sync()
    glowCanvas.addEventListener('webglcontextlost', onLostEvent)
    glowCanvas.addEventListener('webglcontextrestored', onRestoredEvent)
    sharpCanvas.addEventListener('webglcontextlost', onLostEvent)
    sharpCanvas.addEventListener('webglcontextrestored', onRestoredEvent)
    document.addEventListener('visibilitychange', onVisibility)

    const observer = new ResizeObserver(() => {
      resize()
      lastKey = ''
      runtime.current.dirty = true
    })
    observer.observe(glowCanvas)
    if (anchorRef.current) observer.observe(anchorRef.current)

    // The anchor may mount after this effect; keep checking for a few frames
    // and resize as soon as it is measurable.
    let anchorWatch = 0
    let anchorWatchFrames = 0
    const watchAnchor = (): void => {
      const anchor = anchorRef.current
      if (anchor) {
        observer.observe(anchor)
        resize()
        lastKey = ''
        return
      }
      if (anchorWatchFrames++ < 120) {
        anchorWatch = requestAnimationFrame(watchAnchor)
      }
    }
    if (!anchorRef.current) anchorWatch = requestAnimationFrame(watchAnchor)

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
      intersection.observe(glowCanvas)
    }

    // DPR can change (moving windows between displays) without a CSS resize.
    let dprQuery: MediaQueryList | null = null
    const onDprChange = (): void => {
      watchDpr()
      resize()
      lastKey = ''
      runtime.current.dirty = true
    }
    const watchDpr = (): void => {
      dprQuery?.removeEventListener('change', onDprChange)
      dprQuery = window.matchMedia(`(resolution: ${window.devicePixelRatio}dppx)`)
      dprQuery.addEventListener('change', onDprChange)
    }
    watchDpr()

    sync()

    return () => {
      syncRef.current = null
      cancelAnimationFrame(raf)
      cancelAnimationFrame(anchorWatch)
      glowCanvas.removeEventListener('webglcontextlost', onLostEvent)
      glowCanvas.removeEventListener('webglcontextrestored', onRestoredEvent)
      sharpCanvas.removeEventListener('webglcontextlost', onLostEvent)
      sharpCanvas.removeEventListener('webglcontextrestored', onRestoredEvent)
      document.removeEventListener('visibilitychange', onVisibility)
      observer.disconnect()
      intersection?.disconnect()
      dprQuery?.removeEventListener('change', onDprChange)
      if (glowRenderer) {
        glowRenderer.gl.deleteBuffer(glowRenderer.buffer)
        glowRenderer.gl.deleteProgram(glowRenderer.program)
        glowRenderer = null
      }
      if (sharpRenderer) {
        sharpRenderer.gl.deleteBuffer(sharpRenderer.buffer)
        sharpRenderer.gl.deleteProgram(sharpRenderer.program)
        sharpRenderer = null
      }
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  return (
    <>
      <canvas
        ref={glowRef}
        className="blade-canvas blade-canvas--glow"
        data-hidden={hidden ? 'true' : 'false'}
        aria-hidden="true"
      />
      <canvas
        ref={sharpRef}
        className="blade-canvas blade-canvas--sharp"
        data-hidden={hidden ? 'true' : 'false'}
        aria-hidden="true"
      />
    </>
  )
}
