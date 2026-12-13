// Marble Swirl - noise warped by noise warped by noise. Your finger pushes the pattern apart.
uniform float u_swirl;
uniform float u_scale;

void main() {
    vec2 uv = gl_FragCoord.xy / u_resolution;
    vec2 p = aspect(uv);
    float ar = u_resolution.x / u_resolution.y;
    float t = u_time;
    vec2 d = p - aspect(u_touch.xy);
    vec2 q0 = (p + u_touch.z * .12 * d / (dot(d, d) + .05)) * u_scale;
    float s = t * .08;
    vec2 q = vec2(fbm(q0 + s), fbm(q0 + vec2(5.2, 1.3) - s));
    vec2 r = vec2(fbm(q0 + u_swirl * q + vec2(1.7, 9.2) + s * .7), fbm(q0 + u_swirl * q + vec2(8.3, 2.8) - s * .6));
    float f = fbm(q0 + u_swirl * r);
    float veins = abs(sin((f * 6. + r.x * 3.) * 3.14159));
    vec3 col = mix(u_color1, u_color2, smoothstep(.2, .8, f));
    col = mix(col, u_color3, smoothstep(.3, .9, r.y) * .6);
    col = mix(col, u_color4, pow(1. - veins, 6.) * .8);
    gl_FragColor = vec4(dither(col), 1.);
}
