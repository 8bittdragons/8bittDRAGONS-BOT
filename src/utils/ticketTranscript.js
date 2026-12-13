
"use strict";

function escapeHtml(value) {
  return String(value ?? "").replace(/[&<>"']/g, char => ({
    "&": "&amp;",
    "<": "&lt;",
    ">": "&gt;",
    '"': "&quot;",
    "'": "&#39;"
  })[char]);
}

async function generateTranscript(channel, maxMessages = 1000) {
  const messages = [];
  let before;

  while (messages.length < maxMessages) {
    const limit = Math.min(100, maxMessages - messages.length);

    const batch = await channel.messages.fetch({
      limit,
      ...(before ? { before } : {})
    });

    if (batch.size === 0) break;

    messages.push(...batch.values());
    before = batch.last().id;

    if (batch.size < limit) break;
  }

  messages.sort(
    (a, b) => a.createdTimestamp - b.createdTimestamp
  );

  const messageHtml = messages.map(message => {
    const attachments = [...message.attachments.values()]
      .map(file => `
        <li>
          <a href="${escapeHtml(file.url)}" target="_blank"
             rel="noopener noreferrer">
            ${escapeHtml(file.name || "Attachment")}
          </a>
        </li>
      `)
      .join("");

    const embeds = message.embeds
      .map(embed => {
        const text = [
          embed.title,
          embed.description
        ].filter(Boolean).join(" — ");

        return text
          ? `<p class="embed">${escapeHtml(text)}</p>`
          : "";
      })
      .join("");

    const content = escapeHtml(message.content)
      .replace(/\r?\n/g, "<br>");

    return `
      <article class="message">
        <div class="meta">
          <strong>${escapeHtml(message.author?.tag || "Unknown user")}</strong>
          <time>
            ${new Date(message.createdTimestamp).toLocaleString("en-IN")}
          </time>
        </div>

        ${content ? `<p>${content}</p>` : ""}
        ${attachments ? `<ul>${attachments}</ul>` : ""}
        ${embeds}
      </article>
    `;
  }).join("");

  return `<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="UTF-8">
<meta name="viewport" content="width=device-width, initial-scale=1">

<title>8BittDRAGONS Ticket Transcript</title>

<style>
body {
  font-family: Arial, sans-serif;
  background: #18191c;
  color: #f2f3f5;
  padding: 24px;
  max-width: 1000px;
  margin: auto;
}

h1 {
  color: #18c48f;
}

.message {
  background: #232428;
  padding: 14px;
  margin: 12px 0;
  border-radius: 8px;
  overflow-wrap: anywhere;
}

.meta {
  display: flex;
  gap: 12px;
  align-items: baseline;
  flex-wrap: wrap;
}

time {
  color: #aaa;
  font-size: 12px;
}

.message p {
  line-height: 1.5;
}

a {
  color: #18c48f;
}

.embed {
  border-left: 3px solid #5865f2;
  padding-left: 10px;
}
</style>
</head>

<body>
<h1>🐉 8BittDRAGONS Ticket Transcript</h1>

<p><strong>Channel:</strong> ${escapeHtml(channel.name)}</p>

<p><strong>Generated:</strong>
${escapeHtml(new Date().toLocaleString("en-IN"))}</p>

<p><strong>Messages included:</strong> ${messages.length}
${messages.length >= maxMessages
  ? "(Maximum reached; older messages may be omitted)"
  : ""}
</p>

${messageHtml}

</body>
</html>`;
}

module.exports = { generateTranscript };
