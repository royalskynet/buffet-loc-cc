import { createGame } from './game.js';

function secureRandom() {
  const buf = new Uint32Array(1);
  crypto.getRandomValues(buf);
  return buf[0] / 0x100000000;
}

export class Hub {
  constructor(ctx, env) {
    this.ctx = ctx;
    this.env = env;
    this.game = null;
  }

  makeGame() {
    if (this.game) return this.game;
    const storage = this.ctx.storage;
    const sql = (query, ...params) => {
      const cursor = storage.sql.exec(query, ...params);
      if (cursor && typeof cursor.toArray === 'function') return cursor.toArray();
      return cursor ? [...cursor] : [];
    };
    // blockConcurrencyWhile 只用於等候儲存層初始化，不包住任何模型呼叫。
    this.game = createGame({
      sql,
      fetch: (input, init) => fetch(input, init),
      now: () => Date.now(),
      rng: secureRandom,
      adminCode: this.env.ADMIN_CODE || '',
      ipSalt: this.env.IP_SALT || '',
    });
    return this.game;
  }

  async fetch(request) {
    return this.makeGame().handle(request);
  }
}

export default {
  async fetch(request, env) {
    const id = env.HUB.idFromName('main');
    return env.HUB.get(id).fetch(request);
  },
};
