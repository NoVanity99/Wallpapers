// Arcade Starfield - three layers of square stars scrolling down. Taps go off as pixel explosions.
uniform float u_pixel;
uniform float u_speed;

void main() {
    vec2 uv = gl_FragCoord.xy / u_resolution;
    vec2 p = aspect(uv);
    float ar = u_resolution.x / u_resolution.y;
    float t = u_time;
    float rows = 110. / u_pixel;
    vec2 g = floor(p * rows);
    vec3 col = u_color1;
    for (int i = 0; i < 3; i++) {
        float k = float(i);
        vec2 q = g + vec2(0., floor(t * u_speed * (6. + k * 9.)));
        float h = hash21(q + k * 37.);
        vec3 sc = i == 0 ? u_color2 : (i == 1 ? u_color3 : u_color4);
        col += sc * step(.988 - .003 * k, h) * (.45 + .3 * k) * (.7 + .3 * sin(t * 5. + h * 50.));
    }
    for (int i = 0; i < 4; i++) {
        vec4 tp = u_taps[i];
        vec2 d = abs(g - floor(aspect(tp.xy) * rows));
        col += u_color4 * tp.w * step(abs(max(d.x, d.y) - floor(tp.z * 22.)), .5) * exp(-tp.z * 2.5);
    }
    gl_FragColor = vec4(col, 1.);
}
