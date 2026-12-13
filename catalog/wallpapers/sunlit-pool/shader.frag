// Sunlit Pool - bright webs of light on the floor of a pool. Taps make ripples.
uniform float u_scale;
uniform float u_light;

void main() {
    vec2 uv = gl_FragCoord.xy / u_resolution;
    vec2 p = aspect(uv);
    float ar = u_resolution.x / u_resolution.y;
    float t = u_time;
    vec2 q = p * 4. / u_scale + ripples(uv) * .4;
    float c = 0.;
    for (int i = 0; i < 3; i++) {
        float k = float(i);
        vec2 w = q + vec2(noise(q * .7 + t * .3 + k * 5.), noise(q * .7 - t * .25 + k * 9.)) * 1.5;
        c += pow(1. - abs(2. * noise(w + k * 3.) - 1.), 6.);
        q = q * 1.4 + 3.;
    }
    vec3 col = mix(u_color1, u_color2, uv.y);
    col += u_color3 * c * .35 * u_light;
    col += u_color4 * pow(c * .5, 3.) * u_light;
    gl_FragColor = vec4(dither(col), 1.);
}
