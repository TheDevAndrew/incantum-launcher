'use strict';
// Testa a porta de jogo por UDP com o mesmo ping do launcher (RakNet) e imprime o status.json.
// Uso: node probe.js [auto|abrindo]
//   auto      -> testa o servidor: online (responde) | offline (porta recusa) | opening (nao responde nada = iniciando)
//   iniciando -> marca "opening" sem testar
const dgram = require('node:dgram');
const {randomBytes} = require('node:crypto');
const HOST = 'pal.nexorado.net', PORT = 34672;
const magic = Buffer.from('00ffff00fefefefefdfdfdfd12345678', 'hex');

function probe(host, port, waitMs = 1400) {
  return new Promise(resolve => {
    const socket = dgram.createSocket('udp4');
    const nonce = randomBytes(8), guid = randomBytes(8);
    let done = false, retry;
    const deadline = setTimeout(() => finish('unknown'), waitMs * 3);
    function finish(status) { if (done) return; done = true; clearTimeout(deadline); clearTimeout(retry); try { socket.close(); } catch {} resolve(status); }
    socket.on('error', err => finish(err.code === 'ECONNREFUSED' ? 'offline' : 'unknown'));
    socket.on('message', data => {
      for (const size of [8, 4]) {
        const offset = 1 + size + 8;
        if (data.length >= offset + 16 && data[0] === 0x1c && data.subarray(1, 1 + size).equals(nonce.subarray(0, size)) &&
            data.subarray(offset, offset + 16).equals(magic)) return finish('online');
      }
    });
    socket.connect(port, host, err => {
      if (err) return finish('unknown');
      if (done) return;
      clearTimeout(deadline);
      const send = size => socket.send(Buffer.concat([Buffer.from([1]), nonce.subarray(0, size), magic, guid]));
      send(8);
      retry = setTimeout(() => { send(4); retry = setTimeout(() => finish('offline'), waitMs); }, waitMs);
    });
  });
}

(async () => {
  const mode = (process.argv[2] || 'auto').toLowerCase();
  const found = mode === 'iniciando' || mode === 'abrindo' ? 'opening' : await probe(HOST, PORT);
  // o teste devolve unknown quando nada responde nem recusa; e o que se ve com o servidor subindo
  const state = found === 'unknown' ? 'opening' : found;
  process.stdout.write(JSON.stringify({state, checkedAt: new Date().toISOString()}) + '\n');
})();
