// Oscilloscope - three glowing wave traces over a faint grid. Touch higher or lower to change their height.
uniform float u_freq;
uniform float u_glow;

void main() {
    vec2 uv = gl_FragCoord.xy / u_resolution;
    vec2 p = aspect(uv);
    float ar = u_resolution.x / u_resolution.y;
    float t = u_time;
    vec2 c = p - aspect(vec2(.5));
    vec2 g = abs(fract(c * 10.) - .5);
    vec3 col = u_color1 + u_color2 * .5 * smoothstep(.47, .5, max(g.x, g.y));
    float lift = 1. + u_touch.z * (u_touch.y - .5) * 1.6;
    for (int i = 0; i < 3; i++) {
        float k = float(i);
        float ph = t * (1. + .3 * k) + k * 2.;
        float y = (.16 + .05 * k) * lift * sin(c.x * u_freq * (6. + k * 3.) + ph) * sin(c.x * 2. + ph * .3);
        col += (i == 1 ? u_color4 : u_color3) * (u_glow * .003 / (abs(c.y - y) + .002)) * (1. - .25 * k);
    }
    col *= .9 + .1 * sin(uv.y * 500.);
    gl_FragColor = vec4(dither(col), 1.);
}
