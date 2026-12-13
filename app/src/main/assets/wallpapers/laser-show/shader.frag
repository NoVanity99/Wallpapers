// Laser Show - beams fan out from the bottom edge. Touch and they all point at your finger.
uniform float u_beams;
uniform float u_width;

void main() {
    vec2 uv = gl_FragCoord.xy / u_resolution;
    vec2 p = aspect(uv);
    float ar = u_resolution.x / u_resolution.y;
    float t = u_time;
    vec2 tp = aspect(u_touch.xy);
    float haze = .6 + .6 * fbm(p * 4. + t * .2);
    vec3 col = u_color1 + u_color3 * .06 * haze;
    for (int i = 0; i < 8; i++) {
        float k = float(i);
        if (k >= u_beams) break;
        vec2 o = vec2(ar * (.1 + .8 * hash11(k + 1.)), -.05);
        float ang = 1.5708 + .9 * sin(t * (.3 + .1 * k) + k * 2.);
        ang = mix(ang, atan(tp.y - o.y, tp.x - o.x), u_touch.z);
        vec2 dir = vec2(cos(ang), sin(ang)), d = p - o;
        float along = dot(d, dir), perp = abs(d.x * dir.y - d.y * dir.x);
        float b = u_width * .004 / (perp + .002) * step(0., along) * exp(-along * .5);
        float pick = mod(k, 3.);
        col += (pick < .5 ? u_color2 : (pick < 1.5 ? u_color3 : u_color4)) * b * haze;
    }
    gl_FragColor = vec4(dither(col), 1.);
}
