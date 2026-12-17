# WebGPU Life

A WebGPU implementation of Conway's Game of Life, based on Google's [Your First WebGPU App](https://codelabs.developers.google.com/your-first-webgpu-app) codelab.

The simulation and rendering run entirely on the GPU using WGSL compute and rendering shaders. No package installation or build step is required.

## Features

- GPU-powered Game of Life simulation
- Draw and erase cells directly on the board
- Glider, spaceship, Pulsar, Gosper gun, and Acorn presets
- Selectable grids from 32 × 32 to 256 × 256
- Color themes and custom cell and board colors
- Live population, simulation rate, frame rate, and elapsed-time statistics
- Pause, resume, single-step, and randomize controls
- Adjustable simulation speed
- Responsive interface
- Clear WebGPU compatibility errors

## Project structure

```text
webgpu-life/
├── assets/
│   ├── favicon.svg
│   ├── css/
│   │   └── style.css
│   └── js/
│       └── app.js
├── scripts/
│   └── start.ps1
├── .gitignore
├── .nojekyll
├── index.html
└── README.md
```

## Run locally

Requires a recent version of Chrome or Edge with WebGPU support.

```powershell
git clone https://github.com/nanaka5437/webgpu-life.git
cd webgpu-life
.\scripts\start.ps1
```

Alternatively:

```powershell
python -m http.server 8000
```

Open <http://localhost:8000>.

## Publish with GitHub Pages

1. Create an empty GitHub repository.
2. Push this project to its `main` branch.
3. Open the repository's **Settings → Pages**.
4. Under **Build and deployment**, select **Deploy from a branch**.
5. Select the `main` branch and the `/ (root)` folder, then save.

The site will be published at `https://YOUR-USERNAME.github.io/REPOSITORY-NAME/`.

## Attribution

This project is based on code samples from Google's [Your First WebGPU App](https://codelabs.developers.google.com/your-first-webgpu-app) codelab. Google Developers code samples are provided under the Apache 2.0 License as described in the codelab.
