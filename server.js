import express from 'express';
import { WebSocketServer } from 'ws';
import { createServer } from 'http';

const app = express();
const server = createServer(app);
const wss = new WebSocketServer({ server });

app.use(express.static('public'));

let waitingPlayer = null;
const games = new Map();

wss.on('connection', (ws) => {
  console.log('New connection');
  
  let gameId = null;
  let playerId = null;

  ws.on('message', (data) => {
    const msg = JSON.parse(data);
    console.log('Received:', msg.type, 'from', playerId);

    if (msg.type === 'join') {
      if (waitingPlayer) {
        gameId = waitingPlayer.gameId;
        playerId = 'p2';
        const game = games.get(gameId);
        game.p2 = ws;
        
        console.log('Game started:', gameId);
        waitingPlayer.ws.send(JSON.stringify({ type: 'start', player: 'p1' }));
        ws.send(JSON.stringify({ type: 'start', player: 'p2' }));
        
        waitingPlayer = null;
      } else {
        gameId = Math.random().toString(36).substr(2, 9);
        playerId = 'p1';
        games.set(gameId, { p1: ws, p2: null, boards: {}, turn: 'p1', mode: 'classic' });
        waitingPlayer = { ws, gameId };
        
        console.log('Player waiting:', gameId);
        ws.send(JSON.stringify({ type: 'waiting' }));
      }
    }

    if (msg.type === 'selectMode') {
      const game = games.get(gameId);
      if (game && playerId === 'p1') {
        game.mode = msg.mode;
        console.log('Mode selected:', msg.mode);
        
        let validCells = null;
        if (msg.mode === 'island') {
          validCells = generateIsland();
          game.validCells = validCells;
          console.log('Generated island with', validCells.length, 'cells');
        }
        
        // Send mode to both players
        game.p1.send(JSON.stringify({ type: 'modeSelected', mode: msg.mode, validCells }));
        if (game.p2) {
          game.p2.send(JSON.stringify({ type: 'modeSelected', mode: msg.mode, validCells }));
        }
      }
    }

    if (msg.type === 'ready') {
      const game = games.get(gameId);
      if (game) {
        game.boards[playerId] = msg.board;
        
        // Store ship positions for each player - now sent from client
        if (!game.ships) game.ships = {};
        game.ships[playerId] = msg.ships; // Ships are now tracked during placement
        console.log(`${playerId} ready, ships:`, game.ships[playerId]);
        
        if (game.boards.p1 && game.boards.p2) {
          console.log('Both players ready, starting game');
          game.p1.send(JSON.stringify({ type: 'gameReady', turn: game.turn }));
          game.p2.send(JSON.stringify({ type: 'gameReady', turn: game.turn }));
        }
      }
    }

    if (msg.type === 'fire') {
      const game = games.get(gameId);
      if (game && game.turn === playerId) {
        const opponent = playerId === 'p1' ? 'p2' : 'p1';
        const opponentBoard = game.boards[opponent];
        const hit = opponentBoard[msg.row][msg.col] === 1;
        
        if (hit) opponentBoard[msg.row][msg.col] = 2;
        else opponentBoard[msg.row][msg.col] = -1;
        
        console.log(`${playerId} fired at ${msg.row},${msg.col}: ${hit ? 'HIT' : 'MISS'}`);
        
        // Check if any ship is sunk after this hit
        let sunk = false;
        let sunkShip = null;
        if (hit && game.ships && game.ships[opponent]) {
          // Check all ships to see if any are now fully sunk
          for (let i = 0; i < game.ships[opponent].length; i++) {
            const ship = game.ships[opponent][i];
            const allHit = ship.every(([r, c]) => opponentBoard[r][c] === 2);
            
            if (allHit) {
              // Check if we already reported this ship as sunk
              if (!game.sunkShips) game.sunkShips = {};
              if (!game.sunkShips[opponent]) game.sunkShips[opponent] = new Set();
              
              if (!game.sunkShips[opponent].has(i)) {
                game.sunkShips[opponent].add(i);
                sunk = true;
                sunkShip = ship;
                console.log(`Ship ${i} sunk! Cells:`, sunkShip);
                break; // Only report one ship sunk per shot
              }
            }
          }
        }
        
        const result = { type: 'fireResult', row: msg.row, col: msg.col, hit, player: playerId, sunk, sunkShip };
        console.log('Sending result:', JSON.stringify(result));
        game.p1.send(JSON.stringify(result));
        game.p2.send(JSON.stringify(result));
        
        const shipsRemaining = opponentBoard.flat().filter(c => c === 1).length;
        if (shipsRemaining === 0) {
          console.log(`Game over! ${playerId} wins`);
          game.p1.send(JSON.stringify({ type: 'gameOver', winner: playerId }));
          game.p2.send(JSON.stringify({ type: 'gameOver', winner: playerId }));
        } else {
          game.turn = opponent;
          game.p1.send(JSON.stringify({ type: 'turn', turn: game.turn }));
          game.p2.send(JSON.stringify({ type: 'turn', turn: game.turn }));
        }
      }
    }
  });

  ws.on('close', () => {
    console.log('Connection closed:', playerId);
    if (waitingPlayer && waitingPlayer.ws === ws) {
      waitingPlayer = null;
    }
    if (gameId) {
      const game = games.get(gameId);
      if (game) {
        [game.p1, game.p2].forEach(p => {
          if (p && p !== ws && p.readyState === 1) {
            p.send(JSON.stringify({ type: 'opponentLeft' }));
          }
        });
        games.delete(gameId);
      }
    }
  });
});



function generateIsland() {
  // Generate on 30x30 grid
  const gridSize = 30;
  const island = new Set();
  const centerR = 15;
  const centerC = 15;
  
  // Start with center cell
  island.add(`${centerR},${centerC}`);
  
  // Grow to 100 cells
  while (island.size < 100) {
    // Get all edge cells
    const edgeCells = [];
    for (const cell of island) {
      const [r, c] = cell.split(',').map(Number);
      
      // Check 4 directions
      const neighbors = [
        [r - 1, c], [r + 1, c], [r, c - 1], [r, c + 1]
      ];
      
      for (const [nr, nc] of neighbors) {
        if (nr >= 0 && nr < gridSize && nc >= 0 && nc < gridSize) {
          const key = `${nr},${nc}`;
          if (!island.has(key)) {
            edgeCells.push(key);
          }
        }
      }
    }
    
    if (edgeCells.length === 0) break;
    
    // Pick random edge cell
    const uniqueEdges = Array.from(new Set(edgeCells));
    const randomIndex = Math.floor(Math.random() * uniqueEdges.length);
    island.add(uniqueEdges[randomIndex]);
  }
  
  // Convert to coordinates
  let cells = Array.from(island).map(cell => {
    const [r, c] = cell.split(',').map(Number);
    return [r, c];
  });
  
  // Find bounds
  const minR = Math.min(...cells.map(([r]) => r));
  const maxR = Math.max(...cells.map(([r]) => r));
  const minC = Math.min(...cells.map(([c]) => c));
  const maxC = Math.max(...cells.map(([c]) => c));
  
  // Trim to bounds (remove empty rows/cols)
  const result = cells.map(([r, c]) => [r - minR, c - minC]);
  
  const height = maxR - minR + 1;
  const width = maxC - minC + 1;
  
  console.log(`Island size: ${height}x${width} with ${result.length} cells`);
  
  // Visualize
  console.log('\nIsland visualization (X = land, . = water):');
  const grid = Array(height).fill(null).map(() => Array(width).fill('.'));
  result.forEach(([r, c]) => {
    grid[r][c] = 'X';
  });
  grid.forEach((row, i) => {
    console.log(`Row ${i}: ${row.join(' ')}`);
  });
  console.log('');
  
  return result;
}

server.listen(3000, () => console.log('Server on http://localhost:3000'));
