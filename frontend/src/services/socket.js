import { io } from 'socket.io-client';

let socket = null;

export function getSocket(userId) {
  if (!socket) {
    socket = io('/', { path: '/socket.io' });
  }
  if (userId) socket.emit('join', userId);
  return socket;
}
