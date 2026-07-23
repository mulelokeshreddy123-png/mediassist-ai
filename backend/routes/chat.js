const express = require('express');
const router = express.Router();
const { auth } = require('../middleware/auth');
const Conversation = require('../models/Conversation');
const ChatMessage = require('../models/ChatMessage');
const Policy = require('../models/Policy');
const { similaritySearch } = require('../services/vectorStore');
const { answerInsuranceQuestion } = require('../services/ragService');
const { emitToUser } = require('../services/socketRegistry');

// ---------------------------------------------------------------------------
// This file is the "query-time" half of the RAG pipeline (the "ingest-time"
// half runs in routes/insurance.js's runExtraction, via vectorStore.upsertPolicyChunks).
//
//   1. RETRIEVE  -> vectorStore.similaritySearch()      (embeds the question,
//                                                         scoped cosine search)
//   2. AUGMENT   -> ragService formats retrieved chunks into the prompt
//   3. GENERATE  -> ragService.answerInsuranceQuestion() calls the LLM
//   4. PERSIST   -> save both turns + citations/retrieval trail to Mongo
// ---------------------------------------------------------------------------

// Create a new conversation, optionally scoped to specific policies.
router.post('/conversations', auth, async (req, res, next) => {
  try {
    const { title, scopePolicyIds = [] } = req.body;
    if (scopePolicyIds.length) {
      const count = await Policy.countDocuments({ _id: { $in: scopePolicyIds }, ownerAccountId: req.user.id });
      if (count !== scopePolicyIds.length) {
        return res.status(403).json({ error: 'One or more policyIds do not belong to this account' });
      }
    }
    const conversation = await Conversation.create({
      ownerAccountId: req.user.id,
      title: title || 'New conversation',
      scopePolicyIds
    });
    res.status(201).json({ conversation });
  } catch (err) { next(err); }
});

router.get('/conversations', auth, async (req, res, next) => {
  try {
    const conversations = await Conversation.find({ ownerAccountId: req.user.id }).sort({ updatedAt: -1 });
    res.json({ conversations });
  } catch (err) { next(err); }
});

router.get('/conversations/:id/messages', auth, async (req, res, next) => {
  try {
    const conversation = await Conversation.findOne({ _id: req.params.id, ownerAccountId: req.user.id });
    if (!conversation) return res.status(404).json({ error: 'Conversation not found' });
    const messages = await ChatMessage.find({ conversationId: conversation._id }).sort({ createdAt: 1 });
    res.json({ conversation, messages });
  } catch (err) { next(err); }
});

router.delete('/conversations/:id', auth, async (req, res, next) => {
  try {
    const conversation = await Conversation.findOneAndDelete({ _id: req.params.id, ownerAccountId: req.user.id });
    if (!conversation) return res.status(404).json({ error: 'Conversation not found' });
    await ChatMessage.deleteMany({ conversationId: conversation._id });
    res.json({ ok: true });
  } catch (err) { next(err); }
});

// The main RAG chatbot turn.
router.post('/conversations/:id/messages', auth, async (req, res, next) => {
  try {
    const { message } = req.body;
    if (!message || !message.trim()) return res.status(400).json({ error: 'message is required' });

    const conversation = await Conversation.findOne({ _id: req.params.id, ownerAccountId: req.user.id });
    if (!conversation) return res.status(404).json({ error: 'Conversation not found' });

    const userMessage = await ChatMessage.create({
      conversationId: conversation._id,
      role: 'user',
      content: message.trim()
    });

    // --- 1. RETRIEVE ---
    const retrievedChunks = await similaritySearch({
      query: message.trim(),
      ownerAccountId: req.user.id,
      policyIds: conversation.scopePolicyIds?.length ? conversation.scopePolicyIds : null,
      topK: Number(process.env.CHAT_TOP_K || 5)
    });

    // --- recent history for follow-up questions ("what about the second one?") ---
    const priorMessages = await ChatMessage.find({ conversationId: conversation._id })
      .sort({ createdAt: -1 })
      .limit(8)
      .lean();
    const conversationHistory = priorMessages.reverse().map((m) => ({ role: m.role, content: m.content }));

    // --- 2 & 3. AUGMENT + GENERATE ---
    const result = await answerInsuranceQuestion({
      question: message.trim(),
      retrievedChunks,
      conversationHistory: conversationHistory.slice(0, -1) // exclude the message we just saved
    });

    // --- 4. PERSIST ---
    const assistantMessage = await ChatMessage.create({
      conversationId: conversation._id,
      role: 'assistant',
      content: result.answer,
      retrievedChunks: retrievedChunks.map((c) => ({
        chunkId: c.chunkId, score: c.score, sourceLabel: c.sourceLabel, page: c.page, section: c.section
      })),
      citations: result.citations || [],
      groundedness: result.groundedness
    });

    conversation.updatedAt = new Date();
    if (conversation.title === 'New conversation') {
      conversation.title = message.trim().slice(0, 60);
    }
    await conversation.save();

    emitToUser(req.user.id, 'chat-message', { conversationId: conversation._id, message: assistantMessage });

    res.status(201).json({
      userMessage,
      assistantMessage,
      retrieval: retrievedChunks.map((c) => ({ sourceLabel: c.sourceLabel, page: c.page, section: c.section, score: Number(c.score.toFixed(3)) })),
      stub: !!result.stub
    });
  } catch (err) { next(err); }
});

module.exports = router;
