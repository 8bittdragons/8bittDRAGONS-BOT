
"use strict";

require("dotenv").config();

const {
  Client,
  GatewayIntentBits,
  Collection,
  Events
} = require("discord.js");

const mongoose = require("mongoose");
const fs = require("fs");
const path = require("path");

// =====================================
// CONFIGURATION
// =====================================

const REQUIRED_VARIABLES = [
  "DISCORD_TOKEN",
  "CLIENT_ID",
  "GUILD_ID",
  "MONGODB_URI"
];

const client = new Client({
  intents: [
    GatewayIntentBits.Guilds,
    GatewayIntentBits.GuildMembers,
    GatewayIntentBits.GuildMessages,
    GatewayIntentBits.MessageContent
  ]
});

client.commands = new Collection();

let isShuttingDown = false;

// =====================================
// LOAD COMMANDS
// =====================================

function loadCommands() {
  const commandsPath = path.join(
    __dirname,
    "src",
    "commands"
  );

  if (!fs.existsSync(commandsPath)) {
    throw new Error(`Commands folder not found: ${commandsPath}`);
  }

  const commandFiles = fs.readdirSync(commandsPath)
    .filter(file => file.endsWith(".js"));

  for (const file of commandFiles) {
    try {
      const filePath = path.join(commandsPath, file);
      const command = require(filePath);

      if (
        !command.data ||
        typeof command.execute !== "function"
      ) {
        console.warn(`⚠️ Skipping invalid command: ${file}`);
        continue;
      }

      const commandName = command.data.name;

      if (client.commands.has(commandName)) {
        console.warn(`⚠️ Duplicate command skipped: ${commandName}`);
        continue;
      }

      client.commands.set(commandName, command);

      console.log(`✅ Loaded command: ${commandName}`);

    } catch (error) {
      console.error(`❌ Failed to load command ${file}:`, error);
    }
  }

  console.log(`✅ Total commands loaded: ${client.commands.size}`);
}

// =====================================
// LOAD EVENTS SAFELY
// =====================================

function loadEvent(eventFile) {
  const eventPath = path.join(
    __dirname,
    "src",
    "events",
    eventFile
  );

  if (!fs.existsSync(eventPath)) {
    throw new Error(`Event file not found: ${eventPath}`);
  }

  const registerEvent = require(eventPath);

  if (typeof registerEvent !== "function") {
    throw new Error(
      `${eventFile} must export a function`
    );
  }

  registerEvent(client);

  console.log(`✅ Loaded event: ${eventFile}`);
}


function loadEvents() {
  const events = [
    "interactionCreate.js",
    "guildMemberAdd.js",
    "guildMemberRemove.js",
    "messageCreate.js",
    "raidProtection.js",
    "xpMessage.js",
    "youtubeUpdates.js"
  ];

  for (const eventFile of events) {
    loadEvent(eventFile);
  }

  console.log(`✅ Total events loaded: ${events.length}`);
}


// =====================================
// BOT READY
// =====================================

client.once(Events.ClientReady, (readyClient) => {
  console.log("");
  console.log("====================================");
  console.log("🐉 8BittDRAGONS BOT ONLINE");
  console.log("====================================");

  console.log(`🤖 Bot: ${readyClient.user.tag}`);
  console.log(`🆔 Bot ID: ${readyClient.user.id}`);
  console.log(`🌐 Servers: ${readyClient.guilds.cache.size}`);
  console.log(`⚡ Commands: ${client.commands.size}`);

  console.log(
    `💾 MongoDB: ${
      mongoose.connection.readyState === 1
        ? "Connected"
        : "Disconnected"
    }`
  );

  console.log("====================================");
  console.log("");
});

// =====================================
// DISCORD ERROR HANDLING
// =====================================

client.on(Events.Error, (error) => {
  console.error("❌ Discord Client Error:", error);
});

client.on(Events.Warn, (warning) => {
  console.warn("⚠️ Discord Warning:", warning);
});

client.on(Events.ShardError, (error, shardId) => {
  console.error(`❌ Discord Shard ${shardId} Error:`, error);
});

// =====================================
// MONGODB CONNECTION EVENTS
// =====================================

mongoose.connection.on("connected", () => {
  console.log("✅ MongoDB connection established");
});

mongoose.connection.on("disconnected", () => {
  console.warn("⚠️ MongoDB disconnected");
});

mongoose.connection.on("error", (error) => {
  console.error("❌ MongoDB Error:", error);
});

// =====================================
// PROCESS ERROR HANDLING
// =====================================

process.on("unhandledRejection", (error) => {
  console.error("❌ Unhandled Promise Rejection:", error);
});

process.on("uncaughtException", (error) => {
  console.error("❌ Uncaught Exception:", error);

  shutdown("uncaughtException").catch(console.error);
});

// =====================================
// DATABASE + BOT START
// =====================================

async function startBot() {
  try {
    console.log("🔍 Checking environment variables...");

    for (const key of REQUIRED_VARIABLES) {
      if (!process.env[key]) {
        throw new Error(
          `Missing environment variable: ${key}`
        );
      }
    }

    console.log("✅ Environment variables verified");

    // Load commands and events before login
    console.log("🔄 Loading commands...");
    loadCommands();

    if (client.commands.size === 0) {
        throw new Error("No valid slash commands were loaded.");
    }

    console.log("🔄 Loading Discord events...");
    loadEvents();

    // Connect MongoDB
    console.log("🔄 Connecting to MongoDB...");

    await mongoose.connect(process.env.MONGODB_URI, {
      serverSelectionTimeoutMS: 15000
    });

    console.log("✅ MongoDB connected successfully!");

    // Login Discord
    console.log("🔄 Logging into Discord...");

    await client.login(process.env.DISCORD_TOKEN);

  } catch (error) {
    console.error("❌ Bot startup failed:", error);

    await shutdown("startup failure");

    process.exitCode = 1;
  }
}

// =====================================
// GRACEFUL SHUTDOWN
// =====================================

async function shutdown(reason = "manual") {
  if (isShuttingDown) {
    return;
  }

  isShuttingDown = true;

  console.log("");
  console.log("🛑 Shutting down 8BittDRAGONS BOT...");
  console.log(`Reason: ${reason}`);

  try {
    client.destroy();

    if (mongoose.connection.readyState !== 0) {
      await mongoose.disconnect();
    }

    console.log("✅ Shutdown completed.");

  } catch (error) {
    console.error("❌ Shutdown Error:", error);

  }
}

// =====================================
// SYSTEM SIGNALS
// =====================================

process.once("SIGINT", () => {
  shutdown("SIGINT").finally(() => {
    process.exit(0);
  });
});

process.once("SIGTERM", () => {
  shutdown("SIGTERM").finally(() => {
    process.exit(0);
  });
});

// =====================================
// START APPLICATION
// =====================================

startBot();
