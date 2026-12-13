// Supernova - a ragged shell of gas around a bright core. Drag to move it.
uniform float u_size;
uniform float u_rays;

void main() {
    vec2 uv = gl_FragCoord.xy / u_resolution;
    vec2 p = aspect(uv);
    float ar = u_resolution.x / u_resolution.y;
    float t = u_time;
    vec2 c = aspect(vec2(.5)) + (aspect(u_touch.xy) - aspect(vec2(.5))) * u_touch.z * .4;
    vec2 d = p - c;
    float r = length(d) / u_size;
    vec2 dir = d / max(length(d), 1e-4);
    vec3 col = u_color1 + stars(p * 60.) * .8;
    float n = fbm(dir * 3. + vec2(r * 2. - t * .15));
    float shell = exp(-pow((r - .36 - .03 * sin(t * .5)) * 9., 2.)) * (.2 + 1.6 * n * n);
    float ry = pow(noise(dir * u_rays * 2. + t * .05), 3.);
    col += u_color2 * shell * 1.1 + u_color3 * shell * shell * .5;
    col += u_color3 * (ry * exp(-r * 3.5) * .9 + exp(-r * 7.) * .35);
    col += u_color4 * .25 * .02 / (r * r + .004);
    gl_FragColor = vec4(dither(col), 1.);
}
