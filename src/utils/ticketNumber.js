
"use strict";

const Ticket = require("../models/Ticket");
const TicketCounter = require("../models/TicketCounter");

async function getNextTicketNumber(guildId) {
  // Check whether this server already has a counter.
  let counter = await TicketCounter.findOne({ guildId });

  // Initialize from the highest existing ticket number.
  if (!counter) {
    const latestTicket = await Ticket.findOne({ guildId })
      .sort({ ticketNumber: -1 })
      .select("ticketNumber")
      .lean();

    const initialSequence = latestTicket?.ticketNumber || 0;

    try {
      await TicketCounter.create({
        guildId,
        sequence: initialSequence
      });
    } catch (error) {
      // Another simultaneous request may have initialized it.
      if (error.code !== 11000) {
        throw error;
      }
    }
  }

  // Atomic increment: simultaneous requests get different numbers.
  const updatedCounter = await TicketCounter.findOneAndUpdate(
    { guildId },
    { $inc: { sequence: 1 } },
    {
      new: true,
      upsert: true,
      setDefaultsOnInsert: true
    }
  );

  return updatedCounter.sequence;
}

module.exports = { getNextTicketNumber };
