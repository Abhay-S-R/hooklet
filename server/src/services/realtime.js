const { Server } = require('socket.io');
const jwt = require('jsonwebtoken');

let io;

function init(httpServer) {
  if (io) throw new Error('Socket.IO has already been initialized');

  io = new Server(httpServer, { maxHttpBufferSize: 100_000 });

  io.use((socket, next) => {
    const token = socket.handshake.auth?.token;
    if (typeof token !== 'string' || !token) {
      const error = new Error('Authentication required');
      error.data = { code: 'UNAUTHORIZED' };
      return next(error);
    }

    try {
      const payload = jwt.verify(token, process.env.JWT_SECRET || '', {
        algorithms: ['HS256'],
      });
      if (typeof payload.sub !== 'string' || !payload.sub) {
        throw new Error('Token subject is missing');
      }
      socket.user = { id: payload.sub };
      return next();
    } catch (_error) {
      const error = new Error('Authentication required');
      error.data = { code: 'UNAUTHORIZED' };
      return next(error);
    }
  });

  io.on('connection', (socket) => {
    socket.on('endpoint:join', async (endpointId, acknowledge) => {
      const ack = typeof acknowledge === 'function' ? acknowledge : () => {};
      if (typeof endpointId !== 'string' || !/^[a-f\d]{24}$/i.test(endpointId)) {
        ack({ ok: false });
        return;
      }

      try {
        // Load lazily to avoid a cycle: endpointService emits through this module.
        const endpointService = require('./endpoint.service');
        await endpointService.getOwned(socket.user.id, endpointId);
        await socket.join(`endpoint:${endpointId}`);
        ack({ ok: true, endpointId });
      } catch (_error) {
        // Do not reveal whether an endpoint exists for another user.
        ack({ ok: false });
      }
    });

    socket.on('endpoint:leave', async (endpointId, acknowledge) => {
      const ack = typeof acknowledge === 'function' ? acknowledge : () => {};
      if (typeof endpointId !== 'string' || !/^[a-f\d]{24}$/i.test(endpointId)) {
        ack({ ok: false });
        return;
      }

      await socket.leave(`endpoint:${endpointId}`);
      ack({ ok: true, endpointId });
    });
  });

  return io;
}

function emitToEndpoint(endpointId, event, data) {
  if (!io) return;
  const room = `endpoint:${endpointId}`;
  io.to(room).emit(event, data);
  if (event === 'endpoint:deleted') io.in(room).socketsLeave(room);
}

async function close() {
  if (!io) return;
  const activeServer = io;
  io = undefined;
  await new Promise((resolve) => activeServer.close(resolve));
}

module.exports = { init, emitToEndpoint, close };
