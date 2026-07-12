// Minimal undici shim for Workers — use global fetch; Agent is a no-op.
export class Agent {
  constructor() {}
  close() {}
  destroy() {}
}

export class ProxyAgent extends Agent {
  constructor() {
    super();
  }
}

export class EnvHttpProxyAgent extends Agent {}

export default { Agent, ProxyAgent, EnvHttpProxyAgent };
