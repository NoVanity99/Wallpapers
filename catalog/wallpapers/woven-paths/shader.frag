// Woven Paths - quarter-circle tiles, turned at random, always join into paths. Taps send a pulse along them.
uniform float u_scale;
uniform float u_width;

void main() {
    vec2 uv = gl_FragCoord.xy / u_resolution;
    vec2 p = aspect(uv);
    float ar = u_resolution.x / u_resolution.y;
    float t = u_time;
    vec2 g = p * 6. / u_scale + vec2(t * .05, t * .03);
    vec2 id = floor(g), f = fract(g);
    if (hash21(id) > .5) f.x = 1. - f.x;
    float d = min(abs(length(f) - .5), abs(length(f - 1.) - .5));
    float line = smoothstep(u_width * .5 + .03, u_width * .5, d);
    float flow = .5 + .5 * sin((g.x + g.y) * .6 + t * .6 + ripples(uv) * 4.);
    vec3 col = mix(u_color1, u_color2, uv.y);
    vec3 lc = mix(u_color3, u_color4, flow);
    col = mix(col, lc, line);
    col += lc * smoothstep(u_width * .5 + .25, 0., d) * .15;
    gl_FragColor = vec4(dither(col), 1.);
}
