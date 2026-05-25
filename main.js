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

// --- REAL-TIME AUDIO INGESTION PIPELINE ---

let audioContext = null;
let analyser = null;
let dataArray = null;

async function initMicrophoneStream() {
    try {
        // 1. Request user permission to access the hardware microphone
        const stream = await navigator.mediaDevices.getUserMedia({ audio: true, video: false });
        
        // 2. Initialize the Audio Context graph
        audioContext = new (window.AudioContext || window.webkitAudioContext)();
        const source = audioContext.createMediaStreamSource(stream);
        
        // 3. Create an Analyser Node to extract frequency math
        analyser = audioContext.createAnalyser();
        analyser.fftSize = 256; // Fast Fourier Transform size (determines frequency bin count)
        
        // Connect the microphone stream directly into our analyzer node
        source.connect(analyser);
        
        // Allocate a flat Uint8Array matching the frequency bin count (128 elements)
        const bufferLength = analyser.frequencyBinCount;
        dataArray = new Uint8Array(bufferLength);
        
        console.log("Microphone stream successfully linked to Engine pipeline.");
        
        // Start the background data transmission loop
        streamAudioData();
        
    } catch (err) {
        console.error("Microphone access denied or unsupported:", err);
        alert("Please allow microphone access to drive the animation engine with real input!");
    }
}

function streamAudioData() {
    if (!analyser) return;
    
    // Copy the absolute current real-time frequency data into our flat array
    analyser.getByteFrequencyData(dataArray);
    
    // Convert to Float32Array so it is completely normalized for the Web Worker math
    const floatBuffer = new Float32Array(dataArray.length);
    for (let i = 0; i < dataArray.length; i++) {
        floatBuffer[i] = dataArray[i] / 255.0; // Normalize data bounds exactly between 0.0 and 1.0
    }
    
    // Transfer the live byte stream straight to the background processing worker
    audioWorker.postMessage({ type: 'PROCESS_AUDIO_FRAME', buffer: floatBuffer });
    
    // Schedule the next audio sampling pass to match the browser's render cadence
    requestAnimationFrame(streamAudioData);
}

// Add an interactive overlay trigger to bypass the browser's strict audio autoplay block
function createUIOverlay() {
    const btn = document.createElement('button');
    btn.innerText = "Click to Activate Real-Time Input";
    btn.style.position = 'absolute';
    btn.style.top = '20px';
    btn.style.left = '20px';
    btn.style.padding = '12px 24px';
    btn.style.background = '#1e1e2f';
    btn.style.color = '#fff';
    btn.style.border = '1px solid #444';
    btn.style.borderRadius = '4px';
    btn.style.cursor = 'pointer';
    btn.style.zIndex = '9999';
    
    btn.onclick = function() {
        initMicrophoneStream();
        btn.remove(); // Remove button once the engine ignites
    };
    
    document.body.appendChild(btn);
}

// Initialize the interactive activator
createUIOverlay();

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