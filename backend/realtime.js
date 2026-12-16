/**
 * Small wrapper around Socket.IO so services and routes can push events
 * without importing the socket setup (avoids circular imports).
 */
let io = null;

export function setIo(server) {
  io = server;
}

export function getIo() {
  return io;
}

export function emitToSession(sessionId, event, payload) {
  if (!io) return;
  io.to(`session:${sessionId}`).emit(event, payload);
}

export function emitToDevice(socketId, event, payload) {
  if (!io || !socketId) return;
  io.to(socketId).emit(event, payload);
}

export function emitToOperators(sessionId, event, payload) {
  if (!io) return;
  io.to(`operators:${sessionId}`).emit(event, payload);
}
