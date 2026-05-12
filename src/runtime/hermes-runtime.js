import { mkdir, rm, writeFile } from 'node:fs/promises';
import { spawn } from 'node:child_process';
import { join } from 'node:path';
import { setTimeout as delay } from 'node:timers/promises';
import { buildTsukuyomiAgentConfig, redactConfig } from '../config.js';

function trimText(value) {
  return String(value ?? '').trim();
}

async function terminateChild(child) {
  if (child.exitCode !== null || child.signalCode !== null) return true;
  child.kill('SIGTERM');
  await delay(1200);
  if (child.exitCode !== null || child.signalCode !== null) return true;
  child.kill('SIGKILL');
  await delay(200);
  return child.exitCode !== null || child.signalCode !== null;
}

function waitForSpawn(child) {
  return new Promise((resolve, reject) => {
    const onSpawn = () => {
      cleanup();
      resolve();
    };
    const onError = (error) => {
      cleanup();
      reject(error);
    };
    const cleanup = () => {
      child.off('spawn', onSpawn);
      child.off('error', onError);
    };
    child.once('spawn', onSpawn);
    child.once('error', onError);
  });
}

export class HermesRuntimeManager {
  constructor(options = {}) {
    this.baseDir = trimText(options.baseDir) || join(process.cwd(), '.tsukuyomi-agent');
    this.command = trimText(options.command) || 'hermes';
    this.args = Array.isArray(options.args) && options.args.length ? options.args.slice() : ['gateway'];
    this.healthUrl = trimText(options.healthUrl) || 'http://127.0.0.1:8642/health';
    this.apiBaseUrl = trimText(options.apiBaseUrl) || 'http://127.0.0.1:8642/v1';
    this.launcher = typeof options.launcher === 'function' ? options.launcher : null;
    this.logger = options.logger || console;
    this.child = null;
    this.lastConfig = null;
    this.state = {
      status: 'idle',
      message: 'Idle'
    };
  }

  get paths() {
    return {
      root: this.baseDir,
      home: join(this.baseDir, 'hermes-home'),
      config: join(this.baseDir, 'agent-config.json'),
      state: join(this.baseDir, 'runtime.json'),
      logs: join(this.baseDir, 'logs')
    };
  }

  async ensureDirectories() {
    await mkdir(this.paths.root, { recursive: true, mode: 0o700 });
    await mkdir(this.paths.home, { recursive: true, mode: 0o700 });
    await mkdir(this.paths.logs, { recursive: true, mode: 0o700 });
  }

  async prepare(roomState = {}) {
    await this.ensureDirectories();
    const config = buildTsukuyomiAgentConfig({
      ...roomState,
      runtime: {
        ...(roomState.runtime || {}),
        appHome: this.baseDir,
        homeDir: this.paths.home,
        baseUrl: this.apiBaseUrl,
        healthUrl: this.healthUrl,
        installMode: 'app-owned',
        hermesEnabled: roomState.runtime?.hermesEnabled ?? true,
        fallbackEnabled: true
      }
    });

    await writeFile(this.paths.config, `${JSON.stringify(config, null, 2)}\n`, {
      encoding: 'utf8',
      mode: 0o600
    });
    await writeFile(this.paths.state, `${JSON.stringify({ status: 'prepared', updatedAt: new Date().toISOString() }, null, 2)}\n`, {
      encoding: 'utf8',
      mode: 0o600
    });

    this.lastConfig = config;
    return config;
  }

  async sync(roomState = {}) {
    const config = await this.prepare(roomState);
    return redactConfig(config);
  }

  async healthCheck() {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 1500);
    try {
      const response = await fetch(this.healthUrl, { method: 'GET', signal: controller.signal });
      return response.ok;
    } catch {
      return false;
    } finally {
      clearTimeout(timer);
    }
  }

  async start(roomState = {}) {
    const config = await this.prepare(roomState);
    if (await this.healthCheck()) {
      this.state = { status: 'running', message: 'Hermes already reachable' };
      return { started: false, alreadyRunning: true, config: redactConfig(config) };
    }

    const env = {
      ...process.env,
      ...config.hermes.env,
      HERMES_HOME: this.paths.home,
      TSUKUYOMI_AGENT_CONFIG: this.paths.config,
      TSUKUYOMI_AGENT_HOME: this.paths.root
    };

    if (this.launcher) {
      this.state = { status: 'starting', message: 'Launcher invoked' };
      const result = await this.launcher({
        command: this.command,
        args: this.args.slice(),
        cwd: this.paths.root,
        env,
        config,
        paths: this.paths
      });
      return { started: true, launcher: true, result, config: redactConfig(config) };
    }

    try {
      const child = spawn(this.command, this.args, {
        cwd: this.paths.root,
        env,
        windowsHide: true,
        stdio: ['ignore', 'pipe', 'pipe']
      });

      this.child = child;
      child.stdout?.on('data', (chunk) => {
        this.logger.info?.(String(chunk).trimEnd());
      });
      child.stderr?.on('data', (chunk) => {
        this.logger.warn?.(String(chunk).trimEnd());
      });

      await waitForSpawn(child);
      this.state = { status: 'running', message: 'Hermes process started' };
      child.once('exit', (code, signal) => {
        if (this.child === child) this.child = null;
        this.state = {
          status: code === 0 ? 'idle' : 'error',
          message: code === 0 ? 'Hermes stopped' : `Hermes exited (${signal ?? code})`
        };
      });
      return { started: true, config: redactConfig(config) };
    } catch (error) {
      this.child = null;
      this.state = { status: 'error', message: error.message };
      return { started: false, error: error.message, config: redactConfig(config) };
    }
  }

  async stop() {
    if (!this.child) {
      this.state = { status: 'idle', message: 'Hermes not running' };
      return { stopped: false };
    }

    const child = this.child;
    this.child = null;
    await terminateChild(child);
    this.state = { status: 'idle', message: 'Hermes stopped' };
    return { stopped: true };
  }

  async cleanup({ removeData = true } = {}) {
    await this.stop();
    if (removeData) {
      await rm(this.paths.root, { recursive: true, force: true });
    }
    return { removed: removeData };
  }

  snapshot() {
    return {
      ...this.state,
      running: Boolean(this.child),
      paths: { ...this.paths }
    };
  }
}
