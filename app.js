// ==================== GLOBAL VARIABLES ====================

let currentJobId = null;
let currentFrame = 0;
let totalFrames = 0;
let isPlaying = false;
let playInterval = null;
let frameCache = {};  
let shapes = [];
let currentTool = null; 
let currentMaterialId = null;
let isDrawing = false;
let startX = 0;
let startY = 0;
let hasUnsimulatedShapes = false;
let selectedShapeIds = new Set();
let editingShapeId = null;
let deletingShapeId = null;

const API_BASE = 'http://127.0.0.1:5000/api';

// ==================== NOTIFICATION SYSTEM ====================

function showNotification(title, message, type = 'info', duration = 3000) {
    const feed = document.getElementById('notificationFeed');
    
    const notification = document.createElement('div');
    notification.className = `notification ${type}`;
    
    const icons = {
        success: '✓',
        error: '!',
        info: 'i',
        warning: '!'
    };
    
    notification.innerHTML = `
        <div class="notification-icon">${icons[type] || icons.info}</div>
        <div class="notification-content">
            <div class="notification-title">${title}</div>
            <div class="notification-message">${message}</div>
        </div>
    `;
    
    feed.appendChild(notification);
    
    setTimeout(() => {
        notification.classList.add('removing');
        setTimeout(() => notification.remove(), 300);
    }, duration);
}

function showUnsimulatedWarning() {
    document.getElementById('unsimulatedWarning').style.display = 'flex';
    hasUnsimulatedShapes = true;
}

function hideUnsimulatedWarning() {
    document.getElementById('unsimulatedWarning').style.display = 'none';
    hasUnsimulatedShapes = false;
}

document.getElementById('dismissWarning').addEventListener('click', hideUnsimulatedWarning);

// ==================== RUN SIMULATION ====================

document.getElementById('runButton').addEventListener('click', function() {
    hideUnsimulatedWarning();
    frameCache = {};
    disablePlaybackControls();
    
    const simTime = parseFloat(document.getElementById('simTime').value);
    const initTemp = parseFloat(document.getElementById('initTemp').value);
    const leftTemp = parseFloat(document.getElementById('leftTemp').value);
    const rightTemp = parseFloat(document.getElementById('rightTemp').value);
    const topTemp = parseFloat(document.getElementById('topTemp').value);
    const bottomTemp = parseFloat(document.getElementById('bottomTemp').value);
    const diffusivity = parseFloat(document.getElementById('diffusivity').value);
    
    // Validation
    if (isNaN(simTime) || simTime < 0.1 || simTime > 2.0) {
        showNotification('Invalid Time', 'Time must be between 0.1 and 2.0 seconds', 'error', 5000);
        document.getElementById('runButton').disabled = false;
        enablePlaybackControls();
        return;
    }
    
    if (isNaN(initTemp) || initTemp < 15 || initTemp > 25) {
        showNotification('Invalid Temperature', 'Initial Temperature must be between 15 and 25°C', 'error', 5000);
        document.getElementById('runButton').disabled = false;
        enablePlaybackControls();
        return;
    }
    
    if (isNaN(diffusivity) || diffusivity <= 0 || diffusivity < 0.01 || diffusivity > 10.0) {
        showNotification('Invalid Diffusivity', 'Diffusivity must be between 0.01 and 10.0', 'error', 5000);
        document.getElementById('runButton').disabled = false;
        enablePlaybackControls();
        return;
    }
    
    // Validate boundaries
    const boundaries = [
        {temp: leftTemp, name: 'Left'},
        {temp: rightTemp, name: 'Right'},
        {temp: topTemp, name: 'Top'},
        {temp: bottomTemp, name: 'Bottom'}
    ];
    
    for (let boundary of boundaries) {
        if (isNaN(boundary.temp) || boundary.temp < 0 || boundary.temp > 100) {
            showNotification('Invalid Boundary', `${boundary.name} boundary must be between 0 and 100°C`, 'error', 5000);
            document.getElementById('runButton').disabled = false;
            enablePlaybackControls();
            return;
        }
    }
    
    showStatus('Starting simulation...', 'info');
    document.getElementById('runButton').disabled = true;
    
    let apiEndpoint, requestBody;
    
    if (currentMaterialId && shapes.length > 0) {
        apiEndpoint = `${API_BASE}/simulations/with-material`;
        requestBody = {
            material_id: currentMaterialId,
            total_time: simTime,
            initial_temperature: initTemp,
            boundary_temperatures: {left: leftTemp, right: rightTemp, top: topTemp, bottom: bottomTemp}
        };
    } else {
        apiEndpoint = `${API_BASE}/simulations/custom`;
        requestBody = {
            total_time: simTime,
            initial_temperature: initTemp,
            boundary_temperatures: {left: leftTemp, right: rightTemp, top: topTemp, bottom: bottomTemp},
            diffusivity: diffusivity
        };
    }
    
    fetch(apiEndpoint, {
        method: 'POST',
        headers: {'Content-Type': 'application/json'},
        body: JSON.stringify(requestBody)
    })
    .then(response => response.json())
    .then(data => {
        currentJobId = data.job_id;
        checkStatus(data.job_id);
    })
    .catch(error => {
        showStatus('Error starting simulation: ' + error.message, 'error');
        document.getElementById('runButton').disabled = false;
        enablePlaybackControls();
    });
});

// ==================== CHECK STATUS ====================

function checkStatus(jobId, pollInterval = 500) {
    fetch(`${API_BASE}/simulations/${jobId}/status`)
        .then(response => response.json())
        .then(data => {
            if (data.status === 'running') {
                const statusBox = document.getElementById('status');
                statusBox.className = 'status-box';
                statusBox.style.cssText = 'background: transparent; border: none; padding: 16px 14px;';
                
                statusBox.innerHTML = `
                    <div style="text-align: center; color: #86868b; font-size: 13px; font-weight: 500; margin-bottom: 10px;">
                        Running simulation... ${data.progress.toFixed(1)}%
                    </div>
                    <div style="width: 100%; height: 4px; background: rgba(0, 0, 0, 0.1); border-radius: 2px; overflow: hidden; position: relative;">
                        <div style="position: absolute; left: 0; top: 0; height: 100%; width: ${data.progress}%; background: #007aff; border-radius: 2px; transition: width 0.3s ease; box-shadow: 0 0 8px rgba(0, 122, 255, 0.4);"></div>
                    </div>
                `;
                
                let nextInterval = data.progress < 10 ? 500 : data.progress < 50 ? 1000 : 750;
                setTimeout(() => checkStatus(jobId, nextInterval), nextInterval);
                
            } else if (data.status === 'completed') {
                totalFrames = data.frame_count;
                currentFrame = 0;
                
                const statusBox = document.getElementById('status');
                statusBox.className = 'status-box';
                statusBox.style.cssText = 'background: rgba(52, 199, 89, 0.08); border: 1px solid rgba(52, 199, 89, 0.2); color: #34c759; padding: 12px 14px;';
                statusBox.innerHTML = `<span>Simulation complete! ${totalFrames} frames ready</span>`;
                
                document.getElementById('runButton').disabled = false;
                enablePlaybackControls();
                loadFrame(jobId, 0);
                
            } else if (data.status === 'failed') {
                showStatus(`Simulation failed: ${data.error}`, 'error');
                document.getElementById('runButton').disabled = false;
                enablePlaybackControls();
            }
        })
        .catch(error => {
            showStatus('Error checking status: ' + error.message, 'error');
            document.getElementById('runButton').disabled = false;
            enablePlaybackControls();
        });
}

// ==================== LOAD AND DRAW FRAME ====================

function loadFrame(jobId, frameNumber) {
    const frameParam = frameNumber === 'last' ? 'last' : frameNumber;
    const cacheKey = `${jobId}_${frameParam}`;
    
    if (frameCache[cacheKey]) {
        currentFrame = frameNumber === 'last' ? totalFrames - 1 : frameNumber;
        drawHeatMap(frameCache[cacheKey]);
        updateFrameInfo(frameCache[cacheKey]);
        return;
    }
    
    fetch(`${API_BASE}/simulations/${jobId}/results?frame=${frameParam}`)
        .then(response => response.json())
        .then(data => {
            frameCache[cacheKey] = data;
            currentFrame = frameNumber === 'last' ? totalFrames - 1 : frameNumber;
            drawHeatMap(data);
            updateFrameInfo(data);
        })
        .catch(error => showStatus('Error loading frame: ' + error.message, 'error'));
}

function drawHeatMap(frameData) {
    const canvas = document.getElementById('heatMap');
    const ctx = canvas.getContext('2d');
    const grid = frameData.grid;
    const minTemp = frameData.min_temp;
    const maxTemp = frameData.max_temp;
    const cellSize = 5;
    
    ctx.clearRect(0, 0, canvas.width, canvas.height);
    
    for (let y = 0; y < 100; y++) {
        for (let x = 0; x < 100; x++) {
            ctx.fillStyle = tempToColor(grid[y][x], minTemp, maxTemp);
            ctx.fillRect(x * cellSize, y * cellSize, cellSize, cellSize);
        }
    }
    
    drawShapeOverlays(ctx);
}

function drawShapeOverlays(ctx) {
    if (shapes.length === 0) return;
    
    ctx.strokeStyle = 'rgba(255, 255, 255, 0.8)';
    ctx.lineWidth = 2;
    ctx.setLineDash([5, 3]);
    
    shapes.forEach(shape => {
        if (shape.visible === false) return;
        
        if (shape.shape_type === 'rectangle') {
            const p = shape.parameters;
            ctx.strokeRect((p.x / 100) * 500, (p.y / 100) * 500, (p.rect_width / 100) * 500, (p.rect_height / 100) * 500);
        } else if (shape.shape_type === 'ellipse') {
            const p = shape.parameters;
            ctx.beginPath();
            ctx.ellipse((p.center_x / 100) * 500, (p.center_y / 100) * 500, (p.semi_major / 100) * 500, (p.semi_minor / 100) * 500, 0, 0, 2 * Math.PI);
            ctx.stroke();
        }
    });
    
    ctx.setLineDash([]);
}

function drawCanvasPlaceholder() {
    const canvas = document.getElementById('heatMap');
    const ctx = canvas.getContext('2d');
    
    ctx.clearRect(0, 0, canvas.width, canvas.height);
    ctx.fillStyle = '#d2d2d7';
    ctx.font = '16px -apple-system, BlinkMacSystemFont, "SF Pro Text", sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText('Run a simulation to visualize heat flow', canvas.width / 2, canvas.height / 2);
    
    drawShapeOverlays(ctx);
}

function tempToColor(temp, minTemp, maxTemp) {
    if (minTemp === maxTemp) return 'rgb(0, 200, 200)';
    
    const normalized = (temp - minTemp) / (maxTemp - minTemp);
    let r, g, b;
    
    if (normalized < 0.25) {
        const t = normalized / 0.25;
        r = 0; g = Math.floor(t * 255); b = 255;
    } else if (normalized < 0.5) {
        const t = (normalized - 0.25) / 0.25;
        r = 0; g = 255; b = Math.floor((1 - t) * 255);
    } else if (normalized < 0.75) {
        const t = (normalized - 0.5) / 0.25;
        r = Math.floor(t * 255); g = 255; b = 0;
    } else {
        const t = (normalized - 0.75) / 0.25;
        r = 255; g = Math.floor((1 - t) * 255); b = 0;
    }
    
    return `rgb(${r}, ${g}, ${b})`;
}

function updateFrameInfo(frameData) {
    document.getElementById('frameInfo').innerHTML = `
        <strong>Frame ${currentFrame + 1} of ${totalFrames}</strong> | 
        Time: ${frameData.time.toFixed(3)}s | 
        Min: ${frameData.min_temp.toFixed(1)}°C | 
        Max: ${frameData.max_temp.toFixed(1)}°C | 
        Avg: ${frameData.mean_temp.toFixed(1)}°C
    `;
    
    if (frameData.min_temp !== frameData.max_temp) {
        drawTemperatureScale(frameData.min_temp, frameData.max_temp);
    }
}

function drawTemperatureScale(minTemp, maxTemp) {
    const canvas = document.getElementById('tempScaleCanvas');
    const ctx = canvas.getContext('2d');
    const width = canvas.width;
    const height = canvas.height;
    
    ctx.clearRect(0, 0, width, height);
    
    for (let y = 0; y < height; y++) {
        const normalized = 1 - (y / height);
        const temp = minTemp + (maxTemp - minTemp) * normalized;
        ctx.fillStyle = tempToColor(temp, minTemp, maxTemp);
        ctx.fillRect(0, y, width, 1);
    }
    
    ctx.strokeStyle = 'rgba(0, 0, 0, 0.2)';
    ctx.lineWidth = 1;
    
    const minRounded = Math.ceil(minTemp / 10) * 10;
    const maxRounded = Math.floor(maxTemp / 10) * 10;
    const labelsContainer = document.getElementById('scaleLabels');
    labelsContainer.innerHTML = '';
    
    for (let temp = maxRounded; temp >= minRounded; temp -= 10) {
        const label = document.createElement('div');
        label.className = 'scale-label';
        const normalized = (temp - minTemp) / (maxTemp - minTemp);
        const y = height - (normalized * height);
        label.style.cssText = `position: absolute; top: ${y}px;`;
        label.textContent = temp.toFixed(0);
        labelsContainer.appendChild(label);
        
        if (temp !== maxRounded && temp !== minRounded) {
            ctx.beginPath();
            ctx.moveTo(width - 8, y);
            ctx.lineTo(width, y);
            ctx.stroke();
        }
    }
}

// ==================== PLAYBACK CONTROLS ====================

document.getElementById('firstBtn').addEventListener('click', () => {
    if (currentJobId && totalFrames > 0) {
        stopPlayback();
        loadFrame(currentJobId, 0);
    }
});

document.getElementById('prevBtn').addEventListener('click', () => {
    if (currentJobId && currentFrame > 0) {
        stopPlayback();
        loadFrame(currentJobId, currentFrame - 1);
    }
});

document.getElementById('playBtn').addEventListener('click', () => {
    if (!currentJobId || totalFrames === 0) return;
    isPlaying ? stopPlayback() : startPlayback();
});

document.getElementById('nextBtn').addEventListener('click', () => {
    if (currentJobId && currentFrame < totalFrames - 1) {
        stopPlayback();
        loadFrame(currentJobId, currentFrame + 1);
    }
});

document.getElementById('lastBtn').addEventListener('click', () => {
    if (currentJobId && totalFrames > 0) {
        stopPlayback();
        loadFrame(currentJobId, 'last');
    }
});

function startPlayback() {
    isPlaying = true;
    document.getElementById('playBtn').textContent = '⏸ Pause';
    
    playInterval = setInterval(() => {
        if (currentFrame < totalFrames - 1) {
            if (currentFrame + 2 < totalFrames) {
                const nextCacheKey = `${currentJobId}_${currentFrame + 2}`;
                if (!frameCache[nextCacheKey]) {
                    fetch(`${API_BASE}/simulations/${currentJobId}/results?frame=${currentFrame + 2}`)
                        .then(response => response.json())
                        .then(data => frameCache[nextCacheKey] = data)
                        .catch(() => {});
                }
            }
            loadFrame(currentJobId, currentFrame + 1);
        } else {
            stopPlayback();
        }
    }, 100);
}

function stopPlayback() {
    isPlaying = false;
    document.getElementById('playBtn').textContent = '▶ Play';
    if (playInterval) {
        clearInterval(playInterval);
        playInterval = null;
    }
}

// ==================== UTILITY FUNCTIONS ====================

function showStatus(message, type) {
    const statusBox = document.getElementById('status');
    statusBox.textContent = message;
    statusBox.className = 'status-box';
    
    const colors = {
        error: {bg: 'rgba(255, 59, 48, 0.08)', border: 'rgba(255, 59, 48, 0.2)', color: '#ff3b30'},
        success: {bg: 'rgba(52, 199, 89, 0.08)', border: 'rgba(52, 199, 89, 0.2)', color: '#34c759'},
        info: {bg: 'rgba(0, 122, 255, 0.08)', border: 'rgba(0, 122, 255, 0.2)', color: '#007aff'}
    };
    
    const style = colors[type] || colors.info;
    statusBox.style.cssText = `background: ${style.bg}; border: 1px solid ${style.border}; color: ${style.color};`;
}

function disablePlaybackControls() {
    ['firstBtn', 'prevBtn', 'playBtn', 'nextBtn', 'lastBtn', 'rectTool', 'ellipseTool', 
     'shapeDiffusivity', 'shapesToggle', 'clearAllBtn', 'simTime', 'initTemp', 'diffusivity', 
     'leftTemp', 'rightTemp', 'topTemp', 'bottomTemp'].forEach(id => {
        document.getElementById(id).disabled = true;
    });
}

function enablePlaybackControls() {
    ['firstBtn', 'prevBtn', 'playBtn', 'nextBtn', 'lastBtn', 'rectTool', 'ellipseTool', 
     'shapeDiffusivity', 'shapesToggle', 'clearAllBtn', 'simTime', 'initTemp', 'diffusivity', 
     'leftTemp', 'rightTemp', 'topTemp', 'bottomTemp'].forEach(id => {
        document.getElementById(id).disabled = false;
    });
}

// ==================== TOOL SELECTION ====================

document.getElementById('rectTool').addEventListener('click', function() {
    if (currentTool === 'rectangle') {
        currentTool = null;
        this.classList.remove('active');
        document.getElementById('heatMap').style.cursor = 'default';
    } else {
        currentTool = 'rectangle';
        this.classList.add('active');
        document.getElementById('ellipseTool').classList.remove('active');
        document.getElementById('heatMap').style.cursor = 'crosshair';
    }
});

document.getElementById('ellipseTool').addEventListener('click', function() {
    if (currentTool === 'ellipse') {
        currentTool = null;
        this.classList.remove('active');
        document.getElementById('heatMap').style.cursor = 'default';
    } else {
        currentTool = 'ellipse';
        this.classList.add('active');
        document.getElementById('rectTool').classList.remove('active');
        document.getElementById('heatMap').style.cursor = 'crosshair';
    }
});

// ==================== CLEAR ALL ====================

document.getElementById('clearAllBtn').addEventListener('click', () => {
    if (shapes.length > 0) {
        document.getElementById('clearAllModal').classList.add('active');
    }
});

document.getElementById('closeClearAllModal').addEventListener('click', () => {
    document.getElementById('clearAllModal').classList.remove('active');
});

document.getElementById('cancelClearAllBtn').addEventListener('click', () => {
    document.getElementById('clearAllModal').classList.remove('active');
});

document.getElementById('confirmClearAllBtn').addEventListener('click', () => {
    if (!currentMaterialId) {
        shapes = [];
        updateShapeCount();
        document.getElementById('clearAllModal').classList.remove('active');
        return;
    }
    
    fetch(`${API_BASE}/materials/${currentMaterialId}/shapes`, {method: 'DELETE'})
        .then(response => response.json())
        .then(() => {
            shapes = [];
            updateShapeCount();
            
            if (currentJobId && totalFrames > 0 && frameCache[`${currentJobId}_${currentFrame}`]) {
                drawHeatMap(frameCache[`${currentJobId}_${currentFrame}`]);
            } else {
                drawCanvasPlaceholder();
            }
            
            document.getElementById('clearAllModal').classList.remove('active');
            showNotification('Shapes Cleared', 'All shapes have been removed', 'success');
        })
        .catch(error => showStatus('Error clearing shapes: ' + error.message, 'error'));
});

// ==================== SHAPES MODAL ====================

document.getElementById('shapesToggle').addEventListener('click', showShapesModal);

document.getElementById('closeModal').addEventListener('click', () => {
    document.getElementById('shapesModal').classList.remove('active');
});

document.getElementById('shapesModal').addEventListener('click', function(e) {
    if (e.target === this) this.classList.remove('active');
});

function showShapesModal() {
    const modal = document.getElementById('shapesModal');
    const listContainer = document.getElementById('shapesListModal');
    
    listContainer.innerHTML = '';
    
    if (shapes.length === 0) {
        listContainer.innerHTML = '<div class="empty-state">No shapes added yet</div>';
    } else {
        shapes.forEach((shape, index) => {
            const shapeItem = document.createElement('div');
            shapeItem.className = 'shape-item';
            
            let propsText = '';
            if (shape.shape_type === 'rectangle') {
                const p = shape.parameters;
                propsText = `Position: (${p.x}, ${p.y}) | Size: ${p.rect_width}×${p.rect_height} | Diffusivity: ${shape.diffusivity}`;
            } else {
                const p = shape.parameters;
                propsText = `Center: (${p.center_x.toFixed(1)}, ${p.center_y.toFixed(1)}) | Radii: ${p.semi_major.toFixed(1)}×${p.semi_minor.toFixed(1)} | Diffusivity: ${shape.diffusivity}`;
            }
            
            const visibilityText = shape.visible !== false ? 'Hide' : 'Show';
            const isSelected = selectedShapeIds.has(shape.shape_id);
            
            shapeItem.innerHTML = `
                <input type="checkbox" class="shape-checkbox" data-shape-id="${shape.shape_id}" 
                       ${isSelected ? 'checked' : ''} onchange="toggleShapeSelection('${shape.shape_id}')">
                <div class="shape-info">
                    <div class="shape-name">${shape.shape_type.charAt(0).toUpperCase() + shape.shape_type.slice(1)} ${index + 1}</div>
                    <div class="shape-props">${propsText}</div>
                </div>
                <div class="shape-actions">
                    <button class="shape-btn" onclick="toggleVisibility('${shape.shape_id}')">${visibilityText}</button>
                    <button class="shape-btn edit" onclick="editShape('${shape.shape_id}')">Edit</button>
                    <button class="shape-btn delete" onclick="deleteShape('${shape.shape_id}')">Delete</button>
                </div>
            `;
            
            if (isSelected) shapeItem.classList.add('selected');
            listContainer.appendChild(shapeItem);
        });
    }
    
    modal.classList.add('active');
}

// ==================== BULK OPERATIONS ====================

function updateBulkActionsUI() {
    const bulkActions = document.getElementById('bulkActions');
    const selectedCount = document.getElementById('selectedCount');
    
    if (selectedShapeIds.size > 0) {
        bulkActions.style.display = 'flex';
        selectedCount.textContent = `${selectedShapeIds.size} selected`;
    } else {
        bulkActions.style.display = 'none';
    }
}

function toggleShapeSelection(shapeId) {
    selectedShapeIds.has(shapeId) ? selectedShapeIds.delete(shapeId) : selectedShapeIds.add(shapeId);
    
    const checkbox = document.querySelector(`input[data-shape-id="${shapeId}"]`);
    if (checkbox) checkbox.checked = selectedShapeIds.has(shapeId);
    
    const shapeItem = checkbox?.closest('.shape-item');
    if (shapeItem) {
        selectedShapeIds.has(shapeId) ? shapeItem.classList.add('selected') : shapeItem.classList.remove('selected');
    }
    
    updateBulkActionsUI();
}

document.getElementById('bulkHideBtn').addEventListener('click', () => {
    selectedShapeIds.forEach(shapeId => {
        const shape = shapes.find(s => s.shape_id === shapeId);
        if (shape) shape.visible = false;
    });
    
    if (currentJobId && totalFrames > 0 && frameCache[`${currentJobId}_${currentFrame}`]) {
        drawHeatMap(frameCache[`${currentJobId}_${currentFrame}`]);
    } else {
        drawCanvasPlaceholder();
    }
    
    selectedShapeIds.clear();
    showShapesModal();
});

document.getElementById('bulkShowBtn').addEventListener('click', () => {
    selectedShapeIds.forEach(shapeId => {
        const shape = shapes.find(s => s.shape_id === shapeId);
        if (shape) shape.visible = true;
    });
    
    if (currentJobId && totalFrames > 0 && frameCache[`${currentJobId}_${currentFrame}`]) {
        drawHeatMap(frameCache[`${currentJobId}_${currentFrame}`]);
    } else {
        drawCanvasPlaceholder();
    }
    
    selectedShapeIds.clear();
    showShapesModal();
});

document.getElementById('bulkDeleteBtn').addEventListener('click', () => {
    if (selectedShapeIds.size === 0) return;
    
    deletingShapeId = Array.from(selectedShapeIds);
    document.getElementById('deleteModal').querySelector('h3').textContent = 'Delete Shapes?';
    document.getElementById('deleteModal').querySelector('p').textContent = `${selectedShapeIds.size} shapes will be permanently removed. This action cannot be undone.`;
    document.getElementById('deleteModal').classList.add('active');
});

document.getElementById('deselectAllBtn').addEventListener('click', () => {
    selectedShapeIds.clear();
    showShapesModal();
});

// ==================== EDIT SHAPE ====================

function editShape(shapeId) {
    const shape = shapes.find(s => s.shape_id === shapeId);
    if (!shape) return;
    
    editingShapeId = shapeId;
    document.getElementById('editDiffusivity').value = shape.diffusivity;
    document.getElementById('editShapeModal').classList.add('active');
}

document.getElementById('closeEditModal').addEventListener('click', () => {
    document.getElementById('editShapeModal').classList.remove('active');
    editingShapeId = null;
});

document.getElementById('cancelEditBtn').addEventListener('click', () => {
    document.getElementById('editShapeModal').classList.remove('active');
    editingShapeId = null;
});

document.getElementById('saveEditBtn').addEventListener('click', () => {
    if (!editingShapeId) return;
    
    const newDiffusivity = parseFloat(document.getElementById('editDiffusivity').value);
    
    if (isNaN(newDiffusivity) || newDiffusivity < 0.01 || newDiffusivity > 10.0) {
        showNotification('Invalid Diffusivity', 'Must be between 0.01 and 10.0', 'error', 5000);
        return;
    }
    
    fetch(`${API_BASE}/materials/${currentMaterialId}/shapes/${editingShapeId}`, {
        method: 'PUT',
        headers: {'Content-Type': 'application/json'},
        body: JSON.stringify({diffusivity: newDiffusivity})
    })
    .then(response => response.json())
    .then(() => {
        const shape = shapes.find(s => s.shape_id === editingShapeId);
        if (shape) shape.diffusivity = newDiffusivity;
        
        document.getElementById('editShapeModal').classList.remove('active');
        editingShapeId = null;
        showShapesModal();
        showNotification('Shape Updated', 'Diffusivity has been changed', 'success');
    })
    .catch(error => showStatus('Error updating shape: ' + error.message, 'error'));
});

// ==================== DELETE SHAPE ====================

function deleteShape(shapeId) {
    deletingShapeId = shapeId;
    document.getElementById('deleteModal').classList.add('active');
}

function toggleVisibility(shapeId) {
    const shape = shapes.find(s => s.shape_id === shapeId);
    if (!shape) return;
    
    shape.visible = shape.visible === false ? true : false;
    
    if (currentJobId && totalFrames > 0 && frameCache[`${currentJobId}_${currentFrame}`]) {
        drawHeatMap(frameCache[`${currentJobId}_${currentFrame}`]);
    } else {
        drawCanvasPlaceholder();
    }
    
    showShapesModal();
}

document.getElementById('closeDeleteModal').addEventListener('click', () => {
    document.getElementById('deleteModal').classList.remove('active');
    deletingShapeId = null;
});

document.getElementById('cancelDeleteBtn').addEventListener('click', () => {
    document.getElementById('deleteModal').classList.remove('active');
    deletingShapeId = null;
});

document.getElementById('confirmDeleteBtn').addEventListener('click', () => {
    if (!deletingShapeId) return;
    
    const isBulk = Array.isArray(deletingShapeId);
    const shapeIds = isBulk ? deletingShapeId : [deletingShapeId];
    
    Promise.all(shapeIds.map(shapeId => 
        fetch(`${API_BASE}/materials/${currentMaterialId}/shapes/${shapeId}`, {method: 'DELETE'})
            .then(response => response.json())
    ))
    .then(() => {
        shapes = shapes.filter(s => !shapeIds.includes(s.shape_id));
        updateShapeCount();
        selectedShapeIds.clear();
        
        if (currentJobId && totalFrames > 0 && frameCache[`${currentJobId}_${currentFrame}`]) {
            drawHeatMap(frameCache[`${currentJobId}_${currentFrame}`]);
        } else {
            drawCanvasPlaceholder();
        }
        
        document.getElementById('deleteModal').classList.remove('active');
        document.getElementById('deleteModal').querySelector('h3').textContent = 'Delete Shape?';
        document.getElementById('deleteModal').querySelector('p').textContent = 'This shape will be permanently removed. This action cannot be undone.';
        deletingShapeId = null;
        
        showShapesModal();
        showNotification('Shapes Deleted', isBulk ? `${shapeIds.length} shapes removed` : 'Shape removed', 'success');
    })
    .catch(error => console.error('Error deleting shapes:', error));
});

// ==================== CANVAS DRAWING ====================

const heatMapCanvas = document.getElementById('heatMap');

heatMapCanvas.addEventListener('mousedown', function(e) {
    if (!currentTool) return;
    
    const rect = heatMapCanvas.getBoundingClientRect();
    const mouseX = e.clientX - rect.left;
    const mouseY = e.clientY - rect.top;
    
    startX = Math.max(0, Math.min(100, (mouseX / 500) * 100));
    startY = Math.max(0, Math.min(100, (mouseY / 500) * 100));
    isDrawing = true;
});

heatMapCanvas.addEventListener('mousemove', function(e) {
    if (!isDrawing || !currentTool) return;
    
    const rect = heatMapCanvas.getBoundingClientRect();
    const mouseX = e.clientX - rect.left;
    const mouseY = e.clientY - rect.top;
    
    let currentX = Math.max(0, Math.min(100, (mouseX / 500) * 100));
    let currentY = Math.max(0, Math.min(100, (mouseY / 500) * 100));
    
    drawShapePreview(startX, startY, currentX, currentY, currentTool);
});

heatMapCanvas.addEventListener('mouseup', function(e) {
    if (!isDrawing || !currentTool) return;
    
    const rect = heatMapCanvas.getBoundingClientRect();
    const mouseX = e.clientX - rect.left;
    const mouseY = e.clientY - rect.top;
    
    let endX = Math.max(0, Math.min(100, (mouseX / 500) * 100));
    let endY = Math.max(0, Math.min(100, (mouseY / 500) * 100));
    
    isDrawing = false;
    
    if (currentTool === 'rectangle') {
        const x = Math.min(startX, endX);
        const y = Math.min(startY, endY);
        const width = Math.abs(endX - startX);
        const height = Math.abs(endY - startY);
        
        if (width > 1 && height > 1) {
            addRectangleShape(x, y, width, height);
        }
    } else if (currentTool === 'ellipse') {
        const centerX = (startX + endX) / 2;
        const centerY = (startY + endY) / 2;
        const semiMajor = Math.abs(endX - startX) / 2;
        const semiMinor = Math.abs(endY - startY) / 2;
        
        if (semiMajor > 0.5 && semiMinor > 0.5) {
            addEllipseShape(centerX, centerY, semiMajor, semiMinor);
        }
    }
    
    if (currentJobId && totalFrames > 0 && frameCache[`${currentJobId}_${currentFrame}`]) {
        drawHeatMap(frameCache[`${currentJobId}_${currentFrame}`]);
    } else {
        drawCanvasPlaceholder();
    }
});

heatMapCanvas.addEventListener('mouseleave', function() {
    if (isDrawing) {
        isDrawing = false;
        if (currentJobId && totalFrames > 0 && frameCache[`${currentJobId}_${currentFrame}`]) {
            drawHeatMap(frameCache[`${currentJobId}_${currentFrame}`]);
        } else {
            drawCanvasPlaceholder();
        }
    }
});

function drawShapePreview(startX, startY, endX, endY, shapeType) {
    const canvas = document.getElementById('heatMap');
    const ctx = canvas.getContext('2d');
    
    if (currentJobId && totalFrames > 0 && frameCache[`${currentJobId}_${currentFrame}`]) {
        drawHeatMap(frameCache[`${currentJobId}_${currentFrame}`]);
    } else {
        drawCanvasPlaceholder();
    }
    
    ctx.strokeStyle = 'rgba(255, 0, 0, 0.8)';
    ctx.lineWidth = 2;
    ctx.setLineDash([5, 5]);
    
    const x1 = (startX / 100) * 500;
    const y1 = (startY / 100) * 500;
    const x2 = (endX / 100) * 500;
    const y2 = (endY / 100) * 500;
    
    if (shapeType === 'rectangle') {
        ctx.strokeRect(x1, y1, x2 - x1, y2 - y1);
    } else if (shapeType === 'ellipse') {
        const centerX = (x1 + x2) / 2;
        const centerY = (y1 + y2) / 2;
        const radiusX = Math.abs(x2 - x1) / 2;
        const radiusY = Math.abs(y2 - y1) / 2;
        
        ctx.beginPath();
        ctx.ellipse(centerX, centerY, radiusX, radiusY, 0, 0, 2 * Math.PI);
        ctx.stroke();
    }
    
    ctx.setLineDash([]);
}

// ==================== ADD SHAPES ====================

function addRectangleShape(x, y, width, height) {
    const diffusivity = parseFloat(document.getElementById('shapeDiffusivity').value);
    
    if (isNaN(diffusivity) || diffusivity < 0.01 || diffusivity > 10.0) {
        showNotification('Invalid Diffusivity', 'Shape diffusivity must be between 0.01 and 10.0', 'error', 5000);
        return;
    }
    
    const roundedX = Math.round(x);
    const roundedY = Math.round(y);
    const roundedWidth = Math.max(1, Math.round(width));
    const roundedHeight = Math.max(1, Math.round(height));
    
    ensureMaterialExists()
        .then(materialId => {
            return fetch(`${API_BASE}/materials/${materialId}/add-rectangle`, {
                method: 'POST',
                headers: {'Content-Type': 'application/json'},
                body: JSON.stringify({
                    x: roundedX,
                    y: roundedY,
                    rect_width: roundedWidth,
                    rect_height: roundedHeight,
                    diffusivity: diffusivity
                })
            });
        })
        .then(response => response.json())
        .then(data => {
            shapes.push({
                shape_id: data.shape_id,
                shape_type: 'rectangle',
                diffusivity: diffusivity,
                visible: true,
                parameters: {x: roundedX, y: roundedY, rect_width: roundedWidth, rect_height: roundedHeight}
            });
            
            updateShapeCount();
            
            if (currentJobId && totalFrames > 0 && frameCache[`${currentJobId}_${currentFrame}`]) {
                drawHeatMap(frameCache[`${currentJobId}_${currentFrame}`]);
            } else {
                drawCanvasPlaceholder();
            }
            
            showNotification('Shape Added', `Rectangle (${roundedWidth}×${roundedHeight}, diffusivity: ${diffusivity})`, 'success');
            showUnsimulatedWarning();
        })
        .catch(error => showStatus('Error adding rectangle: ' + error.message, 'error'));
}

function addEllipseShape(centerX, centerY, semiMajor, semiMinor) {
    const diffusivity = parseFloat(document.getElementById('shapeDiffusivity').value);
    
    if (isNaN(diffusivity) || diffusivity < 0.01 || diffusivity > 10.0) {
        showNotification('Invalid Diffusivity', 'Shape diffusivity must be between 0.01 and 10.0', 'error', 5000);
        return;
    }
    
    ensureMaterialExists()
        .then(materialId => {
            return fetch(`${API_BASE}/materials/${materialId}/add-ellipse`, {
                method: 'POST',
                headers: {'Content-Type': 'application/json'},
                body: JSON.stringify({
                    center_x: centerX,
                    center_y: centerY,
                    semi_major: semiMajor,
                    semi_minor: semiMinor,
                    angle: 0,
                    diffusivity: diffusivity
                })
            });
        })
        .then(response => response.json())
        .then(data => {
            shapes.push({
                shape_id: data.shape_id,
                shape_type: 'ellipse',
                diffusivity: diffusivity,
                visible: true,
                parameters: {center_x: centerX, center_y: centerY, semi_major: semiMajor, semi_minor: semiMinor, angle: 0}
            });
            
            updateShapeCount();
            
            if (currentJobId && totalFrames > 0 && frameCache[`${currentJobId}_${currentFrame}`]) {
                drawHeatMap(frameCache[`${currentJobId}_${currentFrame}`]);
            } else {
                drawCanvasPlaceholder();
            }
            
            showNotification('Shape Added', `Ellipse (${semiMajor.toFixed(1)}×${semiMinor.toFixed(1)}, diffusivity: ${diffusivity})`, 'success');
            showUnsimulatedWarning();
        })
        .catch(error => showStatus('Error adding ellipse: ' + error.message, 'error'));
}

// ==================== MATERIAL MANAGEMENT ====================

function ensureMaterialExists() {
    if (currentMaterialId) {
        return Promise.resolve(currentMaterialId);
    }
    
    return fetch(`${API_BASE}/materials/create`, {
        method: 'POST',
        headers: {'Content-Type': 'application/json'},
        body: JSON.stringify({
            width: 100,
            height: 100,
            base_diffusivity: parseFloat(document.getElementById('diffusivity').value)
        })
    })
    .then(response => response.json())
    .then(data => {
        currentMaterialId = data.material_id;
        return currentMaterialId;
    })
    .catch(error => {
        console.error('Error creating material:', error);
        throw error;
    });
}

function updateShapeCount() {
    document.getElementById('shapeCount').textContent = shapes.length;
}

// ==================== INITIALIZATION ====================

console.log('Heat Diffusion Simulator loaded!');
document.getElementById('frameInfo').textContent = 'No simulation data yet';
drawTemperatureScale(0, 100);
drawCanvasPlaceholder();