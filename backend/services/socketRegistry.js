// Lets any route/service emit WebSocket events without circular-importing server.js
let ioInstance = null;

function attachIO(io) { ioInstance = io; }

function emitToUser(userId, event, payload) {
  if (!ioInstance) return;
  ioInstance.to(`user:${userId}`).emit(event, payload);
}

function emitToShareWatchers(linkId, event, payload) {
  if (!ioInstance) return;
  ioInstance.to(`share:${linkId}`).emit(event, payload);
}

module.exports = { attachIO, emitToUser, emitToShareWatchers };
