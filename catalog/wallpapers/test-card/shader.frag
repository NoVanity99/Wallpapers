// Test Card - colour bars, a grey ramp, scan lines, static and a slow rolling band.
uniform float u_scan;
uniform float u_wobble;

void main() {
    vec2 uv = gl_FragCoord.xy / u_resolution;
    vec2 p = aspect(uv);
    float ar = u_resolution.x / u_resolution.y;
    float t = u_time;
    vec2 q = uv;
    q.x += u_wobble * .003 * sin(uv.y * 30. + t * 4.) * (.3 + noise(vec2(t * 2., uv.y * 3.)));
    float i = floor(q.x * 7.);
    vec3 col = i < .5 ? vec3(.92) : palette((i - 1.) / 6.);
    if (q.y < .3) col = mix(u_color4 * .3, vec3(.95), floor(q.x * 10.) / 9.);
    else if (q.y < .36) col = palette(1. - i / 7.) * .45;
    float rr = length(p - aspect(vec2(.5, .68)));
    col = mix(col, vec3(.95), smoothstep(.006, .003, abs(rr - min(.26, .4 * ar))));
    col *= 1. - u_scan * .22 * (.5 + .5 * sin(uv.y * 700.));
    col += .08 * smoothstep(.08, 0., abs(fract(uv.y - t * .08) - .5));
    col += (hash21(gl_FragCoord.xy + fract(t) * 100.) - .5) * .07;
    gl_FragColor = vec4(col, 1.);
}
