# Battleships Game

Real-time multiplayer battleships game with WebSocket support and two game modes.

## Quick Start

```bash
pnpm install
node server.js
# Open http://localhost:3000 in two browser windows
```

## Architecture

### Server (`server.js`)
- Express + WebSocket server on port 3000
- Manages game state, matchmaking, turn validation
- Generates island terrain for Island mode
- Tracks ship positions sent from clients (not extracted from board)
- Validates hits/misses and checks for sunk ships

### Client (`public/`)
- `game.js`: Game logic, WebSocket client, ship placement, animations
- `style.css`: Responsive CSS with animations
- `index.html`: Single-page app structure

## Game Modes

### Classic Mode
- Standard 10x10 grid, all 100 cells playable

### Island Mode
- Irregular island shape with exactly 100 cells
- Generated on 30x30 grid, then trimmed to natural bounds (e.g., 15x12, 18x14)
- Variable grid dimensions sent to both players
- Water cells rendered as transparent (not visible)
- Ships must be placed only on land cells

## Key Implementation Details

### Ship Tracking
- Ships tracked during placement on client via `placedShipPositions` Map
- Ship positions sent to server in `ready` message as array of cell arrays
- Server stores ships per player: `game.ships[playerId] = [[cells], [cells], ...]`
- Each ship is array of `[row, col]` coordinates
- Prevents issues with adjacent ships being detected as one ship

### Island Generation Algorithm
1. Start with center cell on 30x30 grid
2. Randomly grow by selecting edge cells until 100 cells reached
3. Find min/max bounds and trim empty rows/columns
4. Result: irregular blob shape (e.g., 15x12, 18x14, etc.)
5. Send coordinates to clients as `[[r,c], [r,c], ...]`

### Variable Grid Handling
- Client calculates grid dimensions from validCells: `maxR + 1, maxC + 1`
- Stored in `window.gridRows`, `window.gridCols`
- CSS grid dynamically sized: `grid-template-columns: repeat(${cols}, 1fr)`
- Cell indexing: `row * cols + col` (not hardcoded to 10)
- Both player boards use same dimensions in Island mode

### Ship Sinking Detection
- Server checks all ships after each hit
- Compares hit cells against each ship's stored coordinates
- Tracks already-sunk ships in `game.sunkShips[player]` Set
- Sends `sunkShip` array of coordinates to clients
- Client marks cells with golden border and shows "SHIP SUNK!" message

### Animations
- Explosion at shot location (red=hit, blue=miss)
- Large "HIT!"/"MISS!" message over board center
- "SHIP SUNK!" message with bounce animation
- Golden glow persists on sunk ship cells
- Confetti on victory (150 pieces)

## File Structure

```
battleships/
├── server.js              # WebSocket server, game logic
├── package.json           # Dependencies
├── public/
│   ├── index.html         # Game UI
│   ├── game.js            # Client game logic
│   └── style.css          # Styles and animations
└── README.md              # This file
```

## Game State Flow

1. **Matchmaking**: Player 1 joins → waits → Player 2 joins
2. **Mode Selection**: Player 1 selects Classic/Island → both receive mode + validCells
3. **Ship Placement**: Both players drag/drop ships → click Ready
4. **Gameplay**: Players alternate firing → server validates → sends results
5. **Victory**: All ships sunk → game over message → Play Again

## WebSocket Messages

### Client → Server
- `{type: 'join'}` - Join game
- `{type: 'selectMode', mode: 'classic'|'island'}` - P1 selects mode
- `{type: 'ready', board: [[]], ships: [[[r,c]]]}` - Ships placed
- `{type: 'fire', row, col}` - Fire at cell

### Server → Client
- `{type: 'waiting'}` - Waiting for opponent
- `{type: 'start', player: 'p1'|'p2'}` - Game starting
- `{type: 'modeSelected', mode, validCells}` - Mode chosen
- `{type: 'gameReady', turn}` - Both ready, game starts
- `{type: 'fireResult', row, col, hit, sunk, sunkShip}` - Shot result
- `{type: 'turn', turn}` - Turn changed
- `{type: 'gameOver', winner}` - Game ended
- `{type: 'opponentLeft'}` - Opponent disconnected

## Styling Notes

- Mode buttons: white background (`rgba(255,255,255,0.9)`) for readability
- Water cells: transparent background, no border
- Hit cells: red background
- Miss cells: blue background with white circle marker
- Sunk cells: golden border with glow effect
- Turn indicator: sticky at top, color-coded (green/orange)

## Known Constraints

- Grid must have exactly 100 playable cells (Classic: 10x10, Island: variable dimensions)
- Ships tracked from placement, not extracted from board
- Island generation is random, produces different shapes each time
- Both players see same island layout in Island mode
- Cell indexing depends on actual grid dimensions, not hardcoded

## Agent Development Notes

When modifying this codebase:
- Always use `window.gridRows` and `window.gridCols` for dimensions, never hardcode 10
- Cell indexing: `row * cols + col` for variable grids
- Ship positions come from client placement, stored as coordinate arrays
- Island generation must produce exactly 100 cells before trimming
- Water cells use `transparent` background, not `display: none`
- Animation positioning uses `getBoundingClientRect()` for accuracy
- Both boards must initialize with same dimensions in Island mode
