
#undef main
uniform vec4 u_adjust; // brightness, contrast, saturation, vignette (per-wallpaper user settings)
uniform vec2 u_fx;     // x = hue rotation in radians (per wallpaper), y = dimming, 0 none .. 1 black (app setting)

void main() {
    wallpaperMain();
    vec3 c = gl_FragColor.rgb;
    if (u_fx.x != 0.) {
        // turn the colour around the grey axis
        vec3 k = vec3(.57735);
        float ca = cos(u_fx.x);
        c = c * ca + cross(k, c) * sin(u_fx.x) + k * dot(k, c) * (1. - ca);
    }
    c = (c - .5) * u_adjust.y + .5;
    c = mix(vec3(dot(c, vec3(.299, .587, .114))), c, u_adjust.z) * u_adjust.x;
    vec2 v = gl_FragCoord.xy / u_resolution - .5;
    c *= 1. - u_adjust.w * dot(v, v) * 2.;
    gl_FragColor = vec4(clamp(c, 0., 1.) * (1. - u_fx.y), 1.);
}
