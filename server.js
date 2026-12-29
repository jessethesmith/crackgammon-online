"use strict";
/* ================================================================
   CRACKGAMMON — online two-player server.

   The server is authoritative: it holds the game state with the
   shipped rules engine (engine.js, extracted verbatim from the
   game), rolls the dice itself, validates every move against the
   engine's offered moves for the dice actually remaining, keeps
   provisional moves with Undo, enforces the Confirm lock (Confirm
   is accepted only when every die is used, no legal move remains,
   or the player has won), runs the 60-second turn clock (a timeout
   auto-confirms exactly as the game does), and broadcasts the full
   state after every accepted action.

   Every game opens with a roll-off (the backgammon start): the
   server rolls one die per side, ties re-roll, and the higher
   roll's owner plays both dice as the opening roll.

   Rooms are in-memory only, keyed by a short room code. The room
   creator plays White, the joiner plays Black. If a connection
   drops, the seat is held for 10 minutes and can be reclaimed with
   the seat token issued at join time.

   Serves the client (crackgammon-online.html) at / and accepts
   WebSocket connections on the same port (PORT env, default 3000).
   ================================================================ */
const http = require("http");
const fs = require("fs");
const path = require("path");
const crypto = require("crypto");
const { WebSocketServer } = require("ws");
const E = require("./engine.js");
const { newState, cloneState, offeredMoves, applyMove, applySlide, hasWon, opp } = E;

/* Match scoring, copied verbatim from the game's view layer
   (winPoints in crackgammon-coach.html) so the server awards the
   same 1/2/3 points the single-player game shows. */
function winPoints(s,w){
  var L=opp(w), lo=E.offOf(s,L), across=0, home=0, k, v, q, inz;
  for(k in s.b){
    v=s.b[k]; if(!v) continue;
    if((L==="W") !== (v>0)) continue;
    q=parseInt(k.split(",")[0],10);
    inz = L==="W" ? (q>=2) : (q<=-2);
    if(inz) across+=Math.abs(v); else home+=Math.abs(v);
  }
  if(E.offOf(s,w)>=13){
    if(lo>=1) return 1;
    return (home===0 && E.barOf(s,L)===0) ? 2 : 3;
  }
  if(lo>=1) return 1;
  return across>0 ? 3 : 2;
}

const PORT = process.env.PORT || 3000;
const CLIENT_FILE = path.join(__dirname, "crackgammon-online.html");
const TURN_MS = 60 * 1000;          /* the game's 60-second turn clock */
const SEAT_HOLD_MS = 10 * 60 * 1000; /* reconnect grace for a dropped seat */
const PASS_DELAY_MS = 600;           /* beat so both players see a pass roll */
const CODE_ALPHABET = "ABCDEFGHJKMNPQRSTUVWXYZ23456789"; /* no look-alikes */

/* ---------------- rooms ---------------- */
const rooms = new Map();

function newCode() {
  for (;;) {
    let code = "";
    for (let i = 0; i < 5; i++) code += CODE_ALPHABET[crypto.randomInt(CODE_ALPHABET.length)];
    if (!rooms.has(code)) return code;
  }
}
function newToken() { return crypto.randomBytes(12).toString("hex"); }

function freshGame(room) {
  stopClock(room);
  if (room.passTimer) { clearTimeout(room.passTimer); room.passTimer = null; }
  room.state = newState();
  room.turn = "W";
  room.phase = "awaitRoll"; /* "lobby" | "awaitRoll" | "moving" | "passing" | "over" */
  room.dice = [2, 5];
  room.remaining = [];
  room.dieUsed = [true, true];
  room.movesUsed = 0;
  room.doubles = false;
  room.history = [];
  room.passStreak = 0;
  room.winner = null;
  room.points = null;
  room.stalemate = false;
  room.started = false;
  room.rolloff = null;
}
function newRoom(code) {
  const room = {
    code,
    seats: {
      W: { ws: null, token: null, goneAt: null },
      B: { ws: null, token: null, goneAt: null }
    },
    clockTimer: null, tickTimer: null, clockDeadline: 0, passTimer: null
  };
  freshGame(room);
  room.phase = "lobby";
  return room;
}
function seatTaken(room, color) { return !!room.seats[color].token; }
function bothSeated(room) { return seatTaken(room, "W") && seatTaken(room, "B"); }

function timeLeft(room) {
  if (room.phase !== "moving") return 60;
  return Math.max(0, Math.ceil((room.clockDeadline - Date.now()) / 1000));
}

function publicState(room, events) {
  return {
    type: "state",
    code: room.code,
    state: room.state,
    turn: room.turn,
    phase: room.phase,
    dice: room.dice.slice(),
    remaining: room.remaining.slice(),
    dieUsed: room.dieUsed.slice(),
    movesUsed: room.movesUsed,
    doubles: room.doubles,
    historyLen: room.history.length,
    passStreak: room.passStreak,
    winner: room.winner,
    points: room.points,
    stalemate: room.stalemate,
    started: room.started,
    rolloff: room.rolloff,
    timeLeft: timeLeft(room),
    seats: {
      W: { present: seatTaken(room, "W"), connected: !!(room.seats.W.ws && room.seats.W.ws.readyState === 1) },
      B: { present: seatTaken(room, "B"), connected: !!(room.seats.B.ws && room.seats.B.ws.readyState === 1) }
    },
    events: events || []
  };
}
function send(ws, obj) {
  if (ws && ws.readyState === 1) { try { ws.send(JSON.stringify(obj)); } catch (e) {} }
}
function broadcast(room, events) {
  const msg = publicState(room, events);
  send(room.seats.W.ws, msg);
  send(room.seats.B.ws, msg);
}
function sendError(ws, msg) { send(ws, { type: "error", msg }); }

/* ---------------- turn flow (mirrors the game's own flow) ---------------- */
function offered(room) { return offeredMoves(room.state, room.turn, room.remaining); }

function confirmReadyRoom(room) {
  if (room.phase !== "moving") return false;
  if (hasWon(room.state, room.turn)) return true;
  if (!room.remaining.length) return true;
  return offered(room).length === 0;
}

function startClock(room) {
  stopClock(room);
  room.clockDeadline = Date.now() + TURN_MS;
  room.clockTimer = setTimeout(function () { onTimeout(room); }, TURN_MS);
  room.tickTimer = setInterval(function () {
    if (room.phase !== "moving") return;
    const msg = { type: "clock", timeLeft: timeLeft(room) };
    send(room.seats.W.ws, msg);
    send(room.seats.B.ws, msg);
  }, 1000);
}
function stopClock(room) {
  if (room.clockTimer) { clearTimeout(room.clockTimer); room.clockTimer = null; }
  if (room.tickTimer) { clearInterval(room.tickTimer); room.tickTimer = null; }
}

function endTurn(room, events) {
  stopClock(room);
  room.remaining = [];
  room.history = [];
  room.movesUsed = 0;
  room.turn = opp(room.turn);
  room.phase = "awaitRoll";
  broadcast(room, events);
}

function gameOver(room, w, events) {
  stopClock(room);
  room.phase = "over";
  room.winner = w;
  room.points = winPoints(room.state, w);
  room.history = [];
  events.push({ kind: "win", player: w, points: room.points });
  broadcast(room, events);
}

function onTimeout(room) {
  if (room.phase !== "moving") return;
  const events = [{ kind: "timeout", player: room.turn }];
  if (hasWon(room.state, room.turn)) { gameOver(room, room.turn, events); return; }
  room.history = [];
  endTurn(room, events);
}

function doRoll(room) {
  const d1 = 1 + crypto.randomInt(6), d2 = 1 + crypto.randomInt(6);
  beginRolledTurn(room, d1, d2, [{ kind: "roll", player: room.turn, dice: [d1, d2] }]);
}

/* Opening roll-off (Jesse, Dec 28, 2026 — the backgammon start):
   each side rolls ONE die; the higher roll wins, and the winner
   plays BOTH dice as the opening roll. Ties re-roll server-side,
   so the opening roll is never doubles and there is no opening
   Slide. Runs when the second player joins and on every rematch;
   the winner can be either color. */
function doRollOff(room, leadEvents) {
  const attempts = [];
  let w, b;
  do {
    w = 1 + crypto.randomInt(6);
    b = 1 + crypto.randomInt(6);
    attempts.push([w, b]);
  } while (w === b);
  const winner = w > b ? "W" : "B";
  room.turn = winner;
  room.rolloff = { attempts, winner, dice: [w, b], wDie: w, bDie: b };
  const events = (leadEvents || []).concat([
    { kind: "rolloff", attempts, winner, dice: [w, b], wDie: w, bDie: b },
    { kind: "roll", player: winner, dice: [w, b] }
  ]);
  beginRolledTurn(room, w, b, events);
}

function beginRolledTurn(room, d1, d2, events) {
  room.dice = [d1, d2];
  room.doubles = d1 === d2;
  room.remaining = room.doubles ? [d1, d1, d1, d1] : [d1, d2];
  room.dieUsed = [false, false];
  room.movesUsed = 0;
  room.history = [];
  room.started = true;
  if (!offered(room).length) {
    /* No legal move: the turn passes, exactly as the game does it. */
    room.passStreak++;
    events.push({ kind: "pass", player: room.turn, dice: [d1, d2] });
    if (room.passStreak >= 40) {
      room.phase = "over";
      room.stalemate = true;
      room.winner = null;
      events.push({ kind: "stalemate" });
      broadcast(room, events);
      return;
    }
    room.phase = "passing";
    broadcast(room, events);
    room.passTimer = setTimeout(function () {
      room.passTimer = null;
      if (room.phase !== "passing") return;
      room.remaining = [];
      room.history = [];
      room.turn = opp(room.turn);
      room.phase = "awaitRoll";
      broadcast(room, []);
    }, PASS_DELAY_MS);
    return;
  }
  room.passStreak = 0;
  room.phase = "moving";
  startClock(room);
  broadcast(room, events);
}

function moveKey(m) {
  return [m.type, m.from || "", m.to || "", m.die, m.bearKey || ""].join("|");
}
function markDieUsed(room, v) {
  if (room.doubles) return;
  for (let i = 0; i < 2; i++) if (!room.dieUsed[i] && room.dice[i] === v) { room.dieUsed[i] = true; return; }
}

function doMove(room, m) {
  const match = offered(room).find(function (o) { return moveKey(o) === moveKey(m); });
  if (!match) return null;
  room.history.push({
    state: cloneState(room.state),
    remaining: room.remaining.slice(),
    dieUsed: room.dieUsed.slice(),
    movesUsed: room.movesUsed
  });
  const before = cloneState(room.state);
  room.state = match.type === "slide" ? applySlide(room.state, room.turn, match)
                                       : applyMove(room.state, room.turn, match);
  if (match.type === "slide") room.remaining = [];
  else {
    room.remaining.splice(room.remaining.indexOf(match.die), 1);
    markDieUsed(room, match.die);
  }
  room.movesUsed++;
  return { kind: "move", player: room.turn, move: match, before, after: cloneState(room.state) };
}

function doUndo(room) {
  const snap = room.history.pop();
  if (!snap) return false;
  room.state = cloneState(snap.state);
  room.remaining = snap.remaining.slice();
  room.dieUsed = snap.dieUsed.slice();
  room.movesUsed = snap.movesUsed;
  return true;
}

/* ---------------- seats / lifecycle ---------------- */
function claimSeat(room, color, ws) {
  const seat = room.seats[color];
  seat.ws = ws;
  seat.goneAt = null;
  if (!seat.token) seat.token = newToken();
  ws.cgRoom = room;
  ws.cgColor = color;
  return seat.token;
}
function maybeStart(room) {
  if (room.phase === "lobby" && bothSeated(room)) {
    freshGame(room);
    doRollOff(room, [{ kind: "start" }]);
  }
}
function freeSeat(room, color) {
  const seat = room.seats[color];
  seat.ws = null;
  seat.token = null;
  seat.goneAt = null;
}
function destroyRoom(room) {
  stopClock(room);
  if (room.passTimer) { clearTimeout(room.passTimer); room.passTimer = null; }
  rooms.delete(room.code);
}
function afterSeatEmptied(room) {
  /* If a seat is gone for good, the game cannot continue: close the
     room and tell anyone still connected. */
  if (!seatTaken(room, "W") || !seatTaken(room, "B")) {
    const other = seatTaken(room, "W") ? room.seats.W.ws : room.seats.B.ws;
    destroyRoom(room);
    send(other, { type: "roomClosed", msg: "The other player left, so this room is closed. Create or join a new room to play again." });
  }
}

/* ---------------- HTTP + WebSocket ---------------- */
/* PWA shell assets, served next to the game page so the deployed
   game can be installed to a phone's home screen. sw.js and the
   manifest are no-cache so a new deploy reaches installed apps;
   icons are immutable enough to cache for a day. */
const STATIC_FILES = {
  "/manifest.json":        { file: "manifest.json",        type: "application/manifest+json", cache: "no-cache" },
  "/sw.js":                { file: "sw.js",                type: "application/javascript",    cache: "no-cache" },
  "/icon-192.png":         { file: "icon-192.png",         type: "image/png",                 cache: "public, max-age=86400" },
  "/icon-512.png":         { file: "icon-512.png",         type: "image/png",                 cache: "public, max-age=86400" },
  "/icon-maskable-512.png":{ file: "icon-maskable-512.png",type: "image/png",                 cache: "public, max-age=86400" }
};

const server = http.createServer(function (req, res) {
  if (req.url === "/" || req.url === "/index.html") {
    fs.readFile(CLIENT_FILE, function (err, data) {
      if (err) { res.writeHead(500, { "Content-Type": "text/plain" }); res.end("client file missing"); return; }
      res.writeHead(200, { "Content-Type": "text/html; charset=utf-8", "Cache-Control": "no-cache" });
      res.end(data);
    });
  } else if (STATIC_FILES[req.url]) {
    const asset = STATIC_FILES[req.url];
    fs.readFile(path.join(__dirname, asset.file), function (err, data) {
      if (err) { res.writeHead(404, { "Content-Type": "text/plain" }); res.end("not found"); return; }
      res.writeHead(200, { "Content-Type": asset.type, "Cache-Control": asset.cache });
      res.end(data);
    });
  } else if (req.url === "/healthz") {
    res.writeHead(200, { "Content-Type": "text/plain" });
    res.end("ok");
  } else {
    res.writeHead(404, { "Content-Type": "text/plain" });
    res.end("not found");
  }
});
const wss = new WebSocketServer({ server });

function requireTurn(ws, room, phase) {
  if (!room) { sendError(ws, "You are not in a room."); return false; }
  if (room.turn !== ws.cgColor) { sendError(ws, "It isn't your turn."); return false; }
  if (phase && room.phase !== phase) { sendError(ws, "You can't do that right now."); return false; }
  return true;
}

wss.on("connection", function (ws) {
  ws.on("message", function (data) {
    let msg;
    try { msg = JSON.parse(data.toString()); } catch (e) { return; }
    if (!msg || typeof msg.t !== "string") return;
    const room = ws.cgRoom || null;

    if (msg.t === "create") {
      if (room) { sendError(ws, "You are already in a room. Leave it first."); return; }
      const code = newCode();
      const r = newRoom(code);
      rooms.set(code, r);
      const token = claimSeat(r, "W", ws);
      send(ws, { type: "joined", code, color: "W", token });
      broadcast(r, []);
      return;
    }
    if (msg.t === "join") {
      if (room) { sendError(ws, "You are already in a room. Leave it first."); return; }
      const r = rooms.get(String(msg.code || "").toUpperCase().trim());
      if (!r) { sendError(ws, "No room with that code — check it and try again."); return; }
      if (seatTaken(r, "B")) { sendError(ws, "That room is already full — two players are in it."); return; }
      const token = claimSeat(r, "B", ws);
      send(ws, { type: "joined", code: r.code, color: "B", token });
      /* maybeStart always fires here (the join filled the last
         seat) and its roll-off broadcast is the start state — no
         second, event-less broadcast on top of it. */
      maybeStart(r);
      return;
    }
    if (msg.t === "rejoin") {
      const r = rooms.get(String(msg.code || "").toUpperCase().trim());
      if (!r) { sendError(ws, "That room is gone — create or join a new room."); return; }
      let color = null;
      for (const c of ["W", "B"]) if (r.seats[c].token && r.seats[c].token === msg.token) color = c;
      if (!color) { sendError(ws, "That seat is no longer being held — create or join a new room."); return; }
      const old = r.seats[color].ws;
      if (old && old !== ws) { try { old.close(); } catch (e) {} }
      claimSeat(r, color, ws);
      send(ws, { type: "joined", code: r.code, color, token: r.seats[color].token });
      broadcast(r, [{ kind: "rejoin", player: color }]);
      return;
    }
    if (!room) { sendError(ws, "You are not in a room."); return; }

    if (msg.t === "leave") {
      const color = ws.cgColor;
      ws.cgRoom = null; ws.cgColor = null;
      if (room.seats[color].ws === ws) freeSeat(room, color);
      send(ws, { type: "left" });
      afterSeatEmptied(room);
      return;
    }
    if (msg.t === "rematch") {
      if (room.phase !== "over") { sendError(ws, "The game isn't over yet."); return; }
      if (!bothSeated(room)) { sendError(ws, "Waiting for both players."); return; }
      freshGame(room);
      doRollOff(room, [{ kind: "rematch", player: ws.cgColor }]);
      return;
    }
    if (msg.t === "roll") {
      if (!bothSeated(room)) { sendError(ws, "Waiting for an opponent to join."); return; }
      if (!requireTurn(ws, room, "awaitRoll")) return;
      doRoll(room);
      return;
    }
    if (msg.t === "move") {
      if (!requireTurn(ws, room, "moving")) return;
      if (!msg.move || typeof msg.move !== "object") { sendError(ws, "That move isn't legal with the dice you have left."); return; }
      const ev = doMove(room, msg.move);
      if (!ev) { sendError(ws, "That move isn't legal with the dice you have left."); return; }
      broadcast(room, [ev]);
      return;
    }
    if (msg.t === "undo") {
      if (!requireTurn(ws, room, "moving")) return;
      if (!doUndo(room)) { sendError(ws, "Nothing to undo."); return; }
      broadcast(room, [{ kind: "undo", player: ws.cgColor }]);
      return;
    }
    if (msg.t === "confirm") {
      if (!requireTurn(ws, room, "moving")) return;
      if (!confirmReadyRoom(room)) {
        sendError(ws, "Confirm is locked until every die is used, or can't legally be played.");
        return;
      }
      const events = [{ kind: "confirm", player: room.turn }];
      if (hasWon(room.state, room.turn)) { gameOver(room, room.turn, events); return; }
      endTurn(room, events);
      return;
    }
  });

  ws.on("close", function () {
    const room = ws.cgRoom;
    if (!room) return;
    const color = ws.cgColor;
    ws.cgRoom = null; ws.cgColor = null;
    const seat = room.seats[color];
    if (seat.ws !== ws) return; /* a newer connection already reclaimed the seat */
    seat.ws = null;
    seat.goneAt = Date.now();
    broadcast(room, [{ kind: "disconnect", player: color }]);
    setTimeout(function () {
      /* Seat held for SEAT_HOLD_MS after a drop, then released. */
      if (seat.token && !seat.ws && seat.goneAt && Date.now() - seat.goneAt >= SEAT_HOLD_MS - 50) {
        freeSeat(room, color);
        afterSeatEmptied(room);
      }
    }, SEAT_HOLD_MS);
  });
});

server.listen(PORT, function () {
  console.log("Crackgammon online server listening on port " + PORT);
});
