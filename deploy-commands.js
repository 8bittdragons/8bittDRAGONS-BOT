
require("dotenv").config();

const {
  REST,
  Routes
} = require("discord.js");

const fs = require("fs");
const path = require("path");

const commands = [];

const commandsPath = path.join(__dirname, "src", "commands");

const commandFiles = fs.readdirSync(commandsPath)
  .filter(file => file.endsWith(".js"));

for (const file of commandFiles) {
  const command = require(path.join(commandsPath, file));

  if (!command.data) {
    console.warn(`Skipping invalid command: ${file}`);
    continue;
  }

  commands.push(command.data.toJSON());
}

const rest = new REST({ version: "10" })
  .setToken(process.env.DISCORD_TOKEN);

async function deployCommands() {
  try {
    if (!process.env.CLIENT_ID || !process.env.GUILD_ID) {
      throw new Error("CLIENT_ID or GUILD_ID is missing.");
    }

    console.log("Registering slash commands...");

    await rest.put(
      Routes.applicationGuildCommands(
        process.env.CLIENT_ID,
        process.env.GUILD_ID
      ),
      { body: commands }
    );

    console.log(`✅ Successfully registered ${commands.length} commands!`);
  } catch (error) {
    console.error("❌ Command deployment failed:", error);
    process.exitCode = 1;
  }
}

deployCommands();
