// Desert Dunes - five layers of dunes sliding past each other at different speeds.
uniform float u_height;
uniform float u_haze;

void main() {
    vec2 uv = gl_FragCoord.xy / u_resolution;
    vec2 p = aspect(uv);
    float ar = u_resolution.x / u_resolution.y;
    float t = u_time;
    vec3 col = mix(u_color2, u_color1, smoothstep(.2, 1., uv.y));
    float sd = length(p - aspect(vec2(.68, .74)));
    col += u_color4 * (smoothstep(.085, .08, sd) + .05 / (sd + .1));
    vec3 sky = col;
    for (int i = 0; i < 5; i++) {
        float k = float(i);
        float x = p.x * (1.5 + k * .9) + k * 7.3 + t * .02 * (k + 1.) + u_offset * (k + 1.) * .2;
        float h = (.5 - k * .085) * u_height + noise(vec2(x, k * 3.)) * .13 + sin(x * 1.3 + k * 2.) * .03;
        float m = smoothstep(h + .003, h - .003, uv.y);
        vec3 dc = mix(u_color3, u_color3 * .3, k / 4.);
        dc *= .8 + .2 * noise(vec2(x * 3. + uv.y * 20., k));
        dc = mix(dc, sky, clamp(u_haze * .45 * (1. - k / 4.), 0., 1.));
        col = mix(col, dc, m);
    }
    gl_FragColor = vec4(dither(col), 1.);
}
