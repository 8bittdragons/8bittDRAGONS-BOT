
"use strict";

const suspiciousPhrases = [
  "free nitro",
  "claim your nitro",
  "free steam gift",
  "claim your reward",
  "verify your wallet",
  "connect your wallet",
  "free crypto",
  "double your crypto",
  "steam account verification",
  "your account will be banned",
  "claim free robux",
  "free valorant points",
  "free vp generator",
  "limited time nitro"
];

const suspiciousDomains = [
  "discord-gift.site",
  "discordnitro.com",
  "steamcomunnity.com",
  "steamcommnunity.com",
  "steancommunity.com",
  "discord-airdrop.com"
];

const shortenerDomains = [
  "bit.ly",
  "tinyurl.com",
  "cutt.ly",
  "shorturl.at",
  "is.gd"
];

function extractUrls(content) {
  return content.match(/https?:\/\/[^\s<>()]+/gi) || [];
}

function getHostname(url) {
  try {
    return new URL(url).hostname.toLowerCase();
  } catch {
    return null;
  }
}

function detectScam(content) {
  const text = content.toLowerCase();
  const urls = extractUrls(content);

  const matchedPhrases = suspiciousPhrases.filter(
    phrase => text.includes(phrase)
  );

  const matchedDomains = [];

  let suspiciousUrl = false;

  for (const url of urls) {
    const hostname = getHostname(url);

    if (!hostname) {
      suspiciousUrl = true;
      continue;
    }

    if (
      suspiciousDomains.some(domain =>
        hostname === domain || hostname.endsWith(`.${domain}`)
      )
    ) {
      matchedDomains.push(hostname);
      suspiciousUrl = true;
    }

    // URL shorteners require caution when paired with scam language
    if (
      shortenerDomains.some(domain =>
        hostname === domain || hostname.endsWith(`.${domain}`)
      )
    ) {
      matchedDomains.push(hostname);
    }

    // Raw IP address URLs are suspicious
    if (/^\d{1,3}(\.\d{1,3}){3}$/.test(hostname)) {
      suspiciousUrl = true;
      matchedDomains.push(hostname);
    }
  }

  const hasScamPhrase = matchedPhrases.length > 0;
  const hasSuspiciousDomain = suspiciousUrl;
  const hasShortener = matchedDomains.some(domain =>
    shortenerDomains.includes(domain)
  );

  const detected =
    hasSuspiciousDomain ||
    (hasScamPhrase && (urls.length > 0 || hasShortener));

  return {
    detected,
    matchedPhrases,
    matchedDomains,
    urls
  };
}

module.exports = { detectScam };
