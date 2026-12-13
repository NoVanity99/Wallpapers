// Moire - two sets of rings interfere. One set follows your finger.
uniform float u_density;

void main() {
    vec2 uv = gl_FragCoord.xy / u_resolution;
    vec2 p = aspect(uv);
    float ar = u_resolution.x / u_resolution.y;
    float t = u_time;
    vec2 a = vec2(ar * (.5 + .25 * sin(t * .13)), .5 + .25 * cos(t * .17));
    vec2 b = vec2(ar * (.5 + .25 * cos(t * .11 + 1.)), .5 + .25 * sin(t * .15 + 2.));
    b = mix(b, aspect(u_touch.xy), u_touch.z);
    float f = u_density * 40.;
    float ra = .5 + .5 * sin(length(p - a) * f - t);
    float rb = .5 + .5 * sin(length(p - b) * f + t * .7);
    float m = ra * rb, e = abs(ra - rb);
    vec3 col = mix(u_color1, u_color2, smoothstep(.15, .8, m));
    col = mix(col, u_color3, smoothstep(.5, 1., e) * .6);
    col += u_color4 * pow(m, 6.) * .4;
    gl_FragColor = vec4(dither(col), 1.);
}
