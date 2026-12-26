// Le visage de l'avatar, dessiné par la carte graphique. Chaque direction du regard est une image. Entre quatre directions,
// chacune est déformée selon le vrai mouvement du visage, puis elles sont mêlées : un seul visage, jamais dédoublé.
const COLUMNS = 17;
const ROWS = 9;
/** Une case du visage dans l'image entière, et le nombre de cases d'une planche. */
const WIDTH = 306;
const SHEET = { columns: 6, rows: 3 };
const FADE = 16;
/** Le mouvement est la somme de 15 mouvements simples, connus sur une grille de 52 x 53 points. */
const PARTS = 15;
const GRID = [51, 52];
const POINTS = (GRID[0] + 1) * (GRID[1] + 1);

const VERTEX = `
attribute vec2 point;
attribute vec4 flow;
uniform vec2 size, share;
varying vec2 first, second, third, fourth, here;
void main() {
  vec2 across = flow.xy, down = flow.zw;
  here = point;
  first = point - share.x * across - share.y * down;
  second = point - (share.x - 1.) * across - share.y * down;
  third = point - share.x * across - (share.y - 1.) * down;
  fourth = point - (share.x - 1.) * across - (share.y - 1.) * down;
  gl_Position = vec4(point.x / size.x * 2. - 1., 1. - point.y / size.y * 2., 0., 1.);
}`;

const FRAGMENT = `
precision highp float;
uniform sampler2D upper, lower;
uniform vec2 size, sheet, left, right;
uniform vec4 weights;
uniform float fade;
varying vec2 first, second, third, fourth, here;
vec4 look(sampler2D image, vec2 corner, vec2 at) {
  return texture2D(image, (corner + clamp(at, vec2(.5), size - .5)) / sheet);
}
void main() {
  vec4 color = look(upper, left, first) * weights.x + look(upper, right, second) * weights.y
    + look(lower, left, third) * weights.z + look(lower, right, fourth) * weights.w;
  vec2 edge = min(here, size - here);
  float inside = clamp(min(edge.x, edge.y) / fade, 0., 1.);
  gl_FragColor = color * inside * inside * (3. - 2. * inside);
}`;

const ease = (value) => {
  const share = Math.min(1, Math.max(0, (value - 0.12) / 0.76));
  return share * share * (3 - 2 * share);
};

/** Rend null si la carte graphique manque ou ne convient pas. */
export const createFace = (sheets, data) => {
  const canvas = document.createElement("canvas");
  const { naturalWidth: sheetWidth, naturalHeight: sheetHeight } = sheets[0];
  const [width, height] = [sheetWidth / SHEET.columns, sheetHeight / SHEET.rows];
  canvas.width = width;
  canvas.height = height;
  const gl = canvas.getContext("webgl", { antialias: false, depth: false, preserveDrawingBuffer: true });
  if (!gl || Math.max(sheetWidth, sheetHeight) > gl.getParameter(gl.MAX_TEXTURE_SIZE)) {
    return null;
  }

  const program = gl.createProgram();
  for (const [type, source] of [
    [gl.VERTEX_SHADER, VERTEX],
    [gl.FRAGMENT_SHADER, FRAGMENT],
  ]) {
    const shader = gl.createShader(type);
    gl.shaderSource(shader, source);
    gl.compileShader(shader);
    gl.attachShader(program, shader);
  }
  gl.linkProgram(program);
  if (!gl.getProgramParameter(program, gl.LINK_STATUS)) {
    return null;
  }
  gl.useProgram(program);
  const uniform = (name) => gl.getUniformLocation(program, name);
  const [share, left, right, weights] = ["share", "left", "right", "weights"].map(uniform);
  gl.uniform1i(uniform("upper"), 0);
  gl.uniform1i(uniform("lower"), 1);
  gl.uniform2f(uniform("size"), width, height);
  gl.uniform2f(uniform("sheet"), sheetWidth, sheetHeight);
  gl.uniform1f(uniform("fade"), (FADE * width) / WIDTH);
  gl.viewport(0, 0, width, height);
  gl.clearColor(0, 0, 0, 0);

  const points = new Float32Array(POINTS * 2);
  const triangles = [];
  for (let y = 0; y <= GRID[1]; y++) {
    for (let x = 0; x <= GRID[0]; x++) {
      const point = y * (GRID[0] + 1) + x;
      points.set([(x / GRID[0]) * width, (y / GRID[1]) * height], 2 * point);
      if (x < GRID[0] && y < GRID[1]) {
        const below = point + GRID[0] + 1;
        triangles.push(point, point + 1, below, point + 1, below + 1, below);
      }
    }
  }
  const send = (name, size, values, usage) => {
    gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer());
    gl.bufferData(gl.ARRAY_BUFFER, values, usage);
    const place = gl.getAttribLocation(program, name);
    gl.enableVertexAttribArray(place);
    gl.vertexAttribPointer(place, size, gl.FLOAT, false, 0, 0);
  };
  send("point", 2, points, gl.STATIC_DRAW);
  // La grille du mouvement reste la dernière choisie : chaque image la remplit de nouveau.
  const flow = new Float32Array(POINTS * 4);
  send("flow", 4, flow, gl.DYNAMIC_DRAW);
  gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, gl.createBuffer());
  gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, new Uint16Array(triangles), gl.STATIC_DRAW);

  gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, true);
  const textures = sheets.map((sheet) => {
    const texture = gl.createTexture();
    gl.bindTexture(gl.TEXTURE_2D, texture);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, sheet);
    for (const side of [gl.TEXTURE_WRAP_S, gl.TEXTURE_WRAP_T]) {
      gl.texParameteri(gl.TEXTURE_2D, side, gl.CLAMP_TO_EDGE);
    }
    for (const filter of [gl.TEXTURE_MIN_FILTER, gl.TEXTURE_MAG_FILTER]) {
      gl.texParameteri(gl.TEXTURE_2D, filter, gl.LINEAR);
    }
    return texture;
  });

  const amounts = new Float32Array(data, 0, COLUMNS * ROWS * PARTS);
  const moves = new Int8Array(data, amounts.byteLength + COLUMNS * ROWS * 4 * 2);
  const amountAt = (column, row, part) => amounts[(row * COLUMNS + column) * PARTS + part] * (width / WIDTH);
  const corner = (column) => [(column % SHEET.columns) * width, Math.floor(column / SHEET.columns) * height];

  return (x, y) => {
    // L'appareil peut reprendre sa carte graphique : le visage passe alors au simple fondu.
    if (gl.isContextLost()) {
      return null;
    }
    const [column, row] = [Math.min(COLUMNS - 2, Math.floor(x)), Math.min(ROWS - 2, Math.floor(y))];
    const [across, down] = [x - column, y - row];
    flow.fill(0);
    for (let part = 0; part < PARTS; part++) {
      const above = (1 - across) * amountAt(column, row, part) + across * amountAt(column + 1, row, part);
      const below = (1 - across) * amountAt(column, row + 1, part) + across * amountAt(column + 1, row + 1, part);
      const amount = (1 - down) * above + down * below;
      for (let i = 0; i < flow.length; i++) {
        flow[i] += amount * moves[part * flow.length + i];
      }
    }
    gl.bufferSubData(gl.ARRAY_BUFFER, 0, flow);
    for (const [unit, texture] of [
      [gl.TEXTURE0, textures[row]],
      [gl.TEXTURE1, textures[row + 1]],
    ]) {
      gl.activeTexture(unit);
      gl.bindTexture(gl.TEXTURE_2D, texture);
    }
    const [toRight, toBottom] = [ease(across), ease(down)];
    gl.uniform2f(share, across, down);
    gl.uniform2f(left, ...corner(column));
    gl.uniform2f(right, ...corner(column + 1));
    gl.uniform4f(weights, (1 - toRight) * (1 - toBottom), toRight * (1 - toBottom), (1 - toRight) * toBottom, toRight * toBottom);
    gl.clear(gl.COLOR_BUFFER_BIT);
    gl.drawElements(gl.TRIANGLES, triangles.length, gl.UNSIGNED_SHORT, 0);
    return canvas;
  };
};
