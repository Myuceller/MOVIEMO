// 관절 위치가 바뀌어도 같은 정점을 재사용한다. 각 정점에 캡슐의 법선, 두 관절 번호,
// 시작/끝 구분과 반지름을 저장하고 실제 위치는 정점 셰이더에서 구한다.
export function createArmMesh() {
  const vertices: number[] = [];
  const indices: number[] = [];
  const sides = 16;
  const capSteps = 4;

  function addBone(start: number, end: number, startRadius: number, endRadius: number) {
    for (let ring = 0; ring <= 2 * capSteps + 1; ring++) {
      const endpoint = ring > capSteps ? 1 : 0;
      const latitude = (ring - capSteps - endpoint) * Math.PI / (2 * capSteps);
      const radius = endpoint ? endRadius : startRadius;
      const first = vertices.length / 7;
      for (let side = 0; side < sides; side++) {
        const angle = side * 2 * Math.PI / sides;
        vertices.push(
          Math.cos(latitude) * Math.cos(angle),
          Math.sin(latitude),
          Math.cos(latitude) * Math.sin(angle),
          start, end, endpoint, radius,
        );
        if (ring === 0) continue;
        const current = first + side;
        const next = first + (side + 1) % sides;
        if (ring > 1) indices.push(current - sides, current, next - sides);
        if (ring <= 2 * capSteps) indices.push(next - sides, current, next);
      }
    }
  }

  addBone(0, 1, 0.2, 0.155);
  addBone(1, 2, 0.155, 0.076);
  const fingerRadii = [0.033, 0.029, 0.031, 0.029, 0.025];
  fingerRadii.forEach((radius, finger) => {
    const base = 3 + finger * 4;
    addBone(base, base + 1, radius * 1.55, radius * 1.4);
    addBone(base + 1, base + 2, radius * 1.06, radius * 0.96);
    addBone(base + 2, base + 3, radius * 0.96, radius * 0.8);
  });
  return { vertices: new Float32Array(vertices), indices: new Uint16Array(indices) };
}
