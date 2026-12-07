#extension GL_OES_EGL_image_external : require
#ifdef GL_FRAGMENT_PRECISION_HIGH
precision highp float;
varying highp vec2 uv;
#else
precision mediump float;
varying mediump vec2 uv;
#endif
uniform samplerExternalOES cameraImage;
uniform bool meterOnly;
uniform vec2 sourceTexel;
uniform vec4 crop;
uniform vec4 grade;
uniform float saturation;

const vec3 luma = vec3(.213, .715, .072);

// Read the same four camera texels once for shadow tone and edge detail.
vec4 neighborLuma() {
    vec2 lo = min(crop.xy, crop.xy + crop.zw) + .5*sourceTexel;
    vec2 hi = max(crop.xy, crop.xy + crop.zw) - .5*sourceTexel;
    vec2 dx = vec2(sourceTexel.x, 0.0);
    vec2 dy = vec2(0.0, sourceTexel.y);
    return vec4(dot(texture2D(cameraImage, clamp(uv-dx, lo, hi)).rgb, luma),
                dot(texture2D(cameraImage, clamp(uv+dx, lo, hi)).rgb, luma),
                dot(texture2D(cameraImage, clamp(uv-dy, lo, hi)).rgb, luma),
                dot(texture2D(cameraImage, clamp(uv+dy, lo, hi)).rgb, luma));
}

// Enhance only a transition between two real tones, inside the neighbours' range.
float edgeDetail(float y, float warm, vec4 around) {
    float lit = smoothstep(.16,.36,y) * (1.0 - smoothstep(.75,.94,y));
    float left=around.x, right=around.y, down=around.z, up=around.w;
    float gradient = max(abs(left-right), abs(up-down));
    float edge = smoothstep(.04,.14,gradient);
    float residual = y - .25*(left + right + up + down);
    float change = clamp(.42*residual,-.016,.016) * edge * lit * (1.0-.82*warm);
    float darkest = min(min(left,right),min(up,down));
    float lightest = max(max(left,right),max(up,down));
    return clamp(change, min(0.0,darkest-y), max(0.0,lightest-y));
}

void main() {
    vec3 rgb = texture2D(cameraImage, uv).rgb;
    if (meterOnly) {
        gl_FragColor = vec4(rgb, 1.0);
        return;
    }
    float y = dot(rgb, luma);
    float high = max(rgb.r, max(rgb.g, rgb.b));
    float low = min(rgb.r, min(rgb.g, rgb.b));
    float chroma = high-low;
    float mids = smoothstep(.04,.32,y) * (1.0-smoothstep(.70,.98,y));
    float protectColor = 1.0 - .78*smoothstep(.10,.45,chroma);
    vec3 tint = vec3(grade.x, 0.0, grade.y);
    tint -= vec3(dot(tint, luma));
    vec4 around = vec4(y);
    if (y < .94 && (grade.z > 0.0 || y > .16)) around = neighborLuma();
    // In gently varying shadows estimate illumination separately from the pixel residual.
    // Nearby edges and fine structured texture keep the original local tone.
    vec4 distance = abs(around - vec4(y));
    float variation = max(max(distance.x,distance.y),max(distance.z,distance.w));
    float flatness = 1.0 - smoothstep(.035,.085,variation);
    float shade = 1.0 - smoothstep(.16,.32,y);
    float baseOffset = (dot(around,vec4(.25))-y) * flatness * shade;
    float base = y + .8*baseOffset;
    float lift = grade.z * smoothstep(.035,.21,base) * (1.0-smoothstep(.23,.63,base));
    // Give lifted smooth shadows a small noise allowance; only luminance changes.
    float noiseControl = .24 * clamp(grade.z/.024,0.0,1.0) * baseOffset;
    float shoulder = grade.w * smoothstep(.60,.85,y) * (1.0-smoothstep(.86,1.0,y));
    // Softly taper saturation changes for warm skin-like tones and dark sensor noise.
    float warm = smoothstep(.012,.09,rgb.r-rgb.g) * smoothstep(.005,.06,rgb.g-rgb.b);
    float colorMix = saturation * mids * (1.0 - .85*warm);
    vec3 delta = tint * mids * protectColor * (1.0-.65*warm) + vec3(-shoulder + edgeDetail(y,warm,around)) + (rgb-vec3(y))*colorMix;
    // Fade changes at the gamut boundary. White lights keep their sparkle and blacks stay black.
    float room = smoothstep(0.0,.055,low) * (1.0-smoothstep(.945,1.0,high));
    // Keep the black floor and highlight headroom without metering the lift on the grain.
    float liftRoom = smoothstep(0.0,.055,low+.8*baseOffset) * (1.0-smoothstep(.945,1.0,high));
    gl_FragColor = vec4(clamp(rgb + delta*room + vec3((lift+noiseControl)*liftRoom), 0.0, 1.0), 1.0);
}
