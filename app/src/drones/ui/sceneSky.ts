import * as T from "three";

import type { Point } from "../model/mesh";

/** What a photo is taken over. */
export type Place = "desert" | "clouds";

/** From the aircraft to the sun, over each place. */
export const SUN: Record<Place, Point> = {
  desert: [-0.35, -0.8, 0.5],
  clouds: [-0.55, -0.45, 0.85],
};
export const SUNLIGHT: Record<Place, { color: number; power: number }> = {
  desert: { color: 0xffd9ae, power: 2.7 },
  clouds: { color: 0xfff6e8, power: 2.6 },
};

/** Smooth random hills between 0 and 1. */
const NOISE = `
  float speck(vec2 p) {
    p = fract(p * vec2(123.34, 456.21));
    p += dot(p, p + 45.32);
    return fract(p.x * p.y);
  }
  float hills(vec2 p) {
    vec2 i = floor(p), f = fract(p);
    vec2 u = f * f * f * (f * (f * 6.0 - 15.0) + 10.0);
    return mix(
      mix(speck(i), speck(i + vec2(1, 0)), u.x),
      mix(speck(i + vec2(0, 1)), speck(i + vec2(1, 1)), u.x),
      u.y
    );
  }
  float layers(vec2 p) {
    float sum = 0.0, size = 0.5;
    for (int i = 0; i < 5; i++) {
      sum += size * hills(p);
      p = mat2(1.6, 1.2, -1.2, 1.6) * p + 7.3;
      size *= 0.5;
    }
    return sum;
  }`;

/** Colour of the ground at `p`, with the distance to it in `far`. */
const GROUNDS: Record<Place, string> = {
  desert: `
    float dune(vec2 p, float far) {
      vec2 bent = p + 0.7 * vec2(hills(p * 0.6), hills(p * 0.6 + 9.0));
      float ridge = 1.0 - abs(2.0 * hills(bent * 0.55) - 1.0);
      float ripple = sin(34.0 * (bent.x + 0.35 * bent.y) + 9.0 * hills(p * 1.7));
      return 0.75 * ridge * ridge + 0.0075 * ripple * exp(-far * 0.22);
    }
    vec3 ground(vec2 p, float far) {
      float gap = 0.012;
      float here = dune(p, far);
      vec3 up = normalize(vec3(
        here - dune(p + vec2(gap, 0.0), far),
        here - dune(p + vec2(0.0, gap), far),
        gap
      ));
      float lit = max(0.0, dot(up, sun));
      vec3 sand = mix(vec3(0.36, 0.21, 0.11), vec3(0.56, 0.36, 0.2), here);
      return sand * (vec3(0.16, 0.18, 0.24) + 1.15 * lit);
    }`,
  clouds: `
    vec3 ground(vec2 p, float far) {
      vec2 bent = p * 0.5 + 0.8 * vec2(layers(p * 0.35), layers(p * 0.35 + 5.0));
      float cloud = layers(bent);
      float toSun = layers(bent + 0.09 * sun.xy);
      float cover = smoothstep(0.3, 0.52, cloud);
      vec3 sea = vec3(0.09, 0.17, 0.2);
      float shade = clamp(0.78 + 2.2 * (cloud - toSun), 0.45, 1.05);
      return mix(sea, vec3(0.86, 0.88, 0.9) * shade, cover);
    }`,
};
const HAZE: Record<Place, { low: string; high: string }> = {
  desert: { low: "vec3(0.66, 0.5, 0.36)", high: "vec3(0.3, 0.4, 0.52)" },
  clouds: { low: "vec3(0.78, 0.82, 0.86)", high: "vec3(0.2, 0.38, 0.62)" },
};

const dome = (place: Place, glare: number) =>
  new T.Mesh(
    new T.SphereGeometry(1, 64, 32),
    new T.ShaderMaterial({
      side: T.BackSide,
      depthWrite: false,
      depthTest: false,
      uniforms: {
        sun: { value: new T.Vector3(...SUN[place]).normalize() },
        flown: { value: 0 },
        glare: { value: glare },
      },
      vertexShader: `
        varying vec3 vAt;
        void main() {
          vAt = position;
          gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
        }`,
      fragmentShader: `
        uniform vec3 sun;
        uniform float flown;
        uniform float glare;
        varying vec3 vAt;
        ${NOISE}
        ${GROUNDS[place]}
        void main() {
          vec3 at = normalize(vAt);
          vec3 low = ${HAZE[place].low};
          vec3 color = mix(low, ${HAZE[place].high}, smoothstep(0.0, 0.55, at.z));
          if (at.z < 0.0) {
            float far = 1.6 / max(0.02, -at.z);
            color = ground(at.xy * far - vec2(flown, 0.0), far);
            color = mix(color, low, 1.0 - exp(-0.0035 * far * far));
          }
          color += glare * pow(max(0.0, dot(at, sun)), 300.0);
          gl_FragColor = vec4(color, 1.0);
          #include <tonemapping_fragment>
          #include <colorspace_fragment>
        }`,
    })
  );

/** The ground and sky around an aircraft in flight. */
export function createSky(renderer: T.WebGLRenderer, place: Place) {
  const sky = dome(place, 0);
  sky.renderOrder = -10;
  sky.frustumCulled = false;
  sky.raycast = () => {};
  // Reflections come from the same place, with the sun in it.
  const maker = new T.PMREMGenerator(renderer);
  const room = new T.Scene();
  const around = dome(place, 6);
  around.scale.setScalar(10);
  room.add(around);
  const light = maker.fromScene(room, 0.02);
  maker.dispose();
  around.geometry.dispose();
  around.material.dispose();
  return {
    place,
    sky,
    light: light.texture,
    /** Keeps the dome around the camera, and moves the ground aft. */
    follow(camera: T.PerspectiveCamera, flown: number) {
      sky.position.copy(camera.position);
      sky.scale.setScalar((camera.near + camera.far) / 2);
      sky.material.uniforms.flown.value = flown;
    },
    dispose() {
      sky.geometry.dispose();
      sky.material.dispose();
      light.dispose();
    },
  };
}
