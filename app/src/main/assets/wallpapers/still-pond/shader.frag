// Still Pond - drops land at random and their rings spread and fade. Tap to add your own.
uniform float u_rate;
uniform float u_strength;

void main() {
    vec2 uv = gl_FragCoord.xy / u_resolution;
    vec2 p = aspect(uv);
    float ar = u_resolution.x / u_resolution.y;
    float t = u_time;
    float h = ripples(uv) * .6;
    for (int i = 0; i < 6; i++) {
        float k = float(i);
        float tt = t * u_rate / (4. + hash11(k) * 3.) + hash11(k + 5.);
        float cyc = floor(tt), ph = fract(tt);
        vec2 c = vec2(ar * hash11(k * 7. + cyc * 3.1), hash11(k * 13. + cyc * 5.7));
        float d = length(p - c) - ph * .5;
        h += sin(d * 60.) * exp(-abs(d) * 14.) * (1. - ph);
    }
    vec3 col = mix(u_color1, u_color2, uv.y);
    col = mix(col, u_color3, clamp(-h * .25 * u_strength, 0., 1.));
    col = mix(col, u_color4, clamp(h * .35 * u_strength, 0., 1.));
    gl_FragColor = vec4(dither(col), 1.);
}
