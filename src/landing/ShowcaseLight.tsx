import { useEffect, useRef } from 'react'

const cycleDuration = 26_000

const vertexSource = `#version 300 es
void main() {
  vec2 corner = vec2((gl_VertexID << 1) & 2, gl_VertexID & 2);
  gl_Position = vec4(corner * 2.0 - 1.0, 0.0, 1.0);
}`

const fragmentSource = `#version 300 es
precision mediump float;

uniform vec2 resolution;
uniform float phase;
out vec4 fragmentColor;

void main() {
  vec2 uv = gl_FragCoord.xy / resolution;
  float sweep = uv.y - (0.20 + uv.x * 0.46 + 0.14 * sin(uv.x * 4.8 + phase));
  float ribbon = exp(-8.0 * abs(sweep));
  float haze = exp(-5.0 * abs(sweep + 0.18));
  float edge = exp(-180.0 * (sweep - 0.085) * (sweep - 0.085));
  float hue = 0.5 + 0.5 * sin(uv.x * 3.8 - uv.y * 2.6 + phase);

  vec3 tint = mix(vec3(0.52, 0.73, 1.0), vec3(0.70, 0.63, 0.97), hue);
  vec3 color = mix(tint, vec3(0.95, 0.98, 1.0), edge * 0.72);
  float opacity = 0.44 * ribbon + 0.16 * haze + 0.14 * edge;
  fragmentColor = vec4(color * opacity, opacity);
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

export const ShowcaseLight = () => {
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
      gl.uniform1f(phase, (time % cycleDuration) * (2 * Math.PI / cycleDuration))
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
      const scale = Math.min(0.8, 440 / Math.max(width, height))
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

  return <canvas className="showcase-light" ref={canvasRef} width={1} height={1} aria-hidden="true" />
}
