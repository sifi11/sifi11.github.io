// 3D dithered hero backdrop: a raymarched field of soft blobs, quantized to
// three palette tones through the same 8x8 Bayer matrix as the design system.
// Rendered one cell per canvas pixel (the canvas is a third of CSS size and
// upscaled with image-rendering: pixelated), like Dither's backdrop cell.
import { onThemeChange } from './dither/core/theme.js';

const hero = document.querySelector('.hero');
const canvas = document.querySelector('.hero-3d');

if (hero && canvas) {
	const gl = canvas.getContext('webgl', {
		antialias: false,
		depth: false,
		stencil: false,
		alpha: false,
		powerPreference: 'low-power',
	});

	if (!gl) {
		canvas.remove();
	} else {
		const compile = (type, src) => {
			const shader = gl.createShader(type);
			gl.shaderSource(shader, src);
			gl.compileShader(shader);
			return shader;
		};

		const vs = `
			attribute vec2 aPos;
			void main() { gl_Position = vec4(aPos, 0.0, 1.0); }
		`;

		const fs = `
			precision highp float;
			uniform vec2 uRes;
			uniform float uTime;
			uniform vec3 uTone0;
			uniform vec3 uTone1;
			uniform vec3 uTone2;

			float bayer2(vec2 a) { a = floor(a); return fract(a.x / 2.0 + a.y * a.y * 0.75); }
			float bayer4(vec2 a) { return bayer2(0.5 * a) * 0.25 + bayer2(a); }
			float bayer8(vec2 a) { return bayer4(0.5 * a) * 0.25 + bayer2(a); }

			float smin(float a, float b, float k) {
				float h = clamp(0.5 + 0.5 * (b - a) / k, 0.0, 1.0);
				return mix(b, a, h) - k * h * (1.0 - h);
			}

			// Five soft blobs drifting on slow orbits, loosely fused.
			float map(vec3 p) {
				float d = 1e5;
				for (int i = 0; i < 5; i++) {
					float fi = float(i);
					vec3 c = vec3(
						sin(uTime * 0.19 + fi * 1.9) * 2.3,
						cos(uTime * 0.16 + fi * 2.7) * 1.2 - 0.4,
						sin(uTime * 0.12 + fi * 3.3) * 1.0 - 6.0);
					float r = 0.5 + 0.22 * sin(uTime * 0.24 + fi * 1.3);
					d = smin(d, length(p - c) - r, 0.6);
				}
				return d;
			}

			vec3 norm(vec3 p) {
				vec2 e = vec2(0.012, 0.0);
				return normalize(vec3(
					map(p + e.xyy) - map(p - e.xyy),
					map(p + e.yxy) - map(p - e.yxy),
					map(p + e.yyx) - map(p - e.yyx)));
			}

			void main() {
				vec2 uv = (gl_FragCoord.xy - 0.5 * uRes) / uRes.y;
				float sway = sin(uTime * 0.07) * 0.05;
				mat2 cam = mat2(cos(sway), -sin(sway), sin(sway), cos(sway));
				vec3 rd = normalize(vec3(cam * uv, -1.5));
				float t = 0.0;
				float d = 1e5;
				for (int i = 0; i < 64; i++) {
					d = map(rd * t);
					if (d < 0.02 || t > 11.0) break;
					t += d * 0.9;
				}
				float v = 0.0;
				if (d < 0.02) {
					vec3 p = rd * t;
					vec3 n = norm(p);
					float lig = clamp(dot(n, normalize(vec3(0.45, 0.6, 0.55))), 0.0, 1.0);
					float depth = clamp(1.0 - (t - 4.5) / 5.0, 0.0, 1.0);
					v = (0.12 + 0.72 * lig) * (0.3 + 0.7 * depth);
					v += pow(1.0 - clamp(dot(n, -rd), 0.0, 1.0), 2.0) * 0.12;
				}
				// Keep the upper part of the panel quiet so the name reads.
				v *= 1.0 - 0.6 * clamp((gl_FragCoord.y / uRes.y - 0.45) / 0.55, 0.0, 1.0);
				v *= 0.9;
				float level = floor(clamp(v, 0.0, 1.0) * 2.0 + bayer8(floor(gl_FragCoord.xy)));
				gl_FragColor = vec4(level < 0.5 ? uTone0 : (level < 1.5 ? uTone1 : uTone2), 1.0);
			}
		`;

		const prog = gl.createProgram();
		gl.attachShader(prog, compile(gl.VERTEX_SHADER, vs));
		gl.attachShader(prog, compile(gl.FRAGMENT_SHADER, fs));
		gl.linkProgram(prog);

		if (!gl.getProgramParameter(prog, gl.LINK_STATUS)) {
			canvas.remove();
		} else {
			gl.useProgram(prog);
			gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer());
			gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW);
			const loc = gl.getAttribLocation(prog, 'aPos');
			gl.enableVertexAttribArray(loc);
			gl.vertexAttribPointer(loc, 2, gl.FLOAT, false, 0, 0);

			const CELL = 3;
			const read = (name) => getComputedStyle(document.documentElement).getPropertyValue(name).trim();
			const hex = (s) => {
				s = s.replace('#', '');
				if (s.length === 3) s = [...s].map((c) => c + c).join('');
				const n = parseInt(s, 16);
				return [(n >> 16) & 255, (n >> 8) & 255, n & 255].map((v) => v / 255);
			};
			const mix = (a, b, t) => a.map((v, i) => v + (b[i] - v) * t);

			// The same three tones dt-backdrop uses: bg, a whisper of tint over the
			// surface stack, and the tint itself (hairline-strong).
			let tones = [[0, 0, 0], [0, 0, 0], [0, 0, 0]];
			const refresh = () => {
				const bg = hex(read('--dt-bg'));
				const slate = mix(hex(read('--dt-surface')), hex(read('--dt-raised')), 0.6);
				const tint = hex(read('--dt-hairline-strong'));
				tones = [bg, mix(slate, tint, 0.35), tint];
			};
			refresh();

			const uRes = gl.getUniformLocation(prog, 'uRes');
			const uTime = gl.getUniformLocation(prog, 'uTime');
			const uTones = [0, 1, 2].map((i) => gl.getUniformLocation(prog, `uTone${i}`));

			const draw = (time) => {
				const w = Math.max(1, Math.round(hero.clientWidth / CELL));
				const h = Math.max(1, Math.round(hero.clientHeight / CELL));
				if (canvas.width !== w || canvas.height !== h) {
					canvas.width = w;
					canvas.height = h;
					gl.viewport(0, 0, w, h);
				}
				gl.uniform2f(uRes, w, h);
				gl.uniform1f(uTime, time);
				for (let i = 0; i < 3; i++) gl.uniform3fv(uTones[i], tones[i]);
				gl.drawArrays(gl.TRIANGLES, 0, 3);
			};

			const reduced = matchMedia('(prefers-reduced-motion: reduce)').matches;
			let visible = true;
			let raf = 0;
			let last = 0;
			const t0 = performance.now();

			const loop = (now) => {
				raf = 0;
				// ~30fps is plenty for a slow drift and kind to batteries.
				if (!document.hidden && now - last >= 33) {
					last = now;
					draw((now - t0) / 1000 + 11);
				}
				if (visible) raf = requestAnimationFrame(loop);
			};
			const start = () => {
				if (!raf && !reduced) raf = requestAnimationFrame(loop);
			};

			new IntersectionObserver((entries) => {
				visible = entries[0].isIntersecting;
				if (visible) start();
				else if (raf) {
					cancelAnimationFrame(raf);
					raf = 0;
				}
			}, { threshold: 0 }).observe(hero);

			window.addEventListener('resize', () => {
				if (reduced) draw(11);
			});
			onThemeChange(() => {
				refresh();
				if (reduced) draw(11);
			});

			if (reduced) draw(11);
			else start();
		}
	}
}
