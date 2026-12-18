const { Server } = require('socket.io');

let io;

function init(httpServer) {
  io = new Server(httpServer, { maxHttpBufferSize: 100_000 });
  return io;
}

function emitToEndpoint(endpointId, event, data) {
  if (!io) return;
  io.to(`endpoint:${endpointId}`).emit(event, data);
}

async function close() {
  if (!io) return;
  const activeServer = io;
  io = undefined;
  await new Promise((resolve) => activeServer.close(resolve));
}

module.exports = { init, emitToEndpoint, close };
