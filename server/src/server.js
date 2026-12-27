import http from "http";
import { createApp } from "./app.js";
import { connectDatabase } from "./config/db.js";
import { env } from "./config/env.js";
import { WebSocketHub } from "./websocket/webSocketHub.js";
import Match from "./models/Match.js";
import Prediction from "./models/Prediction.js";
import { startDemoSimulator, stopDemoSimulator } from "./simulator/demoSimulator.js";
import { startProviderSync, stopProviderSync } from "./services/providerSyncService.js";

try {
  await connectDatabase();
  console.log(`MongoDB connected: krikbuzz_live`);
} catch (error) {
  console.error("MongoDB startup failed:", error.message);
  process.exit(1);
}
const demoMatch = await Match.findById("demo").lean();
if (!demoMatch) {
  await Match.create({
    _id: "demo",
    title: "DEMO · Krikbuzz XI vs Sample XI",
    teamA: "Krikbuzz XI",
    teamB: "Sample XI",
    status: "live",
    currentInnings: 1,
    lockedInnings: null,
    lockedOver: null,
    cycle: 1,
    demoVersion: 2,
    maxOvers: 20,
    source: "demo",
    format: "T20",
    category: "Tournament"
  });
} else if ((demoMatch.demoVersion || 0) < 2) {
  await Prediction.updateMany(
    { matchId: "demo", cycle: demoMatch.cycle || 1, settled: false },
    { $set: { settled: true, points: null } }
  );
  await Match.updateOne({ _id: "demo" }, { $set: {
    title: "DEMO · Krikbuzz XI vs Sample XI",
    teamA: "Krikbuzz XI",
    teamB: "Sample XI",
    status: "live",
    currentInnings: 1,
    lockedInnings: null,
    lockedOver: null,
    cycle: (demoMatch.cycle || 1) + 1,
    demoVersion: 2,
    target: null,
    winner: null,
    result: "",
    playerOfTheMatch: "",
    inningsSummaries: [],
    currentBatsmen: [],
    currentBowler: "",
    partnership: { runs: 0, balls: 0 },
    source: "demo",
    format: "T20",
    category: "Tournament"
  } });
} else {
  await Match.updateOne({ _id: "demo" }, { $set: {
    title: "DEMO · Krikbuzz XI vs Sample XI",
    teamA: "Krikbuzz XI",
    teamB: "Sample XI",
    source: "demo",
    format: "T20",
    category: "Tournament"
  } });
}

const app = createApp();
const server = http.createServer(app);
const hub = new WebSocketHub(server);
app.locals.hub = hub;
startDemoSimulator({ hub });
startProviderSync(hub);

server.listen(env.port, () => console.log(`Krikbuzz Live backend listening on port ${env.port}`));

async function shutdown() {
  stopDemoSimulator();
  stopProviderSync();
  hub.close();
  server.close(async () => {
    const mongoose = (await import("mongoose")).default;
    await mongoose.disconnect();
    process.exit(0);
  });
}
process.on("SIGINT", shutdown);
process.on("SIGTERM", shutdown);
