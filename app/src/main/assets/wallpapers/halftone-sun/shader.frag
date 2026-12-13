// Halftone Sun - waves spreading from a sun, drawn as printed dots of different sizes. Drag to move the sun.
uniform float u_dots;
uniform float u_pulse;

void main() {
    vec2 uv = gl_FragCoord.xy / u_resolution;
    vec2 p = aspect(uv);
    float ar = u_resolution.x / u_resolution.y;
    float t = u_time;
    float n = u_dots * 30.;
    vec2 q = rot(.5) * p * n;
    vec2 f = fract(q) - .5;
    vec2 cp = rot(-.5) * ((floor(q) + .5) / n);
    vec2 sun = mix(aspect(vec2(.5, .58)), aspect(u_touch.xy), u_touch.z * .7);
    float d = length(cp - sun);
    float v = (.5 + .5 * sin(d * 9. - t * 1.2 * u_pulse)) * smoothstep(1.2, .1, d);
    v = max(v, smoothstep(.2, .14, d));
    float r = .48 * sqrt(v);
    vec3 col = mix(u_color1, u_color2, uv.y);
    col = mix(col, mix(u_color3, u_color4, smoothstep(.15, .7, d)), smoothstep(r, r - .08, length(f)));
    gl_FragColor = vec4(dither(col), 1.);
}
