// ═══════════════════════════════════════════════════
//  Cờ Vây Online – Server (Node.js + Socket.io)
// ═══════════════════════════════════════════════════
const express = require('express');
const http    = require('http');
const { Server } = require('socket.io');
const path    = require('path');

const app    = express();
const server = http.createServer(app);
const io     = new Server(server, {
  cors: { origin: '*', methods: ['GET', 'POST'] }
});

// Serve the game client from /public
app.use(express.static(path.join(__dirname, 'public')));

// ── Room store ──────────────────────────────────────
// rooms[code] = { players: [{id, color}], size }
const rooms = {};

const CODE_CHARS = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
function makeCode() {
  let c = '';
  for (let i = 0; i < 6; i++)
    c += CODE_CHARS[Math.floor(Math.random() * CODE_CHARS.length)];
  return c;
}
function freshCode() {
  let code, tries = 0;
  do { code = makeCode(); tries++; } while (rooms[code] && tries < 200);
  return code;
}

// ── Socket events ───────────────────────────────────
io.on('connection', (socket) => {
  console.log(`[+] ${socket.id}`);

  // ── CREATE ROOM ──────────────────────────────────
  socket.on('create-room', ({ size }) => {
    const code = freshCode();
    rooms[code] = { players: [{ id: socket.id, color: 'black' }], size };
    socket.join(code);
    socket.data.roomCode = code;
    socket.data.color    = 'black';
    socket.emit('room-created', { code, size });
    console.log(`  Room ${code} created (${size}×${size})`);
  });

  // ── JOIN ROOM ────────────────────────────────────
  socket.on('join-room', ({ code }) => {
    const room = rooms[code.toUpperCase()];
    if (!room) {
      socket.emit('join-error', { msg: 'Phòng không tồn tại. Kiểm tra lại mã phòng.' });
      return;
    }
    if (room.players.length >= 2) {
      socket.emit('join-error', { msg: 'Phòng đã đủ 2 người.' });
      return;
    }

    room.players.push({ id: socket.id, color: 'white' });
    socket.join(code);
    socket.data.roomCode = code;
    socket.data.color    = 'white';

    // Tell joiner their color + board size
    socket.emit('game-start', { color: 'white', size: room.size });
    // Tell creator game has begun
    io.to(room.players[0].id).emit('game-start', { color: 'black', size: room.size });

    console.log(`  Room ${code}: game started`);
  });

  // ── RELAY EVENTS (no server-side validation) ─────
  socket.on('make-move', ({ x, y }) => {
    const code = socket.data.roomCode;
    if (code && rooms[code]) socket.to(code).emit('opponent-move', { x, y });
  });

  socket.on('pass-move', () => {
    const code = socket.data.roomCode;
    if (code && rooms[code]) socket.to(code).emit('opponent-pass');
  });

  socket.on('resign-move', () => {
    const code = socket.data.roomCode;
    if (code && rooms[code]) {
      socket.to(code).emit('opponent-resign');
      delete rooms[code];
    }
  });

  // ── CLEANUP ──────────────────────────────────────
  socket.on('disconnect', () => {
    const code = socket.data.roomCode;
    if (code && rooms[code]) {
      socket.to(code).emit('opponent-disconnected');
      delete rooms[code];
      console.log(`  Room ${code} closed`);
    }
    console.log(`[-] ${socket.id}`);
  });
});

// ── Start ────────────────────────────────────────────
const PORT = process.env.PORT || 3000;
server.listen(PORT, () =>
  console.log(`\n🎮  Cờ Vây server → http://localhost:${PORT}\n`)
);
