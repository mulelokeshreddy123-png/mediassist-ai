require('dotenv').config();
const express = require('express');
const http = require('http');
const cors = require('cors');
const helmet = require('helmet');
const morgan = require('morgan');
const rateLimit = require('express-rate-limit');
const { Server } = require('socket.io');

const connectDB = require('./config/db');
const errorHandler = require('./middleware/errorHandler');
const { attachIO } = require('./services/socketRegistry');

const authRoutes = require('./routes/auth');
const familyRoutes = require('./routes/family');
const insuranceRoutes = require('./routes/insurance');
const enquiryRoutes = require('./routes/enquiries');
const findCareRoutes = require('./routes/findcare');
const sharingRoutes = require('./routes/sharing');
const healthRoutes = require('./routes/health');
const chatRoutes = require('./routes/chat');

const app = express();
const server = http.createServer(app);

const io = new Server(server, {
  cors: { origin: process.env.CLIENT_ORIGIN || '*', credentials: true }
});
attachIO(io);

io.on('connection', (socket) => {
  socket.on('join', (userId) => socket.join(`user:${userId}`));
  socket.on('watch-share-link', (linkId) => socket.join(`share:${linkId}`));
});

connectDB();

app.use(helmet());
app.use(cors({ origin: process.env.CLIENT_ORIGIN || '*', credentials: true }));
app.use(express.json({ limit: '15mb' }));
app.use(morgan('dev'));
app.use('/uploads', express.static('uploads'));

const apiLimiter = rateLimit({ windowMs: 15 * 60 * 1000, max: 500 });
app.use('/api', apiLimiter);

// Every request under these paths eventually triggers an LLM call (chat
// generation, or policy extraction on upload). On a free tier — whether
// that's a rate-limited free LLM API or a local Ollama box with finite CPU —
// these are the endpoints worth protecting with a tighter, separate budget
// so one user (or one bug in the frontend retry logic) can't exhaust either
// your quota or your machine.
const llmLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  max: Number(process.env.LLM_RATE_LIMIT_PER_15MIN || 30),
  standardHeaders: true,
  legacyHeaders: false,
  message: { error: 'Too many AI requests from this account — please wait a few minutes before trying again.' }
});
app.use('/api/chat', llmLimiter);
app.use('/api/insurance/policies/upload', llmLimiter);

app.get('/api/health-check', (req, res) => res.json({ ok: true, service: 'mediassist-backend' }));

app.use('/api/auth', authRoutes);
app.use('/api/family', familyRoutes);
app.use('/api/insurance', insuranceRoutes);
app.use('/api/enquiries', enquiryRoutes);
app.use('/api/find-care', findCareRoutes);
app.use('/api/sharing', sharingRoutes);
app.use('/api/health', healthRoutes);
app.use('/api/chat', chatRoutes);

app.use(errorHandler);

const PORT = process.env.PORT || 5000;
server.listen(PORT, () => console.log(`[server] MediAssist backend running on :${PORT}`));

module.exports = { app, server, io };
