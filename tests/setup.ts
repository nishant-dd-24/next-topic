// Runs before every test file: nothing reaches the network, whatever a test or the code does.
import { Socket } from 'node:net';

const closed = (): never => {
  throw new Error('Tests never reach the network. Use the stand-ins in tests/fakes.');
};
globalThis.fetch = closed;
Socket.prototype.connect = closed;
