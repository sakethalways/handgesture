class HandGestureCalculator {
    constructor() {
        this.video = document.getElementById('video');
        this.canvas = document.getElementById('canvas');
        this.ctx = this.canvas.getContext('2d');
        this.loading = document.getElementById('loading');
        this.error = document.getElementById('error');

        this.leftFingers = 0;
        this.rightFingers = 0;
        this.selectedOperation = null;
        this.currentResult = 0;
        this.lastResult = 0;
        this.holdStartTime = null;
        this.resultDisplayed = false;

        this.hands = null;
        this.camera = null;

        this.init();
        this.setupEventListeners();
    }

    init() {
        this.loading.style.display = 'block';

        this.hands = new Hands({
            locateFile: (file) => {
                return `https://cdn.jsdelivr.net/npm/@mediapipe/hands@0.4.1646424915/${file}`;
            }
        });

        this.hands.setOptions({
            maxNumHands: 2,
            modelComplexity: 1,
            minDetectionConfidence: 0.7,
            minTrackingConfidence: 0.7
        });

        this.hands.onResults((results) => {
            this.onResults(results);
        });

        this.startCamera();
    }

    startCamera() {
        const camera = new Camera(this.video, {
            onFrame: async () => {
                await this.hands.send({image: this.video});
            },
            width: 640,
            height: 480
        });

        camera.start()
            .then(() => {
                console.log('Camera started successfully');
                this.loading.style.display = 'none';
            })
            .catch((err) => {
                console.error('Camera error:', err);
                this.showError('Camera access denied. Please enable camera permissions.');
            });
    }

    onResults(results) {
        this.ctx.save();
        this.ctx.clearRect(0, 0, this.canvas.width, this.canvas.height);
        this.ctx.drawImage(results.image, 0, 0, this.canvas.width, this.canvas.height);

        this.leftFingers = 0;
        this.rightFingers = 0;
        let selectionMode = false;

        if (results.multiHandLandmarks && results.multiHandLandmarks.length > 0) {
            results.multiHandLandmarks.forEach((landmarks, index) => {
                const handedness = results.multiHandedness[index].label;
                const fingerCount = this.countFingers(landmarks);

                // Check for selection gesture (2 fingers up)
                if (results.multiHandLandmarks.length === 1 && this.isTwoFingersUp(landmarks)) {
                    selectionMode = true;
                    this.handleOperationSelection(landmarks);
                } else {
                    if (handedness === 'Left') {
                        this.leftFingers = fingerCount;
                    } else {
                        this.rightFingers = fingerCount;
                    }
                }

                // Draw hand landmarks
                drawConnectors(this.ctx, landmarks, HAND_CONNECTIONS, {
                    color: handedness === 'Left' ? '#00ff00' : '#ff0000',
                    lineWidth: 2
                });
                drawLandmarks(this.ctx, landmarks, {
                    color: handedness === 'Left' ? '#00ff00' : '#ff0000',
                    lineWidth: 2,
                    radius: 4
                });

                // Display finger count
                const wrist = landmarks[0];
                this.ctx.fillStyle = 'white';
                this.ctx.font = '16px Arial';
                this.ctx.fillText(
                    `${handedness}: ${fingerCount}`,
                    wrist.x * this.canvas.width - 40,
                    wrist.y * this.canvas.height - 20
                );
            });
        }

        this.updateCalculation(selectionMode);
        this.ctx.restore();
    }

    countFingers(landmarks) {
        let fingers = 0;

        // Thumb - more robust detection
        const thumbTip = landmarks[4];
        const thumbIp = landmarks[3];
        const thumbMcp = landmarks[2];

        // Check if thumb is extended by comparing with index finger MCP
        const indexMcp = landmarks[5];
        if (thumbTip.x < thumbIp.x && thumbTip.x < indexMcp.x) { // Right hand
            fingers++;
        } else if (thumbTip.x > thumbIp.x && thumbTip.x > indexMcp.x) { // Left hand
            fingers++;
        }

        // Other fingers - improved logic
        const fingerTips = [8, 12, 16, 20]; // Index, Middle, Ring, Pinky
        const fingerPips = [6, 10, 14, 18];
        const fingerMcps = [5, 9, 13, 17];

        for (let i = 0; i < fingerTips.length; i++) {
            const tip = landmarks[fingerTips[i]];
            const pip = landmarks[fingerPips[i]];
            const mcp = landmarks[fingerMcps[i]];

            // Finger is up if tip is above PIP and MCP
            if (tip.y < pip.y && tip.y < mcp.y) {
                fingers++;
            }
        }

        return fingers;
    }

    isTwoFingersUp(landmarks) {
        // Check if exactly 2 fingers are up (index and middle) and others are down
        const indexUp = landmarks[8].y < landmarks[6].y && landmarks[8].y < landmarks[5].y;
        const middleUp = landmarks[12].y < landmarks[10].y && landmarks[12].y < landmarks[9].y;
        const ringDown = landmarks[16].y > landmarks[14].y && landmarks[16].y > landmarks[13].y;
        const pinkyDown = landmarks[20].y > landmarks[18].y && landmarks[20].y > landmarks[17].y;
        const thumbDown = landmarks[4].x > landmarks[3].x && landmarks[4].x > landmarks[2].x;

        return indexUp && middleUp && ringDown && pinkyDown && thumbDown;
    }

    handleOperationSelection(landmarks) {
        const indexTip = landmarks[8];
        const x = indexTip.x * this.canvas.width;
        const y = indexTip.y * this.canvas.height;

        // Get operation button positions from DOM
        const buttons = document.querySelectorAll('.operation-btn');
        buttons.forEach((button, index) => {
            const rect = button.getBoundingClientRect();
            const canvasRect = this.canvas.getBoundingClientRect();

            // Convert screen coordinates to canvas coordinates
            const buttonLeft = rect.left - canvasRect.left;
            const buttonTop = rect.top - canvasRect.top;
            const buttonRight = buttonLeft + rect.width;
            const buttonBottom = buttonTop + rect.height;

            if (x >= buttonLeft && x <= buttonRight && y >= buttonTop && y <= buttonBottom) {
                this.selectedOperation = button.dataset.op;
                this.updateOperationButtons();
                console.log(`Selected operation: ${this.selectedOperation}`);
            }
        });
    }

    updateCalculation(selectionMode) {
        if (this.selectedOperation && !selectionMode) {
            switch (this.selectedOperation) {
                case '+':
                    this.currentResult = this.leftFingers + this.rightFingers;
                    break;
                case '-':
                    this.currentResult = this.leftFingers - this.rightFingers;
                    break;
                case '*':
                    this.currentResult = this.leftFingers * this.rightFingers;
                    break;
                case '/':
                    this.currentResult = this.rightFingers !== 0 ? this.leftFingers / this.rightFingers : 0;
                    break;
            }
        } else {
            this.currentResult = 0;
        }

        // Check for hold gesture
        if (this.currentResult !== this.lastResult) {
            this.lastResult = this.currentResult;
            this.holdStartTime = Date.now();
            this.resultDisplayed = false;
        }

        if (this.holdStartTime && (Date.now() - this.holdStartTime) >= 2000) {
            if (!this.resultDisplayed) {
                this.resultDisplayed = true;
            }
        }

        this.updateUI();
    }

    updateUI() {
        document.getElementById('left-fingers').textContent = this.leftFingers;
        document.getElementById('right-fingers').textContent = this.rightFingers;
        document.getElementById('result').textContent = this.resultDisplayed ? this.currentResult : 'Calculating...';
        document.getElementById('operation-display').textContent = this.selectedOperation ?
            `Operation: ${this.leftFingers} ${this.selectedOperation} ${this.rightFingers}` :
            'Select an operation first';
    }

    updateOperationButtons() {
        document.querySelectorAll('.operation-btn').forEach(btn => {
            btn.classList.remove('selected');
            if (btn.dataset.op === this.selectedOperation) {
                btn.classList.add('selected');
            }
        });
    }

    setupEventListeners() {
        document.querySelectorAll('.operation-btn').forEach(btn => {
            btn.addEventListener('click', (e) => {
                this.selectedOperation = e.target.dataset.op;
                this.updateOperationButtons();
            });
        });
    }

    showError(message) {
        this.loading.style.display = 'none';
        document.getElementById('error-message').textContent = message;
        this.error.style.display = 'block';
    }
}

// Initialize the calculator when the page loads
document.addEventListener('DOMContentLoaded', () => {
    new HandGestureCalculator();
});