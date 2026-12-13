// Pendulum Wave - each weight swings a little faster than the one before, so patterns come and go.
uniform float u_count;
uniform float u_size;

void main() {
    vec2 uv = gl_FragCoord.xy / u_resolution;
    vec2 p = aspect(uv);
    float ar = u_resolution.x / u_resolution.y;
    float t = u_time;
    float n = floor(u_count + .5);
    float x = uv.x * n, id = floor(x);
    float y = .5 + .32 * sin(t * (.8 + id * .05));
    vec2 d = vec2((fract(x) - .5) * ar / n, uv.y - y);
    float r = .35 * ar / n * u_size;
    vec3 col = mix(u_color1, u_color2, uv.y);
    col = mix(col, u_color4, smoothstep(.0016, .0006, abs(d.x)) * step(y, uv.y) * .25);
    col = mix(col, mix(u_color3, u_color4, id / max(n - 1., 1.)), smoothstep(r, r * .85, length(d)));
    gl_FragColor = vec4(dither(col), 1.);
}
