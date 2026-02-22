const ws = new WebSocket(`ws://${location.host}`);
let myPlayer = null;
let myBoard = Array(10).fill(null).map(() => Array(10).fill(0));
let enemyBoard = Array(10).fill(null).map(() => Array(10).fill(0));
let currentTurn = null;
let isMyTurn = false;
let gameMode = 'classic';
let validCells = null; // For island mode

const ships = [
  { name: 'Carrier', size: 5 },
  { name: 'Battleship', size: 4 },
  { name: 'Cruiser', size: 3 },
  { name: 'Submarine', size: 3 },
  { name: 'Destroyer', size: 2 }
];

let draggedShip = null;
let placedShips = [];
let touchClone = null;

ws.onopen = () => {
  console.log('Connected to server');
  ws.send(JSON.stringify({ type: 'join' }));
};

ws.onmessage = (event) => {
  const msg = JSON.parse(event.data);
  console.log('Received:', msg.type);
  
  if (msg.type === 'waiting') {
    document.getElementById('status').textContent = 'Waiting for opponent...';
  }
  
  if (msg.type === 'start') {
    myPlayer = msg.player;
    
    if (myPlayer === 'p1') {
      // Player 1 selects mode
      document.getElementById('status').classList.add('hidden');
      document.getElementById('modeSelect').classList.remove('hidden');
      
      document.getElementById('classicBtn').onclick = () => {
        gameMode = 'classic';
        ws.send(JSON.stringify({ type: 'selectMode', mode: 'classic' }));
        document.getElementById('modeSelect').classList.add('hidden');
        document.getElementById('setup').classList.remove('hidden');
        initSetup();
      };
      
      document.getElementById('islandBtn').onclick = () => {
        gameMode = 'island';
        ws.send(JSON.stringify({ type: 'selectMode', mode: 'island' }));
        document.getElementById('modeSelect').classList.add('hidden');
        document.getElementById('status').textContent = 'Generating island...';
        document.getElementById('status').classList.remove('hidden');
      };
    } else {
      // Player 2 waits for mode selection
      document.getElementById('status').textContent = 'Waiting for opponent to select mode...';
    }
  }
  
  if (msg.type === 'modeSelected') {
    gameMode = msg.mode;
    validCells = msg.validCells;
    
    // Convert validCells array to Set for O(1) lookup
    if (validCells) {
      window.validCellsSet = new Set(validCells.map(([r, c]) => `${r},${c}`));
      
      // Calculate grid dimensions from validCells
      const maxR = Math.max(...validCells.map(([r]) => r));
      const maxC = Math.max(...validCells.map(([c]) => c));
      window.gridRows = maxR + 1;
      window.gridCols = maxC + 1;
      
      console.log('Mode selected:', gameMode, 'Grid:', window.gridRows, 'x', window.gridCols, 'Valid cells:', validCells.length);
    } else {
      window.validCellsSet = null;
      window.gridRows = 10;
      window.gridCols = 10;
    }
    
    document.getElementById('status').textContent = `You are Player ${myPlayer === 'p1' ? '1' : '2'}`;
    setTimeout(() => {
      document.getElementById('status').classList.add('hidden');
      document.getElementById('setup').classList.remove('hidden');
      initSetup();
    }, 1500);
  }
  
  if (msg.type === 'gameReady') {
    currentTurn = msg.turn;
    isMyTurn = currentTurn === myPlayer;
    document.getElementById('status').classList.add('hidden');
    document.getElementById('setup').classList.add('hidden');
    document.getElementById('game').classList.remove('hidden');
    initGame();
    updateTurnInfo();
  }
  
  if (msg.type === 'fireResult') {
    const board = msg.player === myPlayer ? enemyBoard : myBoard;
    const boardEl = msg.player === myPlayer ? 'enemyBoard' : 'myBoard';
    const wasMyShot = msg.player === myPlayer;
    
    console.log('Fire result:', msg);
    
    animateShot(boardEl, msg.row, msg.col, msg.hit, wasMyShot, () => {
      board[msg.row][msg.col] = msg.hit ? 2 : -1;
      updateBoard(boardEl, board, boardEl === 'myBoard');
      
      if (msg.sunk && msg.sunkShip) {
        console.log('Ship sunk! Marking cells:', msg.sunkShip);
        markShipAsSunk(boardEl, board, msg.sunkShip);
      }
    });
  }
  
  if (msg.type === 'turn') {
    currentTurn = msg.turn;
    isMyTurn = currentTurn === myPlayer;
    updateTurnInfo();
  }
  
  if (msg.type === 'gameOver') {
    const won = msg.winner === myPlayer;
    const gameEl = document.getElementById('game');
    gameEl.classList.add('hidden');
    
    if (won) {
      createConfetti();
    }
    
    const gameOverEl = document.createElement('div');
    gameOverEl.id = 'gameOver';
    gameOverEl.innerHTML = `
      <div class="game-over-content ${won ? 'victory' : 'defeat'}">
        <h1>${won ? '🎉 VICTORY! 🎉' : '💥 DEFEAT 💥'}</h1>
        <p>${won ? 'You sank all enemy ships!' : 'All your ships were destroyed!'}</p>
        <button onclick="location.reload()">Play Again</button>
      </div>
    `;
    document.getElementById('app').appendChild(gameOverEl);
  }
  
  if (msg.type === 'opponentLeft') {
    alert('Opponent disconnected');
    location.reload();
  }
};

ws.onerror = (error) => {
  console.error('WebSocket error:', error);
  document.getElementById('status').textContent = 'Connection error';
};

ws.onclose = () => {
  console.log('Disconnected from server');
  document.getElementById('status').textContent = 'Disconnected';
};

function initSetup() {
  const board = document.getElementById('setupBoard');
  board.innerHTML = '';
  
  // Reset state to prevent duplicate ships
  const rows = window.gridRows || 10;
  const cols = window.gridCols || 10;
  myBoard = Array(rows).fill(null).map(() => Array(cols).fill(0));
  placedShips = [];
  placedShipPositions.clear();
  
  console.log('initSetup - gameMode:', gameMode, 'Grid:', rows, 'x', cols);
  
  // Set CSS grid dimensions
  board.style.gridTemplateColumns = `repeat(${cols}, 1fr)`;
  board.style.gridTemplateRows = `repeat(${rows}, 1fr)`;
  
  for (let i = 0; i < rows; i++) {
    for (let j = 0; j < cols; j++) {
      const cell = document.createElement('div');
      cell.className = 'cell';
      cell.dataset.row = i;
      cell.dataset.col = j;
      
      // In island mode, mark invalid cells
      if (gameMode === 'island' && window.validCellsSet) {
        const isValid = window.validCellsSet.has(`${i},${j}`);
        if (!isValid) {
          cell.classList.add('water');
          cell.style.pointerEvents = 'none';
        } else {
          cell.addEventListener('dragover', handleDragOver);
          cell.addEventListener('drop', handleDrop);
          cell.addEventListener('click', handleCellClick);
        }
      } else {
        cell.addEventListener('dragover', handleDragOver);
        cell.addEventListener('drop', handleDrop);
        cell.addEventListener('click', handleCellClick);
      }
      
      board.appendChild(cell);
    }
  }
  
  // Remove existing ships container if it exists
  const existingContainer = document.getElementById('shipsContainer');
  if (existingContainer) {
    existingContainer.remove();
  }
  
  const shipsContainer = document.createElement('div');
  shipsContainer.id = 'shipsContainer';
  shipsContainer.innerHTML = '<h3>Drag ships to board</h3>';
  
  ships.forEach((ship, idx) => {
    const shipEl = document.createElement('div');
    shipEl.className = 'draggable-ship';
    shipEl.draggable = true;
    shipEl.dataset.shipIndex = idx;
    shipEl.dataset.size = ship.size;
    shipEl.innerHTML = `<div class="ship-name">${ship.name}</div>`;
    
    for (let i = 0; i < ship.size; i++) {
      const segment = document.createElement('div');
      segment.className = 'ship-segment';
      shipEl.appendChild(segment);
    }
    
    shipEl.addEventListener('dragstart', handleDragStart);
    shipEl.addEventListener('touchstart', handleTouchStart, { passive: false });
    shipEl.addEventListener('touchmove', handleTouchMove, { passive: false });
    shipEl.addEventListener('touchend', handleTouchEnd, { passive: false });
    
    shipsContainer.appendChild(shipEl);
  });
  
  document.getElementById('setup').insertBefore(shipsContainer, document.getElementById('setupInfo'));
  
  document.getElementById('rotateBtn').onclick = () => {
    document.querySelectorAll('.draggable-ship').forEach(ship => {
      if (ship.style.display !== 'none') {
        ship.classList.toggle('vertical');
      }
    });
  };
  
  updateShipInfo();
}

const placedShipPositions = new Map(); // Track which cells belong to which ship

function handleCellClick(e) {
  const row = parseInt(e.target.dataset.row);
  const col = parseInt(e.target.dataset.col);
  
  if (myBoard[row][col] === 1) {
    // Find which ship this cell belongs to
    for (const [shipIndex, positions] of placedShipPositions.entries()) {
      const cellKey = `${row},${col}`;
      if (positions.some(pos => `${pos[0]},${pos[1]}` === cellKey)) {
        // Remove this ship
        removeShip(shipIndex, positions);
        break;
      }
    }
  }
}

function removeShip(shipIndex, positions) {
  // Clear board cells
  positions.forEach(([r, c]) => {
    myBoard[r][c] = 0;
    const cellIndex = r * 10 + c;
    const cell = document.querySelector(`#setupBoard .cell[data-row="${r}"][data-col="${c}"]`);
    if (cell) cell.classList.remove('ship');
  });
  
  // Remove from placed ships
  placedShipPositions.delete(shipIndex);
  const index = placedShips.indexOf(shipIndex);
  if (index > -1) placedShips.splice(index, 1);
  
  // Show ship again
  const shipEl = document.querySelector(`.draggable-ship[data-ship-index="${shipIndex}"]`);
  if (shipEl) shipEl.style.display = '';
  
  // Hide ready button if not all ships placed
  if (placedShips.length < ships.length) {
    document.getElementById('readyBtn').classList.add('hidden');
  }
  
  updateShipInfo();
}

function handleDragStart(e) {
  draggedShip = {
    index: parseInt(e.target.dataset.shipIndex),
    size: parseInt(e.target.dataset.size),
    isVertical: e.target.classList.contains('vertical'),
    element: e.target
  };
  e.dataTransfer.effectAllowed = 'move';
}

function handleTouchStart(e) {
  e.preventDefault();
  const touch = e.touches[0];
  
  let target = e.target;
  while (target && !target.dataset.shipIndex) {
    target = target.parentElement;
  }
  
  if (!target || !target.dataset.shipIndex) return;
  
  draggedShip = {
    index: parseInt(target.dataset.shipIndex),
    size: parseInt(target.dataset.size),
    isVertical: target.classList.contains('vertical'),
    element: target
  };
  
  touchClone = target.cloneNode(true);
  touchClone.style.position = 'fixed';
  touchClone.style.pointerEvents = 'none';
  touchClone.style.opacity = '0.7';
  touchClone.style.zIndex = '1000';
  touchClone.style.transform = 'translate(-50%, -50%)';
  touchClone.style.left = touch.clientX + 'px';
  touchClone.style.top = touch.clientY + 'px';
  document.body.appendChild(touchClone);
}

function handleTouchMove(e) {
  e.preventDefault();
  if (!draggedShip || !touchClone) return;
  
  const touch = e.touches[0];
  touchClone.style.left = touch.clientX + 'px';
  touchClone.style.top = touch.clientY + 'px';
  
  touchClone.style.display = 'none';
  const target = document.elementFromPoint(touch.clientX, touch.clientY);
  touchClone.style.display = '';
  
  if (target && target.classList.contains('cell')) {
    const row = parseInt(target.dataset.row);
    const col = parseInt(target.dataset.col);
    
    clearPreview();
    if (!isNaN(row) && !isNaN(col)) {
      previewShipAtPosition(row, col, draggedShip.size, draggedShip.isVertical);
    }
  } else {
    clearPreview();
  }
}

function handleTouchEnd(e) {
  e.preventDefault();
  if (!draggedShip) return;
  
  const touch = e.changedTouches[0];
  
  if (touchClone) {
    touchClone.style.display = 'none';
  }
  
  const target = document.elementFromPoint(touch.clientX, touch.clientY);
  
  if (touchClone) {
    document.body.removeChild(touchClone);
    touchClone = null;
  }
  
  if (target && target.classList.contains('cell')) {
    const row = parseInt(target.dataset.row);
    const col = parseInt(target.dataset.col);
    
    if (!isNaN(row) && !isNaN(col) && canPlaceShip(row, col, draggedShip.size, draggedShip.isVertical)) {
      const positions = placeShipAtPosition(row, col, draggedShip.size, draggedShip.isVertical);
      placedShipPositions.set(draggedShip.index, positions);
      draggedShip.element.style.display = 'none';
      placedShips.push(draggedShip.index);
      
      if (placedShips.length === ships.length) {
        document.getElementById('readyBtn').classList.remove('hidden');
        document.getElementById('readyBtn').onclick = () => {
          // Convert placedShipPositions Map to array format for server
          const shipsArray = Array.from(placedShipPositions.values());
          ws.send(JSON.stringify({ type: 'ready', board: myBoard, ships: shipsArray }));
          document.getElementById('status').textContent = 'Waiting for opponent...';
          document.getElementById('status').classList.remove('hidden');
          document.getElementById('setup').classList.add('hidden');
        };
      }
      updateShipInfo();
    }
  }
  
  clearPreview();
  draggedShip = null;
}

function handleDragOver(e) {
  e.preventDefault();
  e.dataTransfer.dropEffect = 'move';
  
  if (!draggedShip) return;
  
  const row = parseInt(e.target.dataset.row);
  const col = parseInt(e.target.dataset.col);
  
  clearPreview();
  previewShipAtPosition(row, col, draggedShip.size, draggedShip.isVertical);
}

function handleDrop(e) {
  e.preventDefault();
  
  if (!draggedShip) return;
  
  const row = parseInt(e.target.dataset.row);
  const col = parseInt(e.target.dataset.col);
  
  if (canPlaceShip(row, col, draggedShip.size, draggedShip.isVertical)) {
    const positions = placeShipAtPosition(row, col, draggedShip.size, draggedShip.isVertical);
    placedShipPositions.set(draggedShip.index, positions);
    draggedShip.element.style.display = 'none';
    placedShips.push(draggedShip.index);
    
    if (placedShips.length === ships.length) {
      document.getElementById('readyBtn').classList.remove('hidden');
      document.getElementById('readyBtn').onclick = () => {
        // Convert placedShipPositions Map to array format for server
        const shipsArray = Array.from(placedShipPositions.values());
        ws.send(JSON.stringify({ type: 'ready', board: myBoard, ships: shipsArray }));
        document.getElementById('status').textContent = 'Waiting for opponent...';
        document.getElementById('status').classList.remove('hidden');
        document.getElementById('setup').classList.add('hidden');
      };
    }
    updateShipInfo();
  }
  
  clearPreview();
  draggedShip = null;
}

function canPlaceShip(row, col, size, isVertical) {
  const rows = window.gridRows || 10;
  const cols = window.gridCols || 10;
  
  for (let i = 0; i < size; i++) {
    const r = isVertical ? row + i : row;
    const c = isVertical ? col : col + i;
    
    if (r >= rows || c >= cols || myBoard[r][c] === 1) {
      return false;
    }
    
    // In island mode, check if cell is valid
    if (gameMode === 'island' && window.validCellsSet) {
      const isValid = window.validCellsSet.has(`${r},${c}`);
      if (!isValid) return false;
    }
  }
  return true;
}

function placeShipAtPosition(row, col, size, isVertical) {
  const positions = [];
  for (let i = 0; i < size; i++) {
    const r = isVertical ? row + i : row;
    const c = isVertical ? col : col + i;
    myBoard[r][c] = 1;
    positions.push([r, c]);
    
    const cell = document.querySelector(`#setupBoard .cell[data-row="${r}"][data-col="${c}"]`);
    cell.classList.add('ship');
  }
  return positions;
}

function previewShipAtPosition(row, col, size, isVertical) {
  const valid = canPlaceShip(row, col, size, isVertical);
  
  for (let i = 0; i < size; i++) {
    const r = isVertical ? row + i : row;
    const c = isVertical ? col : col + i;
    
    if (r < 10 && c < 10) {
      const cell = document.querySelector(`#setupBoard .cell[data-row="${r}"][data-col="${c}"]`);
      if (cell) {
        cell.classList.add(valid ? 'hover' : 'invalid');
      }
    }
  }
}

function clearPreview() {
  document.querySelectorAll('#setupBoard .cell').forEach(cell => {
    cell.classList.remove('hover', 'invalid');
  });
}

function updateShipInfo() {
  document.getElementById('currentShip').textContent = `${ships.length - placedShips.length} ships remaining`;
}

function initGame() {
  // Ensure both boards use same dimensions
  const rows = window.gridRows || 10;
  const cols = window.gridCols || 10;
  
  // Initialize enemy board with same dimensions
  enemyBoard = Array(rows).fill(null).map(() => Array(cols).fill(0));
  
  updateBoard('myBoard', myBoard, true);
  updateBoard('enemyBoard', enemyBoard, false);
}

function updateBoard(boardId, board, showShips) {
  const boardEl = document.getElementById(boardId);
  boardEl.innerHTML = '';
  
  const rows = board.length;
  const cols = board[0].length;
  
  // Set CSS grid dimensions
  boardEl.style.gridTemplateColumns = `repeat(${cols}, 1fr)`;
  boardEl.style.gridTemplateRows = `repeat(${rows}, 1fr)`;
  
  for (let i = 0; i < rows; i++) {
    for (let j = 0; j < cols; j++) {
      const cell = document.createElement('div');
      cell.className = 'cell';
      cell.dataset.row = i;
      cell.dataset.col = j;
      
      // In island mode, mark water cells
      if (gameMode === 'island' && window.validCellsSet) {
        const isValid = window.validCellsSet.has(`${i},${j}`);
        if (!isValid) {
          cell.classList.add('water');
        }
      }
      
      if (board[i][j] === 1 && showShips) cell.classList.add('ship');
      if (board[i][j] === 2) cell.classList.add('hit');
      if (board[i][j] === -1) cell.classList.add('miss');
      
      // Check if this cell is part of a sunk ship
      if (board[i][j] === 2 && window.sunkShipCells && window.sunkShipCells[boardId]) {
        const cellKey = `${i},${j}`;
        if (window.sunkShipCells[boardId].has(cellKey)) {
          cell.classList.add('sunk');
          cell.style.border = '3px solid #FFD700';
          cell.style.boxShadow = '0 0 10px #FFD700';
        }
      }
      
      if (boardId === 'enemyBoard' && (board[i][j] === 0 || board[i][j] === 1)) {
        // In island mode, only allow clicking valid cells
        if (gameMode === 'island' && window.validCellsSet) {
          const isValid = window.validCellsSet.has(`${i},${j}`);
          if (isValid) {
            cell.style.cursor = 'pointer';
            cell.onclick = () => fire(i, j);
          }
        } else {
          cell.style.cursor = 'pointer';
          cell.onclick = () => fire(i, j);
        }
      }
      
      boardEl.appendChild(cell);
    }
  }
}

function fire(row, col) {
  if (!isMyTurn || enemyBoard[row][col] !== 0) return;
  ws.send(JSON.stringify({ type: 'fire', row, col }));
}

function updateTurnInfo() {
  const info = document.getElementById('turnInfo');
  const app = document.getElementById('app');
  const myBoardEl = document.getElementById('myBoard');
  const enemyBoardEl = document.getElementById('enemyBoard');
  
  if (isMyTurn) {
    info.textContent = '🎯 YOUR TURN - FIRE!';
    info.style.background = 'rgba(76, 175, 80, 0.8)';
    app.style.background = 'linear-gradient(135deg, rgba(76, 175, 80, 0.15) 0%, rgba(56, 142, 60, 0.15) 100%)';
    
    // Highlight enemy board (where you fire)
    if (enemyBoardEl) {
      enemyBoardEl.style.border = '4px solid #4CAF50';
      enemyBoardEl.style.boxShadow = '0 0 20px rgba(76, 175, 80, 0.6)';
    }
    if (myBoardEl) {
      myBoardEl.style.border = '4px solid rgba(255,255,255,0.3)';
      myBoardEl.style.boxShadow = 'none';
    }
  } else {
    info.textContent = '⏳ OPPONENT\'S TURN';
    info.style.background = 'rgba(255, 152, 0, 0.8)';
    app.style.background = 'linear-gradient(135deg, rgba(255, 152, 0, 0.15) 0%, rgba(245, 124, 0, 0.15) 100%)';
    
    // Highlight your board (where opponent fires)
    if (myBoardEl) {
      myBoardEl.style.border = '4px solid #FF9800';
      myBoardEl.style.boxShadow = '0 0 20px rgba(255, 152, 0, 0.6)';
    }
    if (enemyBoardEl) {
      enemyBoardEl.style.border = '4px solid rgba(255,255,255,0.3)';
      enemyBoardEl.style.boxShadow = 'none';
    }
  }
}

function animateShot(boardId, row, col, hit, wasMyShot, callback) {
  const boardEl = document.getElementById(boardId);
  const rows = boardEl.querySelectorAll('.cell').length / (window.gridCols || 10);
  const cellIndex = row * (window.gridCols || 10) + col;
  const cells = Array.from(boardEl.querySelectorAll('.cell'));
  const cell = cells[cellIndex];
  
  if (!cell) {
    console.error('Cell not found at', row, col, 'index', cellIndex);
    callback();
    return;
  }
  
  // Get board position
  const boardRect = boardEl.getBoundingClientRect();
  const centerX = boardRect.left + boardRect.width / 2;
  const centerY = boardRect.top + boardRect.height / 2;
  
  // Create explosion overlay with color based on hit/miss
  const explosion = document.createElement('div');
  explosion.className = hit ? 'explosion explosion-hit' : 'explosion explosion-miss';
  explosion.style.position = 'fixed';
  const rect = cell.getBoundingClientRect();
  explosion.style.left = rect.left + rect.width / 2 + 'px';
  explosion.style.top = rect.top + rect.height / 2 + 'px';
  document.body.appendChild(explosion);
  
  // Show result message over the board
  const resultMsg = document.createElement('div');
  resultMsg.className = `shot-result ${hit ? 'hit-msg' : 'miss-msg'}`;
  resultMsg.textContent = hit ? '💥 HIT!' : '💦 MISS!';
  resultMsg.style.position = 'fixed';
  resultMsg.style.left = centerX + 'px';
  resultMsg.style.top = centerY + 'px';
  resultMsg.style.transform = 'translate(-50%, -50%)';
  document.body.appendChild(resultMsg);
  
  setTimeout(() => {
    explosion.remove();
    resultMsg.remove();
    callback();
  }, 1500);
}

function markShipAsSunk(boardId, board, sunkShipCells) {
  console.log('markShipAsSunk called:', boardId, sunkShipCells);
  if (!sunkShipCells || !Array.isArray(sunkShipCells) || sunkShipCells.length === 0) {
    console.log('No sunk ship cells to mark');
    return;
  }
  
  // Store sunk ship cells globally so they persist across board updates
  if (!window.sunkShipCells) {
    window.sunkShipCells = {};
  }
  if (!window.sunkShipCells[boardId]) {
    window.sunkShipCells[boardId] = new Set();
  }
  
  sunkShipCells.forEach(([r, c]) => {
    window.sunkShipCells[boardId].add(`${r},${c}`);
  });
  
  setTimeout(() => {
    const boardEl = document.getElementById(boardId);
    if (!boardEl) {
      console.log('Board element not found:', boardId);
      return;
    }
    
    console.log('Marking cells as sunk...');
    
    const cols = window.gridCols || 10;
    
    sunkShipCells.forEach(([r, c]) => {
      const cellIndex = r * cols + c;
      const cells = Array.from(boardEl.querySelectorAll('.cell'));
      const cell = cells[cellIndex];
      if (cell) {
        console.log(`Marking cell ${r},${c} as sunk`);
        cell.classList.add('sunk');
        cell.style.border = '3px solid #FFD700';
        cell.style.boxShadow = '0 0 10px #FFD700';
      } else {
        console.log(`Cell not found at index ${cellIndex}`);
      }
    });
    
    // Show sunk message over the board
    const boardRect = boardEl.getBoundingClientRect();
    const centerX = boardRect.left + boardRect.width / 2;
    const centerY = boardRect.top + boardRect.height / 2;
    
    const sunkMsg = document.createElement('div');
    sunkMsg.className = 'sunk-msg';
    sunkMsg.textContent = '🚢 SHIP SUNK!';
    sunkMsg.style.position = 'fixed';
    sunkMsg.style.left = centerX + 'px';
    sunkMsg.style.top = centerY + 'px';
    sunkMsg.style.transform = 'translate(-50%, -50%)';
    document.body.appendChild(sunkMsg);
    
    setTimeout(() => sunkMsg.remove(), 2000);
  }, 200);
}

function createConfetti() {
  const colors = ['#ff0000', '#00ff00', '#0000ff', '#ffff00', '#ff00ff', '#00ffff', '#ffa500', '#ff1493'];
  const confettiCount = 150;
  
  for (let i = 0; i < confettiCount; i++) {
    setTimeout(() => {
      const confetti = document.createElement('div');
      confetti.className = 'confetti';
      confetti.style.left = Math.random() * 100 + '%';
      confetti.style.background = colors[Math.floor(Math.random() * colors.length)];
      confetti.style.animationDelay = Math.random() * 0.5 + 's';
      confetti.style.animationDuration = (Math.random() * 2 + 2) + 's';
      
      const size = Math.random() * 10 + 5;
      confetti.style.width = size + 'px';
      confetti.style.height = size + 'px';
      
      document.body.appendChild(confetti);
      
      setTimeout(() => confetti.remove(), 4000);
    }, i * 20);
  }
}
