// audioWorker.js - Background Feature Processing Thread

self.onmessage = function(e) {
    if (e.data.type === 'PROCESS_AUDIO_FRAME') {
        const rawBuffer = e.data.buffer; 
        const totalElements = rawBuffer.length;
        
        if (totalElements === 0) return;

        let totalEnergy = 0;
        let peakCentroid = 0;
        let weightSum = 0;

        // Sequence lookup loops linearly to maximize CPU L1 cache performance
        for (let i = 0; i < totalElements; i++) {
            const amplitude = Math.abs(rawBuffer[i]);
            totalEnergy += amplitude;
            peakCentroid += amplitude * i;
            weightSum += amplitude;
        }

        // Calculate normalized mathematical metrics
        const calculatedEnergy = totalEnergy / totalElements;
        const calculatedPitch = weightSum > 0 ? (peakCentroid / weightSum) : 0;

        // Ship clean primitives back across the execution bridge
        self.postMessage({
            type: 'AUDIO_FEATURES_READY',
            features: {
                energy: calculatedEnergy,
                pitch: calculatedPitch
            }
        });
    }
};