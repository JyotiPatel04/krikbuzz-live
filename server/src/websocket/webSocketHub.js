import { WebSocketServer, WebSocket } from "ws";
import Ball from "../models/Ball.js";
import ChatMessage from "../models/ChatMessage.js";

export class WebSocketHub {
  constructor(server) {
    this.wss = new WebSocketServer({ noServer: true });
    this.subscribers = new Map();
    this.queues = new Map();
    this.latestSeq = new Map();
    server.on("upgrade", (request, socket, head) => {
      const url = new URL(request.url, "http://localhost");
      if (url.pathname !== "/ws") return socket.destroy();
      const matchId = url.searchParams.get("matchId");
      const since = Number(url.searchParams.get("since") || 0);
      if (!matchId || !/^[a-zA-Z0-9_-]{1,64}$/.test(matchId)) return socket.destroy();
      if (!Number.isSafeInteger(since) || since < 0) return socket.destroy();
      this.wss.handleUpgrade(request, socket, head, (ws) => {
        ws.matchId = matchId;
        ws.isAlive = true;
        ws.on("pong", () => { ws.isAlive = true; });
        ws.since = since;
        this.wss.emit("connection", ws, request);
      });
    });
    this.wss.on("connection", (ws) => this.connect(ws));
    this.heartbeat = setInterval(() => {
      for (const ws of this.wss.clients) {
        if (!ws.isAlive) { ws.terminate(); continue; }
        ws.isAlive = false;
        ws.ping();
      }
    }, 30000);
  }

  async connect(ws) {
    if (!this.subscribers.has(ws.matchId)) this.subscribers.set(ws.matchId, new Set());
    const clients = this.subscribers.get(ws.matchId);
    const replay = ws.since;
    const queue = [];
    ws.buffer = queue;
    ws.highWaterMark = replay;
    ws.replayComplete = false;
    clients.add(ws);
    ws.on("message", (data) => {
      try {
        const message = JSON.parse(data.toString());
        if (message.type === "resume" && Number.isInteger(message.since) && message.since >= 0) {
          this.replay(ws, message.since).catch((error) => {
            console.error("WebSocket replay failed:", error.message);
            ws.close(1011, "Replay unavailable");
          });
        }
      } catch {}
    });
    ws.on("close", () => clients.delete(ws));
    ws.on("error", () => ws.close());

    await this.replay(ws, replay);
  }

  async replay(ws, since) {
    ws.replayComplete = false;
    const tail = ws.replayPromise || Promise.resolve();
    const next = tail.catch(() => {}).then(async () => {
      if (ws.readyState !== WebSocket.OPEN) return;
      const latest = await Ball.findOne({ matchId: ws.matchId }).sort({ seq: -1 }).select("seq").lean();
      const watermark = latest?.seq || 0;
      const missed = await Ball.find({
        matchId: ws.matchId,
        seq: { $gt: since, $lte: watermark }
      }).sort({ seq: 1 }).lean();
      for (const ball of missed) this.send(ws, this.toBallEvent(ball));
      ws.highWaterMark = watermark;
      if (ws.replayPromise !== next) return;
      const queued = ws.buffer || [];
      ws.buffer = [];
      for (const event of queued) {
        if (event.type === "ball" && event.seq <= watermark) continue;
        this.send(ws, event);
      }
      ws.replayComplete = true;
    });
    ws.replayPromise = next;
    try {
      await next;
    } finally {
      if (ws.replayPromise === next) ws.replayPromise = null;
    }
  }

  toBallEvent(ball) {
    return {
      type: "ball", seq: ball.seq, innings: ball.innings, over: ball.over, ball: ball.ball,
      runs: ball.runs, extras: ball.extras, totalRuns: ball.totalRuns, wicket: ball.wicket,
      wicketType: ball.wicketType, isLegal: ball.isLegal, commentary: ball.commentary
    };
  }

  serialized(matchId, operation) {
    const previous = this.queues.get(matchId) || Promise.resolve();
    const next = previous.catch(() => {}).then(operation);
    this.queues.set(matchId, next);
    const cleanup = () => {
      if (this.queues.get(matchId) === next) this.queues.delete(matchId);
    };
    next.then(cleanup, cleanup);
    return next;
  }

  publish(matchId, event) {
    this.serialized(matchId, async () => {
      const seq = event.seq;
      if (event.type === "ball" && typeof seq === "number") {
        const last = this.latestSeq.get(matchId) || 0;
        if (seq <= last) return;
        this.latestSeq.set(matchId, seq);
      }
      const clients = this.subscribers.get(matchId) || new Set();
      for (const ws of clients) {
        if (ws.readyState !== WebSocket.OPEN) continue;
        if (event.type === "ball" && event.seq && event.seq <= ws.highWaterMark) continue;
        if (!ws.replayComplete) { ws.buffer.push(event); continue; }
        this.send(ws, event);
      }
    });
  }

  send(ws, event) {
    if (ws.readyState !== WebSocket.OPEN) return;
    if (ws.bufferedAmount > 2 * 1024 * 1024) {
      ws.close(1013, "Too much replay/live backlog");
      return;
    }
    ws.send(JSON.stringify(event), (error) => {
      if (error) ws.close();
    });
  }

  close() {
    clearInterval(this.heartbeat);
    this.wss.close();
  }
}
