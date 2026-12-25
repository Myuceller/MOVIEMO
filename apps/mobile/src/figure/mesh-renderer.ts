import { toByteArray } from "base64-js";
import type { ExpoWebGLRenderingContext } from "expo-gl";
import { createArmMesh } from "./arm-mesh";
import { shoulder } from "./arm-pose";
import type { FigureFrame } from "./figure-motion";
import { vertexShader, fragmentShader } from "./figure-shaders";
import model from "./figure-mesh.json";

const background = 0;
const body = 1;
const glasses = 2;
const arm = 3;

export function createMeshRenderer(gl: ExpoWebGLRenderingContext) {
  const program = gl.createProgram();
  if (!program) throw new Error("3D 프로그램을 만들 수 없어요.");
  const buffers: WebGLBuffer[] = [];

  function destroy() {
    for (const buffer of buffers) gl.deleteBuffer(buffer);
    gl.deleteProgram(program);
  }

  function attachShader(type: number, source: string) {
    const shader = gl.createShader(type);
    if (!shader) throw new Error("셰이더를 만들 수 없어요.");
    gl.shaderSource(shader, source);
    gl.compileShader(shader);
    gl.attachShader(program, shader);
    gl.deleteShader(shader);
  }

  function upload(target: number, data: Float32Array | Uint16Array | Uint8Array) {
    const buffer = gl.createBuffer();
    if (!buffer) throw new Error("3D 버퍼를 만들 수 없어요.");
    buffers.push(buffer);
    gl.bindBuffer(target, buffer);
    gl.bufferData(target, data, gl.STATIC_DRAW);
    return buffer;
  }

  function uploadModel(mesh: typeof model.body) {
    const indices = toByteArray(mesh.indices);
    return {
      vertices: upload(gl.ARRAY_BUFFER, toByteArray(mesh.vertices)),
      indices: upload(gl.ELEMENT_ARRAY_BUFFER, indices),
      count: indices.byteLength / Uint16Array.BYTES_PER_ELEMENT,
    };
  }

  try {
    attachShader(gl.VERTEX_SHADER, vertexShader);
    attachShader(gl.FRAGMENT_SHADER, fragmentShader);
    gl.linkProgram(program);
    if (!gl.getProgramParameter(program, gl.LINK_STATUS)) {
      throw new Error(gl.getProgramInfoLog(program) || "셰이더를 연결할 수 없어요.");
    }
    gl.useProgram(program);
    const position = gl.getAttribLocation(program, "position");
    const surface = gl.getAttribLocation(program, "surface");
    const uniform = (name: string) => gl.getUniformLocation(program, name);
    const part = uniform("part");
    const headRotation = uniform("headRotation");
    const torsoRotation = uniform("torsoRotation");
    const time = uniform("time");
    const breath = uniform("breath");
    const slide = uniform("slide");
    const pulse = uniform("pulse");
    const joints = uniform("joints[0]");
    const jointPositions = new Float32Array(23 * 3);
    jointPositions.set(shoulder);
    let previousHand = -1;
    const screen = upload(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]));
    const bodyMesh = uploadModel(model.body);
    const glassesMesh = uploadModel(model.glasses);
    const armMesh = createArmMesh();
    const armVertices = upload(gl.ARRAY_BUFFER, armMesh.vertices);
    const armIndices = upload(gl.ELEMENT_ARRAY_BUFFER, armMesh.indices);
    const width = gl.drawingBufferWidth;
    const height = gl.drawingBufferHeight;
    const focalLength = 2.2 * (width / height > 1.05 ? 1 : 1.22);
    gl.viewport(0, 0, width, height);
    gl.uniform2f(uniform("resolution"), width, height);
    gl.uniform2f(uniform("projection"), focalLength * height / width, focalLength);
    gl.enable(gl.DEPTH_TEST);
    gl.enable(gl.CULL_FACE);
    gl.enableVertexAttribArray(position);

    function drawModel(material: number, mesh: typeof bodyMesh) {
      gl.uniform1i(part, material);
      gl.bindBuffer(gl.ARRAY_BUFFER, mesh.vertices);
      // xyz 좌표와 정규화한 법선이 각각 16비트 정수 세 개씩 들어 있다.
      gl.vertexAttribPointer(position, 3, gl.SHORT, false, 12, 0);
      gl.vertexAttribPointer(surface, 3, gl.SHORT, true, 12, 6);
      gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, mesh.indices);
      gl.drawElements(gl.TRIANGLES, mesh.count, gl.UNSIGNED_SHORT, 0);
    }

    function draw(frame: FigureFrame) {
      gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
      gl.uniform1f(time, frame.time);
      gl.uniform1f(slide, frame.slide);
      gl.uniform1f(pulse, frame.pulse);
      gl.uniform1f(breath, frame.breath);
      const { yaw, pitch, armPose } = frame;
      gl.uniform4f(headRotation, Math.cos(yaw), Math.cos(pitch), Math.sin(yaw), Math.sin(pitch));
      const lean = yaw * 0.22;
      const tilt = pitch * 0.22;
      gl.uniform4f(torsoRotation, Math.cos(lean), Math.cos(tilt), Math.sin(lean), Math.sin(tilt));
      if (frame.hand > 0 || previousHand !== frame.hand) {
        jointPositions.set(armPose.E, 3);
        jointPositions.set(armPose.W, 6);
        jointPositions.set(armPose.joints, 9);
        gl.uniform3fv(joints, jointPositions);
        previousHand = frame.hand;
      }

      gl.uniform1i(part, background);
      gl.bindBuffer(gl.ARRAY_BUFFER, screen);
      gl.disableVertexAttribArray(surface);
      gl.vertexAttribPointer(position, 2, gl.FLOAT, false, 0, 0);
      gl.drawArrays(gl.TRIANGLES, 0, 3);
      gl.enableVertexAttribArray(surface);
      drawModel(glasses, glassesMesh);
      drawModel(body, bodyMesh);
      gl.uniform1i(part, arm);
      gl.bindBuffer(gl.ARRAY_BUFFER, armVertices);
      gl.vertexAttribPointer(position, 3, gl.FLOAT, false, 28, 0);
      gl.vertexAttribPointer(surface, 4, gl.FLOAT, false, 28, 12);
      gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, armIndices);
      gl.drawElements(gl.TRIANGLES, armMesh.indices.length, gl.UNSIGNED_SHORT, 0);
    }

    return { draw, destroy };
  } catch (error) {
    destroy();
    throw error;
  }
}
