// Pulsar - beams from a spinning star, with pulses running outward. Drag sideways to turn it.
uniform float u_beams;
uniform float u_spin;

void main() {
    vec2 uv = gl_FragCoord.xy / u_resolution;
    vec2 p = aspect(uv);
    float ar = u_resolution.x / u_resolution.y;
    float t = u_time;
    vec2 d = p - aspect(vec2(.5));
    float r = length(d);
    float a = atan(d.y, d.x) + t * u_spin + u_touch.z * (u_touch.x - .5) * 4.;
    vec3 col = u_color1 + stars(p * 60.) * .7;
    float beam = pow(abs(cos(a * floor(u_beams + .5) * .5)), 40.);
    col += u_color3 * beam * exp(-r * 2.) * 1.3;
    col += u_color2 * exp(-r * 6.) * .6 * (.7 + .3 * sin(t * 8.));
    col += u_color2 * pow(.5 + .5 * sin(r * 40. - t * 6.), 8.) * exp(-r * 4.) * .3;
    col += u_color4 * .004 / (r * r + .0006);
    gl_FragColor = vec4(dither(col), 1.);
}
