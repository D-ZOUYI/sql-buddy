import { useEffect, useRef } from 'react'

const cycleDuration = 18_000

const vertexSource = `#version 300 es
void main() {
  vec2 corner = vec2((gl_VertexID << 1) & 2, gl_VertexID & 2);
  gl_Position = vec4(corner * 2.0 - 1.0, 0.0, 1.0);
}`

const fragmentSource = `#version 300 es
precision highp float;

uniform vec2 resolution;
uniform float phase;
out vec4 fragmentColor;

float hash(vec2 p) {
  return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453);
}

void main() {
  vec2 uv = gl_FragCoord.xy / resolution;
  vec2 a = vec2(0.26 + 0.08 * sin(phase * 0.7), 0.62 + 0.06 * cos(phase * 0.5));
  vec2 b = vec2(0.76 + 0.07 * cos(phase * 0.6), 0.36 + 0.08 * sin(phase * 0.8));
  float da = exp(-6.5 * dot(uv - a, uv - a));
  float db = exp(-5.5 * dot(uv - b, uv - b));
  vec3 paper = vec3(1.0, 1.0, 1.0);
  vec3 blueWash = vec3(0.914, 0.949, 0.996);
  vec3 purpleWash = vec3(0.973, 0.933, 0.996);
  vec3 cobalt = vec3(0.60, 0.78, 0.98);
  vec3 color = mix(paper, blueWash, da * 0.9);
  color = mix(color, purpleWash, db * 0.85);
  color += cobalt * 0.08 * da * db;
  float grainSeed = floor(phase * 6.0);
  color += (hash(gl_FragCoord.xy + grainSeed) - 0.5) * 0.025;
  fragmentColor = vec4(color, 1.0);
}`

const createProgram = (gl: WebGL2RenderingContext) => {
  const program = gl.createProgram()
  if (!program) return null
  const sources = [[gl.VERTEX_SHADER, vertexSource], [gl.FRAGMENT_SHADER, fragmentSource]] as const
  for (const [type, source] of sources) {
    const shader = gl.createShader(type)
    if (!shader) {
      gl.deleteProgram(program)
      return null
    }
    gl.shaderSource(shader, source)
    gl.compileShader(shader)
    gl.attachShader(program, shader)
    gl.deleteShader(shader)
  }
  gl.linkProgram(program)
  if (gl.getProgramParameter(program, gl.LINK_STATUS)) return program
  gl.deleteProgram(program)
  return null
}

export const TokenWallShader = () => {
  const canvasRef = useRef<HTMLCanvasElement>(null)

  useEffect(() => {
    const canvas = canvasRef.current
    const reduceMotion = window.matchMedia?.('(prefers-reduced-motion: reduce)')
    if (!canvas || !reduceMotion || reduceMotion.matches
      || typeof ResizeObserver === 'undefined' || typeof IntersectionObserver === 'undefined') return

    const gl = canvas.getContext('webgl2', { antialias: false, depth: false, powerPreference: 'low-power' })
    if (!gl) return
    const program = createProgram(gl)
    if (!program) return
    gl.useProgram(program)

    const resolution = gl.getUniformLocation(program, 'resolution')
    const phase = gl.getUniformLocation(program, 'phase')
    let frame = 0
    let lastDraw = 0
    let inView = false

    const draw = (time: number) => {
      gl.uniform1f(phase, time * (2 * Math.PI / cycleDuration))
      gl.drawArrays(gl.TRIANGLES, 0, 3)
    }
    const tick = (time: number) => {
      if (time - lastDraw >= 1000 / 30) {
        draw(time)
        lastDraw = time
      }
      frame = requestAnimationFrame(tick)
    }
    const sync = () => {
      if (inView && !document.hidden && !reduceMotion.matches && !gl.isContextLost()) {
        if (!frame) frame = requestAnimationFrame(tick)
      } else {
        cancelAnimationFrame(frame)
        frame = 0
      }
    }
    const resize = new ResizeObserver(([{ contentRect }]) => {
      const { width, height } = contentRect
      if (!width || !height || gl.isContextLost()) return
      const scale = Math.min(0.7, 420 / Math.max(width, height))
      canvas.width = Math.max(1, Math.round(width * scale))
      canvas.height = Math.max(1, Math.round(height * scale))
      gl.viewport(0, 0, canvas.width, canvas.height)
      gl.uniform2f(resolution, canvas.width, canvas.height)
      draw(performance.now())
    })
    const intersection = new IntersectionObserver(([entry]) => {
      inView = entry.isIntersecting
      sync()
    })
    resize.observe(canvas)
    intersection.observe(canvas)
    document.addEventListener('visibilitychange', sync)
    reduceMotion.addEventListener('change', sync)
    canvas.addEventListener('webglcontextlost', sync)
    return () => {
      cancelAnimationFrame(frame)
      resize.disconnect()
      intersection.disconnect()
      document.removeEventListener('visibilitychange', sync)
      reduceMotion.removeEventListener('change', sync)
      canvas.removeEventListener('webglcontextlost', sync)
      gl.deleteProgram(program)
    }
  }, [])

  return <div className="token-wall__shader" aria-hidden="true">
    <canvas className="token-wall__shader-canvas" ref={canvasRef} width={1} height={1} aria-hidden="true" />
  </div>
}
