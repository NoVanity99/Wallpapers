// Binary Stars - a big warm star and a small hot one in orbit. Drag to move the pair.
uniform float u_orbit;
uniform float u_glow;

void main() {
    vec2 uv = gl_FragCoord.xy / u_resolution;
    vec2 p = aspect(uv);
    float ar = u_resolution.x / u_resolution.y;
    float t = u_time;
    vec2 c = mix(aspect(vec2(.5)), aspect(u_touch.xy), u_touch.z * .6);
    float s = t * .4;
    vec2 o = vec2(cos(s), sin(s) * .45) * .2 * u_orbit;
    vec2 a = c + o * .7, b = c - o * 1.3;
    float da = length(p - a), db = length(p - b);
    vec3 col = u_color1 + stars(p * 70.) * .8;
    col += u_color2 * fbm(p * 3. + s * .05) * .2;
    vec2 ab = b - a;
    float h = clamp(dot(p - a, ab) / dot(ab, ab), 0., 1.);
    float dl = length(p - a - ab * h);
    col += mix(u_color3, u_color4, h) * exp(-dl * 40.) * .3 * (.6 + .4 * sin(h * 20. - t * 3.));
    col += u_color3 * .35 * .012 * u_glow / (da * da + .0008);
    col += u_color4 * .35 * .006 * u_glow / (db * db + .0005);
    gl_FragColor = vec4(dither(col), 1.);
}
