// Drifting Clouds - noise clouds, lit from above, over a two-colour sky.
uniform float u_cover;
uniform float u_soft;

void main() {
    vec2 uv = gl_FragCoord.xy / u_resolution;
    vec2 p = aspect(uv);
    float ar = u_resolution.x / u_resolution.y;
    float t = u_time;
    vec3 col = mix(u_color2, u_color1, smoothstep(0., 1., uv.y));
    vec2 q = vec2(p.x * 1.5 + t * .03 + u_offset * .3, uv.y * 3.);
    float n = fbm(q + vec2(0., fbm(q * .5 + t * .01)));
    float edge = .62 - .2 * u_cover;
    float m = smoothstep(edge, edge + .3 * u_soft, n);
    vec3 cl = mix(u_color4, u_color3, smoothstep(.4, .75, fbm(q + vec2(.03, .18))));
    col = mix(col, cl, m);
    gl_FragColor = vec4(dither(col), 1.);
}
