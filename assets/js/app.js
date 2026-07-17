let gridSize = 64;
const WORKGROUP_SIZE = 8;

const canvas = document.querySelector("canvas");
const status = document.querySelector("#status");
const statusDot = document.querySelector("#status-dot");
const errorBox = document.querySelector("#error");
const toggleButton = document.querySelector("#toggle");
const stepButton = document.querySelector("#step");
const randomizeButton = document.querySelector("#randomize");
const speedInput = document.querySelector("#speed");
const speedOutput = document.querySelector("#speed-output");
const generationOutput = document.querySelector("#generation");
const patternSelect = document.querySelector("#pattern");
const placePatternButton = document.querySelector("#place-pattern");
const gridSizeSelect = document.querySelector("#grid-size");
const gridOutput = document.querySelector("#grid-output");
const themeSelect = document.querySelector("#theme");
const cellColorInput = document.querySelector("#cell-color");
const boardColorInput = document.querySelector("#board-color");
const liveCellsOutput = document.querySelector("#live-cells");
const populationOutput = document.querySelector("#population");
const simulationRateOutput = document.querySelector("#simulation-rate");
const frameRateOutput = document.querySelector("#frame-rate");
const elapsedOutput = document.querySelector("#elapsed");

const THEMES = {
  ocean: { cell: "#42ddff", board: "#030814" },
  neon: { cell: "#ff58e6", board: "#09010f" },
  sunset: { cell: "#ffb35c", board: "#17070a" },
  mono: { cell: "#eeeeee", board: "#080808" },
};

const PATTERNS = {
  glider: [[1, 0], [2, 1], [0, 2], [1, 2], [2, 2]],
  lwss: [[1, 0], [4, 0], [0, 1], [0, 2], [4, 2], [0, 3], [1, 3], [2, 3], [3, 3]],
  pulsar: [
    [2, 0], [3, 0], [4, 0], [8, 0], [9, 0], [10, 0],
    [0, 2], [5, 2], [7, 2], [12, 2], [0, 3], [5, 3], [7, 3], [12, 3],
    [0, 4], [5, 4], [7, 4], [12, 4], [2, 5], [3, 5], [4, 5], [8, 5], [9, 5], [10, 5],
    [2, 7], [3, 7], [4, 7], [8, 7], [9, 7], [10, 7],
    [0, 8], [5, 8], [7, 8], [12, 8], [0, 9], [5, 9], [7, 9], [12, 9],
    [0, 10], [5, 10], [7, 10], [12, 10], [2, 12], [3, 12], [4, 12], [8, 12], [9, 12], [10, 12],
  ],
  gosper: [
    [24, 0], [22, 1], [24, 1], [12, 2], [13, 2], [20, 2], [21, 2], [34, 2], [35, 2],
    [11, 3], [15, 3], [20, 3], [21, 3], [34, 3], [35, 3], [0, 4], [1, 4], [10, 4],
    [16, 4], [20, 4], [21, 4], [0, 5], [1, 5], [10, 5], [14, 5], [16, 5], [17, 5],
    [22, 5], [24, 5], [10, 6], [16, 6], [24, 6], [11, 7], [15, 7], [12, 8], [13, 8],
  ],
  acorn: [[1, 0], [3, 1], [0, 2], [1, 2], [4, 2], [5, 2], [6, 2]],
};

let running = true;
let generation = 0;
let interval = 100;
let lastUpdate = 0;
let stepRequested = false;
let editingReady = false;
let pointerDown = false;
let paintValue = 1;
let clearColor = { r: 0.01, g: 0.03, b: 0.08, a: 1 };
let statisticsStartedAt = performance.now();
let lastStatisticsAt = performance.now();
let generationAtLastSample = 0;
let framesSinceSample = 0;
let statisticsPending = false;
let statisticsVersion = 0;

try {
  if (!navigator.gpu) throw new Error("WebGPU is not available in this browser. Please use the latest version of Chrome or Edge.");

  const adapter = await navigator.gpu.requestAdapter();
  if (!adapter) throw new Error("No compatible GPU adapter was found. Check that hardware acceleration is enabled in your browser.");

  const device = await adapter.requestDevice();
  device.lost.then((info) => showError(`The GPU device was lost: ${info.message}`));

  const context = canvas.getContext("webgpu");
  const canvasFormat = navigator.gpu.getPreferredCanvasFormat();
  context.configure({ device, format: canvasFormat, alphaMode: "opaque" });

  const vertices = new Float32Array([
    -0.8, -0.8, 0.8, -0.8, 0.8, 0.8,
    -0.8, -0.8, 0.8, 0.8, -0.8, 0.8,
  ]);
  const vertexBuffer = device.createBuffer({
    label: "Cell vertices",
    size: vertices.byteLength,
    usage: GPUBufferUsage.VERTEX | GPUBufferUsage.COPY_DST,
  });
  device.queue.writeBuffer(vertexBuffer, 0, vertices);

  const uniformArray = new Float32Array([gridSize, gridSize]);
  const uniformBuffer = device.createBuffer({
    label: "Grid uniforms",
    size: uniformArray.byteLength,
    usage: GPUBufferUsage.UNIFORM | GPUBufferUsage.COPY_DST,
  });
  device.queue.writeBuffer(uniformBuffer, 0, uniformArray);

  const colorArray = new Float32Array([0.26, 0.87, 1, 1]);
  const colorBuffer = device.createBuffer({
    label: "Cell color",
    size: colorArray.byteLength,
    usage: GPUBufferUsage.UNIFORM | GPUBufferUsage.COPY_DST,
  });
  device.queue.writeBuffer(colorBuffer, 0, colorArray);

  let cellStateArray = new Uint32Array(gridSize * gridSize);
  let cellStateStorage = [0, 1].map((index) => device.createBuffer({
    label: `Cell state ${index}`,
    size: cellStateArray.byteLength,
    usage: GPUBufferUsage.STORAGE | GPUBufferUsage.COPY_DST | GPUBufferUsage.COPY_SRC,
  }));

  const bindGroupLayout = device.createBindGroupLayout({
    label: "Cell bind group layout",
    entries: [
      {
        binding: 0,
        visibility: GPUShaderStage.VERTEX | GPUShaderStage.FRAGMENT | GPUShaderStage.COMPUTE,
        buffer: {},
      },
      { binding: 1, visibility: GPUShaderStage.VERTEX | GPUShaderStage.COMPUTE, buffer: { type: "read-only-storage" } },
      { binding: 2, visibility: GPUShaderStage.COMPUTE, buffer: { type: "storage" } },
      { binding: 3, visibility: GPUShaderStage.FRAGMENT, buffer: {} },
    ],
  });
  const pipelineLayout = device.createPipelineLayout({ bindGroupLayouts: [bindGroupLayout] });
  function createBindGroups() {
    return [
    device.createBindGroup({
      layout: bindGroupLayout,
      entries: [
        { binding: 0, resource: { buffer: uniformBuffer } },
        { binding: 1, resource: { buffer: cellStateStorage[0] } },
        { binding: 2, resource: { buffer: cellStateStorage[1] } },
        { binding: 3, resource: { buffer: colorBuffer } },
      ],
    }),
    device.createBindGroup({
      layout: bindGroupLayout,
      entries: [
        { binding: 0, resource: { buffer: uniformBuffer } },
        { binding: 1, resource: { buffer: cellStateStorage[1] } },
        { binding: 2, resource: { buffer: cellStateStorage[0] } },
        { binding: 3, resource: { buffer: colorBuffer } },
      ],
    }),
    ];
  }
  let bindGroups = createBindGroups();

  const cellShaderModule = device.createShaderModule({
    label: "Cell rendering shader",
    code: `
      struct VertexInput { @location(0) pos: vec2f }
      struct VertexOutput { @builtin(position) pos: vec4f, @location(0) cell: vec2f }
      @group(0) @binding(0) var<uniform> grid: vec2f;
      @group(0) @binding(1) var<storage> cellState: array<u32>;
      @group(0) @binding(3) var<uniform> cellColor: vec4f;

      @vertex
      fn vertexMain(input: VertexInput, @builtin(instance_index) instance: u32) -> VertexOutput {
        let cell = vec2f(f32(instance % u32(grid.x)), floor(f32(instance) / grid.x));
        let state = f32(cellState[instance]);
        let cellOffset = cell / grid * 2.0;
        let gridPos = (input.pos * state + 1.0) / grid - 1.0 + cellOffset;
        var output: VertexOutput;
        output.pos = vec4f(gridPos, 0.0, 1.0);
        output.cell = cell;
        return output;
      }

      @fragment
      fn fragmentMain(input: VertexOutput) -> @location(0) vec4f {
        return cellColor;
      }
    `,
  });

  const simulationShaderModule = device.createShaderModule({
    label: "Life simulation shader",
    code: `
      @group(0) @binding(0) var<uniform> grid: vec2f;
      @group(0) @binding(1) var<storage> cellStateIn: array<u32>;
      @group(0) @binding(2) var<storage, read_write> cellStateOut: array<u32>;

      fn cellIndex(cell: vec2u) -> u32 {
        return (cell.y % u32(grid.y)) * u32(grid.x) + (cell.x % u32(grid.x));
      }
      fn cellActive(x: u32, y: u32) -> u32 {
        return cellStateIn[cellIndex(vec2u(x, y))];
      }
      @compute @workgroup_size(${WORKGROUP_SIZE}, ${WORKGROUP_SIZE})
      fn computeMain(@builtin(global_invocation_id) cell: vec3u) {
        let neighbors = cellActive(cell.x + 1, cell.y + 1) +
          cellActive(cell.x + 1, cell.y) + cellActive(cell.x + 1, cell.y - 1) +
          cellActive(cell.x, cell.y - 1) + cellActive(cell.x - 1, cell.y - 1) +
          cellActive(cell.x - 1, cell.y) + cellActive(cell.x - 1, cell.y + 1) +
          cellActive(cell.x, cell.y + 1);
        let i = cellIndex(cell.xy);
        switch neighbors {
          case 2: { cellStateOut[i] = cellStateIn[i]; }
          case 3: { cellStateOut[i] = 1; }
          default: { cellStateOut[i] = 0; }
        }
      }
    `,
  });

  const cellPipeline = device.createRenderPipeline({
    label: "Cell pipeline",
    layout: pipelineLayout,
    vertex: {
      module: cellShaderModule,
      entryPoint: "vertexMain",
      buffers: [{ arrayStride: 8, attributes: [{ format: "float32x2", offset: 0, shaderLocation: 0 }] }],
    },
    fragment: { module: cellShaderModule, entryPoint: "fragmentMain", targets: [{ format: canvasFormat }] },
  });
  const simulationPipeline = device.createComputePipeline({
    label: "Simulation pipeline",
    layout: pipelineLayout,
    compute: { module: simulationShaderModule, entryPoint: "computeMain" },
  });

  function randomize() {
    for (let i = 0; i < cellStateArray.length; i++) cellStateArray[i] = Math.random() > 0.65 ? 1 : 0;
    generation = 0;
    for (const buffer of cellStateStorage) device.queue.writeBuffer(buffer, 0, cellStateArray);
    editingReady = !running;
    generationOutput.textContent = generation.toLocaleString("en-US");
    resetStatistics();
  }

  function placePattern() {
    running = false;
    toggleButton.textContent = "Resume";
    const pattern = PATTERNS[patternSelect.value];
    const width = Math.max(...pattern.map(([x]) => x)) + 1;
    const height = Math.max(...pattern.map(([, y]) => y)) + 1;
    if (width > gridSize || height > gridSize) {
      gridSizeSelect.value = String([32, 64, 128, 256].find((size) => size >= Math.max(width, height)));
      resizeGrid();
    }
    const offsetX = Math.floor((gridSize - width) / 2);
    const offsetY = Math.floor((gridSize - height) / 2);
    cellStateArray.fill(0);
    for (const [x, y] of pattern) {
      cellStateArray[(offsetY + y) * gridSize + offsetX + x] = 1;
    }
    generation = 0;
    generationOutput.textContent = "0";
    for (const buffer of cellStateStorage) device.queue.writeBuffer(buffer, 0, cellStateArray);
    editingReady = true;
    status.textContent = `${patternSelect.options[patternSelect.selectedIndex].text} ready`;
    resetStatistics();
  }

  function resizeGrid() {
    running = false;
    toggleButton.textContent = "Resume";
    for (const buffer of cellStateStorage) buffer.destroy();
    gridSize = Number(gridSizeSelect.value);
    uniformArray.set([gridSize, gridSize]);
    device.queue.writeBuffer(uniformBuffer, 0, uniformArray);
    cellStateArray = new Uint32Array(gridSize * gridSize);
    cellStateStorage = [0, 1].map((index) => device.createBuffer({
      label: `Cell state ${index}`,
      size: cellStateArray.byteLength,
      usage: GPUBufferUsage.STORAGE | GPUBufferUsage.COPY_DST | GPUBufferUsage.COPY_SRC,
    }));
    bindGroups = createBindGroups();
    generation = 0;
    generationOutput.textContent = "0";
    gridOutput.textContent = `${gridSize} × ${gridSize}`;
    editingReady = true;
    randomize();
    status.textContent = `${gridSize} × ${gridSize} grid ready`;
    resetStatistics();
  }

  function resetStatistics() {
    statisticsVersion++;
    statisticsStartedAt = performance.now();
    lastStatisticsAt = statisticsStartedAt;
    generationAtLastSample = generation;
    framesSinceSample = 0;
    liveCellsOutput.textContent = "—";
    populationOutput.textContent = "—";
    simulationRateOutput.textContent = "—";
    frameRateOutput.textContent = "—";
    elapsedOutput.textContent = "0:00";
  }

  async function sampleStatistics(time) {
    if (statisticsPending || time - lastStatisticsAt < 500) return;
    statisticsPending = true;
    const sampleVersion = statisticsVersion;
    const sampleGeneration = generation;
    const sampleFrames = framesSinceSample;
    const sampleDuration = time - lastStatisticsAt;
    framesSinceSample = 0;
    lastStatisticsAt = time;

    const readBuffer = device.createBuffer({
      label: "Statistics readback",
      size: cellStateArray.byteLength,
      usage: GPUBufferUsage.COPY_DST | GPUBufferUsage.MAP_READ,
    });
    const encoder = device.createCommandEncoder();
    encoder.copyBufferToBuffer(
      cellStateStorage[generation % 2], 0,
      readBuffer, 0,
      cellStateArray.byteLength,
    );
    device.queue.submit([encoder.finish()]);

    try {
      await readBuffer.mapAsync(GPUMapMode.READ);
      if (sampleVersion !== statisticsVersion) return;
      const cells = new Uint32Array(readBuffer.getMappedRange());
      let liveCells = 0;
      for (const cell of cells) liveCells += cell;
      const elapsedSeconds = Math.floor((time - statisticsStartedAt) / 1000);
      const minutes = Math.floor(elapsedSeconds / 60);
      const seconds = String(elapsedSeconds % 60).padStart(2, "0");
      liveCellsOutput.textContent = liveCells.toLocaleString("en-US");
      populationOutput.textContent = `${(liveCells / cells.length * 100).toFixed(1)}%`;
      simulationRateOutput.textContent = `${((sampleGeneration - generationAtLastSample) / sampleDuration * 1000).toFixed(1)}/s`;
      frameRateOutput.textContent = `${(sampleFrames / sampleDuration * 1000).toFixed(0)} FPS`;
      elapsedOutput.textContent = `${minutes}:${seconds}`;
      generationAtLastSample = sampleGeneration;
    } finally {
      if (readBuffer.mapState === "mapped") readBuffer.unmap();
      readBuffer.destroy();
      statisticsPending = false;
    }
  }

  function hexToColor(hex) {
    return [1, 3, 5].map((offset) => Number.parseInt(hex.slice(offset, offset + 2), 16) / 255);
  }

  function updateColors() {
    const [r, g, b] = hexToColor(cellColorInput.value);
    colorArray.set([r, g, b, 1]);
    device.queue.writeBuffer(colorBuffer, 0, colorArray);
    const [boardR, boardG, boardB] = hexToColor(boardColorInput.value);
    clearColor = { r: boardR, g: boardG, b: boardB, a: 1 };
  }

  function applyTheme() {
    const theme = THEMES[themeSelect.value];
    document.body.dataset.theme = themeSelect.value;
    cellColorInput.value = theme.cell;
    boardColorInput.value = theme.board;
    updateColors();
  }

  async function prepareEditing() {
    if (editingReady) return;
    running = false;
    toggleButton.textContent = "Resume";
    status.textContent = "Preparing editor…";

    const readBuffer = device.createBuffer({
      label: "Cell state readback",
      size: cellStateArray.byteLength,
      usage: GPUBufferUsage.COPY_DST | GPUBufferUsage.MAP_READ,
    });
    const encoder = device.createCommandEncoder();
    encoder.copyBufferToBuffer(
      cellStateStorage[generation % 2], 0,
      readBuffer, 0,
      cellStateArray.byteLength,
    );
    device.queue.submit([encoder.finish()]);
    await readBuffer.mapAsync(GPUMapMode.READ);
    cellStateArray.set(new Uint32Array(readBuffer.getMappedRange()));
    readBuffer.unmap();
    readBuffer.destroy();
    editingReady = true;
    status.textContent = "Editing (paused)";
  }

  function paintCell(event) {
    if (!editingReady) return;
    const rect = canvas.getBoundingClientRect();
    const x = Math.min(gridSize - 1, Math.max(0, Math.floor((event.clientX - rect.left) / rect.width * gridSize)));
    const y = Math.min(gridSize - 1, Math.max(0, Math.floor((event.clientY - rect.top) / rect.height * gridSize)));
    const index = y * gridSize + x;
    if (cellStateArray[index] === paintValue) return;
    cellStateArray[index] = paintValue;
    const value = new Uint32Array([paintValue]);
    for (const buffer of cellStateStorage) device.queue.writeBuffer(buffer, index * 4, value);
  }

  function frame(time) {
    framesSinceSample++;
    const shouldUpdate = stepRequested || (running && time - lastUpdate >= interval);
    const encoder = device.createCommandEncoder();

    if (shouldUpdate) {
      const computePass = encoder.beginComputePass();
      computePass.setPipeline(simulationPipeline);
      computePass.setBindGroup(0, bindGroups[generation % 2]);
      computePass.dispatchWorkgroups(gridSize / WORKGROUP_SIZE, gridSize / WORKGROUP_SIZE);
      computePass.end();
      generation++;
      generationOutput.textContent = generation.toLocaleString("en-US");
      lastUpdate = time;
      stepRequested = false;
    }

    const renderPass = encoder.beginRenderPass({
      colorAttachments: [{
        view: context.getCurrentTexture().createView(),
        clearValue: clearColor,
        loadOp: "clear",
        storeOp: "store",
      }],
    });
    renderPass.setPipeline(cellPipeline);
    renderPass.setVertexBuffer(0, vertexBuffer);
    renderPass.setBindGroup(0, bindGroups[generation % 2]);
    renderPass.draw(vertices.length / 2, gridSize * gridSize);
    renderPass.end();
    device.queue.submit([encoder.finish()]);
    void sampleStatistics(time);
    requestAnimationFrame(frame);
  }

  toggleButton.addEventListener("click", () => {
    running = !running;
    editingReady = false;
    toggleButton.textContent = running ? "Pause" : "Resume";
    status.textContent = running ? "Running on GPU" : "Paused";
  });
  stepButton.addEventListener("click", () => { stepRequested = true; });
  randomizeButton.addEventListener("click", randomize);
  placePatternButton.addEventListener("click", placePattern);
  gridSizeSelect.addEventListener("change", resizeGrid);
  themeSelect.addEventListener("change", applyTheme);
  cellColorInput.addEventListener("input", updateColors);
  boardColorInput.addEventListener("input", updateColors);
  canvas.addEventListener("contextmenu", (event) => event.preventDefault());
  canvas.addEventListener("pointerdown", async (event) => {
    event.preventDefault();
    pointerDown = true;
    paintValue = event.button === 2 ? 0 : 1;
    canvas.setPointerCapture(event.pointerId);
    await prepareEditing();
    if (pointerDown) paintCell(event);
  });
  canvas.addEventListener("pointermove", (event) => {
    if (pointerDown) paintCell(event);
  });
  canvas.addEventListener("pointerup", (event) => {
    pointerDown = false;
    canvas.releasePointerCapture(event.pointerId);
  });
  canvas.addEventListener("pointercancel", () => { pointerDown = false; });
  speedInput.addEventListener("input", () => {
    const speed = Number(speedInput.value);
    interval = 1000 / speed;
    speedOutput.value = `${speed} steps/sec`;
  });

  randomize();
  status.textContent = "Running on GPU";
  statusDot.classList.add("ready");
  requestAnimationFrame(frame);
} catch (error) {
  showError(error instanceof Error ? error.message : String(error));
}

function showError(message) {
  status.textContent = "Unable to start";
  statusDot.classList.add("failed");
  errorBox.textContent = message;
  errorBox.hidden = false;
  for (const control of [toggleButton, stepButton, randomizeButton, speedInput, patternSelect, placePatternButton, gridSizeSelect, themeSelect, cellColorInput, boardColorInput]) control.disabled = true;
  console.error(message);
}
