import WebSocket from "ws";

const clientCount = Number(process.env.WS_CLIENTS || 50);
const matchId = process.env.MATCH_ID || "demo";
const apiUrl = process.env.API_URL || "http://localhost:5000/api";
const socketUrl = new URL(process.env.WS_URL || "ws://localhost:5000/ws");
socketUrl.searchParams.set("matchId", matchId);

async function getBalls(since) {
  const response = await fetch(`${apiUrl}/matches/${encodeURIComponent(matchId)}/balls?since=${since}`);
  if (!response.ok) throw new Error(`Ball history request returned ${response.status}`);
  return (await response.json()).balls;
}

function waitForOpen(sockets) {
  return Promise.all(sockets.map((socket) => new Promise((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error("WebSocket connection timed out")), 10000);
    socket.once("open", () => { clearTimeout(timer); resolve(); });
    socket.once("error", (error) => { clearTimeout(timer); reject(error); });
  })));
}

async function verifyLiveFanout() {
  const history = await getBalls(0);
  const baselineSeq = history.at(-1)?.seq || 0;
  const received = Array.from({ length: clientCount }, () => []);
  const sockets = [];
  socketUrl.searchParams.set("since", String(baselineSeq));

  try {
    for (let index = 0; index < clientCount; index++) {
      const socket = new WebSocket(socketUrl);
      sockets.push(socket);
      socket.on("error", () => {});
      socket.on("message", (raw) => {
        try {
          const event = JSON.parse(raw.toString());
          if (event.type === "ball" && event.seq > baselineSeq) {
            received[index].push({ seq: event.seq, at: performance.now() });
          }
        } catch {}
      });
    }

    await waitForOpen(sockets);
    await new Promise((resolve, reject) => {
      const timer = setTimeout(() => reject(new Error("Timed out waiting for live ball fan-out")), 15000);
      const check = () => {
        if (received.every((events) => events.length > 0)) {
          clearTimeout(timer);
          resolve();
        }
      };
      for (const events of received) {
        if (events.length) { check(); break; }
      }
      sockets.forEach((socket) => socket.on("message", check));
    });

    const firstEvents = received.map((events) => events[0]);
    const counts = new Map();
    for (const event of firstEvents) counts.set(event.seq, (counts.get(event.seq) || 0) + 1);
    const [seq, sameBallClients] = [...counts].sort((a, b) => b[1] - a[1])[0];
    const times = firstEvents.filter((event) => event.seq === seq).map((event) => event.at);
    const spreadMs = Math.max(...times) - Math.min(...times);
    return {
      baselineSeq,
      liveSeq: seq,
      connectedClients: sockets.filter((socket) => socket.readyState === WebSocket.OPEN).length,
      sameBallClients,
      deliverySpreadMs: Number(spreadMs.toFixed(2))
    };
  } finally {
    sockets.forEach((socket) => socket.close());
  }
}

async function verifyResumeReplay() {
  const current = await getBalls(0);
  const highWaterSeq = current.at(-1)?.seq || 0;
  const since = Math.max(0, highWaterSeq - 5);
  const expected = current.filter((ball) => ball.seq > since).map((ball) => ball.seq);
  if (!expected.length) {
    return { requestedSince: since, expectedReplayCount: 0, receivedReplayCount: 0, replayCompleteAndOrdered: true };
  }
  const url = new URL(socketUrl);
  url.searchParams.set("since", String(highWaterSeq));
  const socket = new WebSocket(url);
  const received = [];

  try {
    await new Promise((resolve, reject) => {
      const timer = setTimeout(() => reject(new Error("Timed out waiting for resume replay")), 10000);
      socket.once("error", reject);
      socket.on("open", () => socket.send(JSON.stringify({ type: "resume", since })));
      socket.on("message", (raw) => {
        const event = JSON.parse(raw.toString());
        if (event.type !== "ball") return;
        received.push(event.seq);
        if (received.length >= expected.length) {
          clearTimeout(timer);
          resolve();
        }
      });
    });
    const replay = received.slice(0, expected.length);
    return {
      requestedSince: since,
      expectedReplayCount: expected.length,
      receivedReplayCount: replay.length,
      replayCompleteAndOrdered: JSON.stringify(replay) === JSON.stringify(expected)
    };
  } finally {
    socket.close();
  }
}

try {
  const fanout = await verifyLiveFanout();
  const replay = await verifyResumeReplay();
  const passed = fanout.connectedClients === clientCount &&
    fanout.sameBallClients === clientCount &&
    fanout.deliverySpreadMs < 1000 &&
    replay.replayCompleteAndOrdered;
  console.log(JSON.stringify({ clients: clientCount, fanout, replay, passed }));
  if (!passed) process.exitCode = 1;
} catch (error) {
  console.error(`WebSocket acceptance test failed: ${error.message}`);
  process.exitCode = 1;
}
