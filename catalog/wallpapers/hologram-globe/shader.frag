// Hologram Globe - a sphere drawn as latitude and longitude lines. Drag sideways to turn it.
uniform float u_lines;
uniform float u_spin;

void main() {
    vec2 uv = gl_FragCoord.xy / u_resolution;
    vec2 p = aspect(uv);
    float ar = u_resolution.x / u_resolution.y;
    float t = u_time;
    vec2 c = (p - aspect(vec2(.5))) / min(.4, .42 * ar);
    float r2 = dot(c, c);
    vec3 col = u_color1 + u_color2 * (1. - uv.y) * .6;
    if (r2 < 1.) {
        float z = sqrt(1. - r2);
        vec3 n = vec3(c, z);
        n.yz = rot(.4) * n.yz;
        n.xz = rot(t * .3 * u_spin + (u_touch.x - .5) * 4. * u_touch.z) * n.xz;
        float lon = atan(n.z, n.x), lat = asin(clamp(n.y, -1., 1.));
        float gl = floor(u_lines + .5);
        float l1 = abs(fract(lon / 6.28318 * gl * 2.) - .5) * cos(lat);
        float l2 = abs(fract(lat / 3.14159 * gl) - .5);
        float line = smoothstep(.06, 0., min(l1, l2));
        float land = smoothstep(.5, .55, fbm(n.xz * 2. + n.y * 3. + 7.));
        col += u_color3 * line * .8 + u_color4 * land * .3 + u_color3 * pow(1. - z, 2.) * .8;
    }
    col += u_color3 * .03 / (abs(sqrt(r2) - 1.) + .03);
    col *= .82 + .18 * sin(uv.y * 400. + t * 4.);
    gl_FragColor = vec4(dither(col), 1.);
}
