// 웹과 같은 카메라와 회전축을 쓴다. 몸과 안경은 미리 만든 메시이고 팔만 관절을 따라 변형한다.
export const vertexShader = `
precision highp float;

attribute vec3 position;
attribute vec4 surface;
uniform vec4 headRotation;
uniform vec4 torsoRotation;
uniform float slide;
uniform float breath;
uniform vec2 projection;
uniform mediump int part;
uniform vec3 joints[23];

varying vec3 worldPoint;
varying vec3 localPoint;
varying vec3 worldNormal;

vec3 rotate(vec3 point, vec4 rotation) {
  point.yz = vec2(rotation.y * point.y + rotation.w * point.z,
                  rotation.y * point.z - rotation.w * point.y);
  point.xz = vec2(rotation.x * point.x + rotation.z * point.z,
                  rotation.x * point.z - rotation.z * point.x);
  return point;
}

void main() {
  if (part == 0) {
    gl_Position = vec4(position.xy, .999, 1.);
    return;
  }
  vec3 normal;
  float headWeight;
  if (part == 3) {
    vec3 start = joints[int(surface.x)];
    vec3 end = joints[int(surface.y)];
    vec3 axis = normalize(end - start);
    vec3 reference = abs(axis.z) < .95 ? vec3(0., 0., 1.) : vec3(1., 0., 0.);
    vec3 side = normalize(cross(axis, reference));
    normal = mat3(side, axis, cross(side, axis)) * position;
    localPoint = mix(start, end, surface.z) + normal * surface.w;
    headWeight = 0.;
  } else {
    localPoint = position * .0001;
    normal = surface.xyz;
    headWeight = smoothstep(-.86, -.47, localPoint.y);
    if (part == 2) localPoint += vec3(0., -.05, .022) * slide;
  }

  const vec3 neck = vec3(0., -.55, -.02);
  const vec3 waist = vec3(0., -1.7, 0.);
  vec3 torso = rotate(localPoint - waist, torsoRotation) + waist;
  vec3 head = rotate(localPoint - neck, headRotation) + neck;
  worldPoint = mix(torso, head, headWeight);
  worldPoint.y += breath;
  worldNormal = mix(rotate(normal, torsoRotation), rotate(normal, headRotation), headWeight);
  float depth = 3.4 - worldPoint.z;
  gl_Position = vec4((worldPoint.xy + vec2(0., .42)) * projection, depth - 1., depth);
}
`;

export const fragmentShader = `
precision highp float;
uniform mediump int part;
uniform vec2 resolution;
uniform vec4 headRotation;
uniform float slide;
uniform float time;
uniform float pulse;
varying vec3 worldPoint;
varying vec3 localPoint;
varying vec3 worldNormal;

float squaredLength(vec2 point) {
  return dot(point, point);
}

vec3 backdrop(vec2 uv) {
  vec2 pink = vec2(resolution.x / resolution.y * .78 + .08 * sin(time * .23), .55 + .06 * cos(time * .19));
  vec2 blue = vec2(-.75 + .07 * cos(time * .17), -.55);
  vec3 color = mix(vec3(.8, .83, .975), vec3(.925, .912, .988), smoothstep(-1., .9, uv.y));
  color = mix(color, vec3(1., .82, .93), .8 * exp(-squaredLength(uv - pink) * 1.1));
  color = mix(color, vec3(.7, .84, 1.), .75 * exp(-squaredLength(uv - blue) * 1.3));
  return mix(color, vec3(1.), .55 * exp(-squaredLength(uv - vec2(0., .25)) * .9));
}

vec3 studio(vec3 direction) {
  vec3 color = mix(vec3(.6, .65, .93), vec3(.97, .95, 1.), smoothstep(-.7, .8, direction.y));
  color = mix(color, vec3(1., .8, .93), smoothstep(.1, 1., direction.x) * .55);
  float key = dot(direction, normalize(vec3(-.55, .6, .58)));
  color += vec3(1.7) * smoothstep(.9, .965, key);
  float strip = 1. - smoothstep(0., .07, abs(direction.x - .72));
  strip *= smoothstep(-.35, .05, direction.y) * (1. - smoothstep(.45, .85, direction.y));
  color += vec3(1.2, 1.05, 1.3) * strip * step(-.5, direction.z);
  color += vec3(.8) * smoothstep(.86, .99, direction.y);
  vec2 window = abs(direction.xy - vec2(-.2, .25));
  float light = (1. - smoothstep(.12, .17, window.x)) * (1. - smoothstep(.16, .2, window.y));
  return color + vec3(1.3) * light * step(.2, direction.z);
}

vec3 headDirection(vec3 direction) {
  vec4 rotation = headRotation;
  direction.xz = vec2(rotation.x * direction.x - rotation.z * direction.z,
                      rotation.z * direction.x + rotation.x * direction.z);
  direction.yz = vec2(rotation.y * direction.y - rotation.w * direction.z,
                      rotation.w * direction.y + rotation.y * direction.z);
  return direction;
}

// 굴절된 광선과 머리 안 타원체의 교점을 한 번만 계산한다.
vec3 brain(vec3 color, vec3 ray) {
  const vec3 radii = vec3(.25, .16, .28);
  vec3 origin = (localPoint - vec3(0., .24, -.03)) / radii;
  vec3 direction = normalize(ray / radii);
  float closest = max(0., -dot(origin, direction));
  vec3 offset = origin + closest * direction;
  float radiusSquared = dot(offset, offset);
  if (radiusSquared < 1.) {
    vec3 hit = offset - direction * sqrt(1. - radiusSquared);
    vec3 normal = normalize(hit / radii);
    float diffuse = max(0., dot(normal, normalize(vec3(-.45, .55, .7))));
    vec3 pink = mix(vec3(.90, .52, .66), vec3(1., .76, .84), diffuse * .75 + .25);
    vec3 folds = sin(hit * radii * 42. + sin(hit.yzx * radii.yzx * 32.) * 1.8);
    pink *= .9 + .1 * smoothstep(0., .4, abs(folds.x * folds.y * folds.z));
    color = mix(color, pink * (1. + pulse * .3), .58 * smoothstep(0., .6, dot(normal, -ray)));
  }
  return color + vec3(1., .52, .68) * (.066 + pulse * .18) * exp(-radiusSquared);
}

vec3 lenses(vec3 color, vec3 ray) {
  if (ray.z >= -.001) return color;
  float distance = (.446 + .022 * slide - localPoint.z) / ray.z;
  if (distance >= 0.) return color;
  vec2 hit = localPoint.xy + ray.xy * distance;
  hit.y += .05 * slide;
  vec2 edge = abs(vec2(abs(hit.x) - .155, hit.y + .01)) - vec2(.07, .03);
  float coverage = 1. - smoothstep(.016, .022, length(max(edge, 0.)));
  float stripe = hit.y + hit.x * .36 + ray.x * .18;
  float glint = 1. - smoothstep(.003, .019, abs(stripe));
  vec3 coated = mix(color, vec3(.58, .75, .9), .14);
  return mix(color, mix(coated, vec3(.96, .98, 1.), .32 * glint), coverage);
}

void main() {
  vec2 uv = (gl_FragCoord.xy * 2. - resolution) / resolution.y;
  if (part == 0) {
    gl_FragColor = vec4(backdrop(uv), 1.);
    return;
  }
  vec3 ray = normalize(worldPoint - vec3(0., -.42, 3.4));
  vec3 normal = normalize(worldNormal);
  vec3 reflected = reflect(ray, normal);
  float facing = clamp(dot(normal, -ray), 0., 1.);
  vec3 light = normalize(vec3(-.45, .6, .66));
  float diffuse = max(0., dot(normal, light));
  vec3 color;
  if (part == 2) {
    color = vec3(1., .294, .129) * (.62 + .5 * diffuse);
    color = mix(color, studio(reflected), .072 + .528 * pow(1. - facing, 5.));
    color += vec3(.55) * pow(max(0., dot(reflected, light)), 50.);
    vec2 pin = vec2(abs(localPoint.x) - .252, localPoint.y + .05 * slide - .026);
    color = mix(vec3(.94, .82, .66) * (.66 + .42 * diffuse), color, smoothstep(.005, .011, length(pin)));
  } else {
    float thickness = .78 * facing;
    vec3 inner = backdrop(uv - normal.xy * .32) * exp(-thickness * vec3(.58, .27, .05));
    bool isHead = part == 1 && localPoint.y > -.5;
    if (isHead) inner = brain(inner, headDirection(refract(ray, normal, 1. / 1.16)));
    inner = mix(inner, vec3(.86, .89, 1.), (1. - exp(-thickness * .8)) * .42);
    inner *= .86 + .17 * diffuse;
    inner += vec3(.09, .095, .1) * pow(diffuse, 10.);
    float fresnel = .045 + .955 * pow(1. - facing, 3.4);
    color = mix(inner, studio(reflected), fresnel);
    vec3 hue = vec3(0., .33, .67) + facing * 1.5 + normal.y * .5 + normal.x * .3 + time * .03;
    color += (.5 + .5 * cos(6.2832 * hue)) * fresnel * (1. - fresnel) * .55;
    color += vec3(.9) * pow(max(dot(reflected, normalize(vec3(-.5, .62, .6))), 0.), 160.);
    if (isHead) color = lenses(color, headDirection(ray));
  }
  gl_FragColor = vec4(color, 1.);
}
`;
