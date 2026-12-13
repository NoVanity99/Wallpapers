// Orbits - a sun, thin orbit lines seen at an angle, and a planet on each.
uniform float u_rings;
uniform float u_tilt;

void main() {
    vec2 uv = gl_FragCoord.xy / u_resolution;
    vec2 p = aspect(uv);
    float ar = u_resolution.x / u_resolution.y;
    float t = u_time;
    vec2 c = rot(.35) * (p - aspect(vec2(.5)));
    c.y /= u_tilt;
    float r = length(c);
    float sc = min(1., ar * 1.6);
    vec3 col = u_color1;
    col = mix(col, u_color4, smoothstep(.034 * sc, .03 * sc, length(c * vec2(1., u_tilt))));
    for (int i = 0; i < 8; i++) {
        float k = float(i);
        if (k >= u_rings) break;
        float R = (.1 + .06 * k) * sc;
        col = mix(col, u_color2, smoothstep(.004, .0015, abs(r - R)) * .7);
        float a = t * (.5 / (1. + k * .6)) + k * 2.4;
        float d = length((c - vec2(cos(a), sin(a)) * R) * vec2(1., u_tilt));
        col = mix(col, mod(k, 2.) < .5 ? u_color3 : u_color4, smoothstep(.013 * sc, .01 * sc, d));
    }
    gl_FragColor = vec4(dither(col), 1.);
}
