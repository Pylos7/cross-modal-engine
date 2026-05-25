// main.js - Core Engine and Data-Oriented Render Loop

const canvas = document.getElementById('animationCanvas');
const ctx = canvas.getContext('2d');

// Engine Tuning Parameters
const PARTICLE_COUNT = 15000;
const STRIDE = 6; // Memory footprint per item: [x, y, vx, vy, life, maxLife]

// Allocate a single flat block of contiguous system memory
const particleBuffer = new Float32Array(PARTICLE_COUNT * STRIDE);

// Cross-Modal Cross-Thread State Cache
const engineState = {
    velocityModifier: 1.0,
    dispersionModifier: 0.5,
    colorRed: 100,
    colorBlue: 255
};

// Handle window resizing dynamically
function resizeCanvas() {
    canvas.width = window.innerWidth;
    canvas.height = window.innerHeight;
}
window.addEventListener('resize', resizeCanvas);
resizeCanvas();

// Populate memory buffer sequentially 
function initParticleBuffer() {
    for (let i = 0; i < PARTICLE_COUNT; i++) {
        const offset = i * STRIDE;
        particleBuffer[offset]     = Math.random() * canvas.width;  // x
        particleBuffer[offset + 1] = Math.random() * canvas.height; // y
        particleBuffer[offset + 2] = (Math.random() - 0.5) * 3;     // vx
        particleBuffer[offset + 3] = (Math.random() - 0.5) * 3;     // vy
        particleBuffer[offset + 4] = 0;                             // current life
        particleBuffer[offset + 5] = 50 + Math.random() * 150;      // max life
    }
}
initParticleBuffer();

// Initialize the Worker Thread
const audioWorker = new Worker('audioWorker.js');

// Inter-Thread Communication Bridge
audioWorker.onmessage = function(e) {
    if (e.data.type === 'AUDIO_FEATURES_READY') {
        const { energy, pitch } = e.data.features;
        
        // Map raw audio features to particle dynamics
        engineState.velocityModifier   = 1.0 + (energy * 12.0);
        engineState.dispersionModifier = 0.2 + (pitch * 0.05);
        
        // Cross-modal visual color mapping
        engineState.colorRed  = Math.min(255, Math.floor(energy * 510));
        engineState.colorBlue = Math.max(50, Math.min(255, Math.floor(255 - (pitch * 2))));
    }
};

// Mock Audio Feed Generator (Simulating Web Audio API Stream for localized running)
function simulateAudioStream() {
    const mockBuffer = new Float32Array(128);
    for(let i=0; i<128; i++) {
        mockBuffer[i] = Math.sin(Date.now() * 0.005 + i) * Math.random();
    }
    audioWorker.postMessage({ type: 'PROCESS_AUDIO_FRAME', buffer: mockBuffer });
}
setInterval(simulateAudioStream, 32); // Feed audio frame calculations at ~30Hz

// Zero-Allocation Render Loop running at maximum hardware display rate
function runRenderEngine() {
    // Semi-transparent frame clearing creates silky motion trails
    ctx.fillStyle = 'rgba(10, 10, 15, 0.25)';
    ctx.fillRect(0, 0, canvas.width, canvas.height);

    // Grab direct reference to raw canvas pixel array buffer
    const frameImageData = ctx.createImageData(canvas.width, canvas.height);
    const pixels = frameImageData.data;

    // Cache metrics to local registers to avoid property lookup chain evaluation overhead
    const velMod = engineState.velocityModifier;
    const dispMod = engineState.dispersionModifier;
    const r = engineState.colorRed;
    const b = engineState.colorBlue;
    const w = canvas.width;
    const h = canvas.height;

    for (let i = 0; i < PARTICLE_COUNT; i++) {
        const offset = i * STRIDE;

        // Apply behavioral physics alterations natively
        particleBuffer[offset + 2] += (Math.random() - 0.5) * dispMod; // Update vx
        particleBuffer[offset + 3] += (Math.random() - 0.5) * dispMod; // Update vy

        particleBuffer[offset]     += particleBuffer[offset + 2] * velMod; // Mutate x
        particleBuffer[offset + 1] += particleBuffer[offset + 3] * velMod; // Mutate y

        const px = Math.floor(particleBuffer[offset]);
        const py = Math.floor(particleBuffer[offset + 1]);

        // Boundary Validation & Pixel Writing Layout
        if (px >= 0 && px < w && py >= 0 && py < h) {
            const pixelIdx = (py * w + px) * 4;
            
            pixels[pixelIdx]     = r;   // Red Channel
            pixels[pixelIdx + 1] = 140; // Fixed Mid Green
            pixels[pixelIdx + 2] = b;   // Blue Channel
            pixels[pixelIdx + 3] = 255; // Opacity
        }

        // Particle Lifecycle Loop (Zero-Allocation Reset)
        particleBuffer[offset + 4] += 1;
        if (particleBuffer[offset + 4] >= particleBuffer[offset + 5] || px < 0 || px > w || py < 0 || py > h) {
            particleBuffer[offset]     = w / 2;
            particleBuffer[offset + 1] = h / 2;
            particleBuffer[offset + 2] = (Math.random() - 0.5) * 3;
            particleBuffer[offset + 3] = (Math.random() - 0.5) * 3;
            particleBuffer[offset + 4] = 0;
        }
    }

    // Direct memory blit to the GPU canvas context
    ctx.putImageData(frameImageData, 0, 0);

    // Call next animation frame loop
    requestAnimationFrame(runRenderEngine);
}

// Ignition
requestAnimationFrame(runRenderEngine);