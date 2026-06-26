const express = require('express');
const http = require('http');
const { Server } = require('socket.io');
const path = require('path');

const app = express();
const server = http.createServer(app);
const io = new Server(server, {
  cors: { origin: '*' },
  maxHttpBufferSize: 20e6, // 20 MB，支援語音資料傳輸
});

app.use(express.static(path.join(__dirname, 'public')));

const rooms = {};
const spinTimers = {};

// ══════════════════════════════════════════
// 題庫
// ══════════════════════════════════════════
// 真心話依深度分級：ice 破冰 / normal 普通 / deep 深入 / soul 靈魂拷問
const TRUTHS = {
  ice: [
    '你早上起床第一件事通常會做什麼？',
    '你最喜歡的食物是什麼？最討厭的呢？',
    '你手機桌布是什麼？為什麼選它？',
    '最近讓你笑出來的一件小事是什麼？',
    '你假日最喜歡怎麼度過？',
    '你有什麼奇怪但戒不掉的小習慣？',
    '你最近一首單曲循環的歌是什麼？',
    '如果可以擁有一種超能力，你想要哪一種？',
  ],
  normal: [
    '你做過最尷尬的事情是什麼？',
    '你最近一次說謊是什麼時候？對誰說的？',
    '你曾經在公共場合做過最丟臉的事是什麼？',
    '你偷偷羨慕在場哪個人的哪一點？',
    '你最近一次偷懶沒做該做的事是什麼？',
    '你手機相簿裡最多的是哪種照片？',
    '你曾經為了面子說過什麼謊？',
    '你有沒有翻過別人的限時動態翻到很後面？',
  ],
  deep: [
    '你人生中後悔最深的一件事是什麼？',
    '你最大的不安全感是什麼？',
    '你曾經喜歡過一個你覺得不可能在一起的人嗎？',
    '你最不想讓父母知道的秘密是什麼？',
    '你曾經對在場的某個人有過誤解嗎？',
    '有沒有一句話你一直想對某人說卻說不出口？',
    '你最近一次哭是為了什麼？',
    '你覺得自己最常戴著哪一種「面具」？',
  ],
  soul: [
    '如果今天是你人生最後一天，你最想做什麼、最後悔什麼？',
    '你害怕的是死亡本身，還是被遺忘？',
    '你覺得到目前為止，你活成了你想成為的人嗎？',
    '有沒有一個人，你到現在都還沒原諒？為什麼？',
    '你最深的孤獨感是在什麼時候出現的？',
    '如果能對五年前的自己說一句話，你會說什麼？',
    '你願意用十年壽命換取現在最想要的東西嗎？是什麼？',
    '你覺得真正了解你的人有幾個？',
  ],
};

const DARES = [
  '用你能想到最難聽的聲音唱一段歌曲',
  '用舞蹈動作表達你現在的心情，持續 30 秒',
  '模仿在場的某個人，讓大家猜你模仿誰',
  '說出你覺得在場最有魅力的人，並說原因',
  '連續說出 10 個你喜歡自己的優點',
  '模仿一種動物，直到有人猜出來才能停',
  '把你手機最近拍的 5 張照片展示給大家看',
  '用奇怪的外星人語氣自我介紹 30 秒',
  '在 30 秒內盡量做更多次深蹲',
  '表演你最近看過最搞笑的影片中的動作',
  '用只有形容詞的句子描述你的初戀',
  '假裝你是機器人，用機器語氣介紹自己 30 秒',
  '說出你今天最想做但沒做到的一件事，並說原因',
  '對著鏡頭做出你最自豪的表情包',
  '用三個 emoji 形容在場每一個人',
];

// 猜題大會：主角秘密選一個，其他人猜主角會選哪個
const GUESS_QUESTIONS = [
  { q: '突然多出一天完全自由的假期，TA 最可能拿來做什麼？', options: ['睡到自然醒耍廢', '出門到處玩', '追劇/打遊戲', '進修或做正事'] },
  { q: '如果中了一筆橫財，TA 會先做什麼？', options: ['立刻買想要的東西', '存起來/投資', '請大家吃大餐', '計畫一趟旅行'] },
  { q: '心情很差的時候，TA 最可能怎麼處理？', options: ['找人傾訴', '自己一個人靜一靜', '大吃大喝', '埋頭做別的事轉移'] },
  { q: '面對沒做過的新挑戰，TA 的反應通常是？', options: ['超興奮馬上衝', '先觀望再說', '緊張但會試', '能避就避'] },
  { q: 'TA 在群組裡通常扮演什麼角色？', options: ['帶話題的開心果', '安靜潛水的觀察者', '揪團發起人', '冷面吐槽役'] },
  { q: 'TA 最受不了朋友的哪種行為？', options: ['遲到不守時', '已讀不回', '說話不算話', '太愛炫耀'] },
  { q: '如果只能帶一樣東西去無人島，TA 會帶？', options: ['手機', '一本書', '最重要的人的照片', '一把好用的刀'] },
  { q: 'TA 私下最可能偷偷做的事是？', options: ['對著鏡子練表情', '半夜吃宵夜', '反覆看同一部老片', '自言自語演小劇場'] },
  { q: '吵架之後，TA 通常會？', options: ['主動先低頭', '冷戰等對方先', '假裝沒事跳過', '直接攤開來講清楚'] },
  { q: 'TA 心目中理想的週末夜晚是？', options: ['朋友聚會狂歡', '在家一個人放空', '和另一半約會', '通宵做喜歡的事'] },
];

// 默契考驗：兩人同題作答，答案吻合得分
const CHEMISTRY_QUESTIONS = [
  { q: '你們覺得友情中最重要的是？', options: ['誠實', '陪伴', '有趣', '互相支持'] },
  { q: '理想的出遊方式是？', options: ['說走就走', '事先排好行程', '跟著感覺走', '在家就好'] },
  { q: '比較能接受朋友的哪種缺點？', options: ['路癡', '健忘', '愛遲到', '嘴硬'] },
  { q: '收到禮物時更看重？', options: ['心意', '實用性', '驚喜感', '價格'] },
  { q: '半夜朋友打來訴苦，你會？', options: ['立刻接聽', '回訊息明天聊', '接但希望長話短說', '看心情'] },
  { q: '更想要哪一種超能力？', options: ['讀心術', '瞬間移動', '時間暫停', '隱形'] },
  { q: '一段關係裡你更怕？', options: ['被欺騙', '被冷落', '被誤解', '被遺忘'] },
  { q: '形容你們的關係比較像？', options: ['革命戰友', '歡樂損友', '心靈知己', '塑膠姐妹/兄弟'] },
];

// 眾人投票：一題丟給全場，每人作答，揭曉多數決
const GROUP_QUESTIONS = [
  { q: '出去玩，最不能少的是哪種人？', options: ['開車的司機', '排行程的軍師', '炒熱氣氛的諧星', '負責拍照的攝影師'] },
  { q: '朋友聚餐，最該被處罰的行為是？', options: ['遲到', '滑手機不講話', '只顧自己點菜', '吃完就閃'] },
  { q: '哪一種訊息最讓人焦慮？', options: ['「在嗎？」', '「我們聊聊」', '已讀不回', '老闆敲你'] },
  { q: '深夜最容易做的事是？', options: ['emo 想人生', '狂嗑宵夜', '報復性熬夜追劇', '翻舊照片/對話'] },
  { q: '一段友情最大的考驗是？', options: ['距離變遠', '價值觀不同', '其中一人變了', '金錢糾紛'] },
  { q: '哪個瞬間最有「長大了」的感覺？', options: ['開始怕生病', '懶得社交', '存錢比花錢開心', '爸媽變老了'] },
  { q: '最想刪掉重來的人生階段是？', options: ['尷尬的青春期', '迷惘的大學', '第一份工作', '某段感情'] },
  { q: '收到生日祝福，最希望是哪種？', options: ['手寫長文', '一通電話', '驚喜禮物', '本人出現'] },
];

// 熱座模式每局連續題數
const HOTSEAT_COUNT = 5;

// 印象標籤
const TAG_OPTIONS = [
  { emoji: '🥺', label: '真誠' },
  { emoji: '🤡', label: '搞笑' },
  { emoji: '🧠', label: '理性' },
  { emoji: '🔥', label: '大膽' },
  { emoji: '🌚', label: '神秘' },
  { emoji: '💖', label: '溫暖' },
  { emoji: '😈', label: '腹黑' },
  { emoji: '🦄', label: '特別' },
];

function genCode() {
  const c = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  return Array.from({ length: 4 }, () => c[Math.floor(Math.random() * c.length)]).join('');
}

function rand(arr) {
  return arr[Math.floor(Math.random() * arr.length)];
}

function publicRoom(room) {
  // 移除可能很大的 transient 欄位再廣播
  const { _spin, ...rest } = room;
  return rest;
}

function getPlayer(room, id) {
  return room.players.find(p => p.id === id);
}

function leaderboard(room) {
  return [...room.players]
    .map(p => ({ id: p.id, nickname: p.nickname, avatar: p.avatar, score: p.score || 0 }))
    .sort((a, b) => b.score - a.score);
}

function pairKey(a, b) {
  return [a, b].sort().join('|');
}

io.on('connection', (socket) => {
  socket.on('createRoom', ({ nickname, avatar, mode }) => {
    let code;
    do { code = genCode(); } while (rooms[code]);

    const player = makePlayer(socket.id, nickname, avatar, true);
    rooms[code] = freshRoom(code, socket.id, mode, player);

    socket.join(code);
    socket.data.roomCode = code;
    socket.emit('roomCreated', { code, room: publicRoom(rooms[code]) });
  });

  socket.on('joinRoom', ({ nickname, avatar, code }) => {
    const uCode = (code || '').toUpperCase().trim();
    const room = rooms[uCode];

    if (!room) return socket.emit('gameError', { msg: '找不到房間，請確認代碼' });
    if (room.gameState !== 'lobby') return socket.emit('gameError', { msg: '遊戲已開始，無法加入' });
    if (room.players.length >= 8) return socket.emit('gameError', { msg: '房間已滿（最多 8 人）' });

    const player = makePlayer(socket.id, nickname, avatar, false);
    room.players.push(player);
    room.stats[socket.id] = freshStats();
    socket.join(uCode);
    socket.data.roomCode = uCode;

    socket.emit('roomJoined', { code: uCode, room: publicRoom(room) });
    io.to(uCode).emit('roomUpdated', publicRoom(room));
  });

  socket.on('startGame', () => {
    const code = socket.data.roomCode;
    const room = rooms[code];
    if (!room || room.hostId !== socket.id || room.players.length < 2) return;

    room.gameState = 'spinning';
    io.to(code).emit('gameStarted', publicRoom(room));
  });

  socket.on('requestSpin', () => {
    const code = socket.data.roomCode;
    const room = rooms[code];
    if (!room || room.hostId !== socket.id) return;

    const playerIndex = Math.floor(Math.random() * room.players.length);
    io.to(code).emit('spinTo', { playerIndex });

    if (spinTimers[code]) clearTimeout(spinTimers[code]);
    spinTimers[code] = setTimeout(() => {
      if (!rooms[code]) return;
      room.currentPlayerIndex = playerIndex;
      room.gameState = 'selected';
      io.to(code).emit('playerSelected', {
        playerIndex,
        player: room.players[playerIndex],
      });
    }, 4300);
  });

  // 房主開啟「出題面板」選擇本回合模式
  socket.on('requestRoundPanel', () => {
    const code = socket.data.roomCode;
    const room = rooms[code];
    if (!room || room.hostId !== socket.id) return;

    if (room.mode === 'random') {
      const modes = ['classic', 'guess', 'chemistry', 'group', 'hotseat'];
      const picked = room.players.length >= 2 ? rand(modes) : 'classic';
      startRoundMode(room, picked, { auto: true });
    } else {
      room.gameState = 'panel';
      io.to(code).emit('showRoundPanel');
    }
  });

  // 房主選定回合模式
  socket.on('chooseRoundMode', ({ roundMode }) => {
    const code = socket.data.roomCode;
    const room = rooms[code];
    if (!room || room.hostId !== socket.id) return;
    if (!['classic', 'guess', 'chemistry', 'group', 'hotseat'].includes(roundMode)) return;
    startRoundMode(room, roundMode, {});
  });

  // ── 經典模式：主角自選真心話/大冒險 + 深度 ──
  socket.on('selectType', ({ type, level }) => {
    const code = socket.data.roomCode;
    const room = rooms[code];
    if (!room) return;
    const currentPlayer = room.players[room.currentPlayerIndex];
    if (!currentPlayer || currentPlayer.id !== socket.id) return;

    let question;
    if (type === 'truth') {
      const lv = TRUTHS[level] ? level : 'normal';
      question = rand(TRUTHS[lv]);
      room.currentLevel = lv;
    } else {
      question = rand(DARES);
      room.currentLevel = null;
    }
    room.currentType = type;
    room.currentQuestion = question;
    room.gameState = 'answering';
    io.to(code).emit('questionReady', { type, question, level: room.currentLevel });
  });

  socket.on('submitAnswer', ({ answer }) => {
    const room = rooms[socket.data.roomCode];
    if (!room) return;
    const cp = room.players[room.currentPlayerIndex];
    if (!cp || cp.id !== socket.id) return;

    room.currentAnswer = (answer || '').trim();
    room.votes = {};
    room.gameState = 'voting';
    io.to(room.code).emit('answerSubmitted', {
      answer: room.currentAnswer, question: room.currentQuestion,
      type: room.currentType, player: cp,
    });
  });

  socket.on('submitVoiceAnswer', ({ audioData, mimeType }) => {
    const room = rooms[socket.data.roomCode];
    if (!room) return;
    const cp = room.players[room.currentPlayerIndex];
    if (!cp || cp.id !== socket.id) return;

    room.currentAnswer = '[語音回答 🎤]';
    room.votes = {};
    room.gameState = 'voting';
    io.to(room.code).emit('voiceAnswerSubmitted', {
      audioData, mimeType, question: room.currentQuestion,
      type: room.currentType, player: cp, answer: room.currentAnswer,
    });
  });

  socket.on('submitVote', ({ vote }) => {
    const room = rooms[socket.data.roomCode];
    if (!room || room.gameState !== 'voting') return;
    const cp = room.players[room.currentPlayerIndex];
    if (!cp || socket.id === cp.id || room.votes[socket.id]) return;

    room.votes[socket.id] = vote;
    io.to(room.code).emit('voteUpdated', { votes: room.votes, voterId: socket.id });

    const eligible = room.players.filter(p => p.id !== cp.id);
    if (eligible.length > 0 && eligible.every(p => room.votes[p.id])) {
      finishClassicRound(room);
    }
  });

  // ── 印象標籤（結果頁，可即時貼） ──
  socket.on('submitTag', ({ targetId, emoji }) => {
    const room = rooms[socket.data.roomCode];
    if (!room) return;
    const valid = TAG_OPTIONS.some(t => t.emoji === emoji);
    if (!valid || socket.id === targetId) return;
    if (!room.impressions[targetId]) room.impressions[targetId] = {};
    // 一人一輪一票：用 roundTag 紀錄避免重複
    room.roundTags = room.roundTags || {};
    if (room.roundTags[socket.id]) return;
    room.roundTags[socket.id] = emoji;

    room.impressions[targetId][emoji] = (room.impressions[targetId][emoji] || 0) + 1;
    room.tagTotals[emoji] = (room.tagTotals[emoji] || 0) + 1;

    io.to(room.code).emit('tagUpdated', {
      targetId,
      impressions: room.impressions[targetId],
      voterId: socket.id,
    });
  });

  // ── 猜題大會：主角秘密選答 ──
  socket.on('guessSecretPick', ({ optionIndex }) => {
    const room = rooms[socket.data.roomCode];
    if (!room || room.gameState !== 'guess-picking') return;
    const cp = room.players[room.currentPlayerIndex];
    if (!cp || cp.id !== socket.id) return;

    room._spin = room._spin || {};
    room._spin.secretPick = optionIndex;
    room.gameState = 'guess-guessing';
    io.to(room.code).emit('guessStartGuessing', {
      player: cp, question: room.currentQuestion, options: room.currentOptions,
    });
  });

  // ── 猜題大會：其他人猜 ──
  socket.on('guessSubmit', ({ optionIndex }) => {
    const room = rooms[socket.data.roomCode];
    if (!room || room.gameState !== 'guess-guessing') return;
    const cp = room.players[room.currentPlayerIndex];
    if (!cp || socket.id === cp.id) return;
    room._spin.guesses = room._spin.guesses || {};
    if (room._spin.guesses[socket.id] !== undefined) return;

    room._spin.guesses[socket.id] = optionIndex;
    io.to(room.code).emit('guessVoteUpdated', { voterId: socket.id });

    const eligible = room.players.filter(p => p.id !== cp.id);
    if (eligible.every(p => room._spin.guesses[p.id] !== undefined)) {
      finishGuessRound(room);
    }
  });

  // ── 默契考驗：兩人各自作答 ──
  socket.on('chemistrySubmit', ({ optionIndex }) => {
    const room = rooms[socket.data.roomCode];
    if (!room || room.gameState !== 'chemistry-answering') return;
    const pair = room._spin.pair;
    if (!pair || !pair.includes(socket.id)) return;
    room._spin.picks = room._spin.picks || {};
    if (room._spin.picks[socket.id] !== undefined) return;

    room._spin.picks[socket.id] = optionIndex;
    io.to(room.code).emit('chemistryPickUpdated', { voterId: socket.id });

    if (pair.every(id => room._spin.picks[id] !== undefined)) {
      finishChemistryRound(room);
    }
  });

  // ── 眾人投票：全場每人作答 ──
  socket.on('groupVote', ({ optionIndex }) => {
    const room = rooms[socket.data.roomCode];
    if (!room || room.gameState !== 'group-voting') return;
    room._spin.groupVotes = room._spin.groupVotes || {};
    if (room._spin.groupVotes[socket.id] !== undefined) return;

    room._spin.groupVotes[socket.id] = optionIndex;
    io.to(room.code).emit('groupVoteUpdated', { voterId: socket.id });

    if (room.players.every(p => room._spin.groupVotes[p.id] !== undefined)) {
      finishGroupRound(room);
    }
  });

  // ── 熱座模式：主角逐題作答 ──
  socket.on('hotseatAnswer', ({ answer }) => {
    const room = rooms[socket.data.roomCode];
    if (!room || room.gameState !== 'hotseat') return;
    const cp = room.players[room.currentPlayerIndex];
    if (!cp || cp.id !== socket.id) return;
    const hs = room._spin.hotseat;
    if (!hs) return;

    hs.answers.push({ question: hs.questions[hs.idx], answer: (answer || '').trim() });
    hs.idx += 1;

    if (hs.idx < hs.questions.length) {
      io.to(room.code).emit('hotseatNext', {
        player: cp, index: hs.idx, total: hs.questions.length,
        question: hs.questions[hs.idx],
        answeredCount: hs.answers.length,
      });
    } else {
      finishHotseatRound(room);
    }
  });

  socket.on('nextRound', () => {
    const room = rooms[socket.data.roomCode];
    if (!room || room.hostId !== socket.id) return;
    resetRoundState(room);
    room.gameState = 'spinning';
    io.to(room.code).emit('nextRound', publicRoom(room));
  });

  // ── 結束遊戲 → 最終報告 ──
  socket.on('endGame', () => {
    const room = rooms[socket.data.roomCode];
    if (!room || room.hostId !== socket.id) return;
    room.gameState = 'report';
    io.to(room.code).emit('finalReport', buildReport(room));
  });

  socket.on('backToLobby', () => {
    const room = rooms[socket.data.roomCode];
    if (!room || room.hostId !== socket.id) return;
    // 保留玩家，重置分數與統計
    room.players.forEach(p => { p.score = 0; });
    room.history = [];
    room.impressions = {};
    room.tagTotals = {};
    room.chemistryPairs = {};
    room.answerArchive = {};
    Object.keys(room.stats).forEach(id => { room.stats[id] = freshStats(); });
    room.roundCount = 0;
    resetRoundState(room);
    room.gameState = 'lobby';
    io.to(room.code).emit('returnedToLobby', publicRoom(room));
  });

  socket.on('disconnect', () => {
    const code = socket.data.roomCode;
    if (!code || !rooms[code]) return;
    const room = rooms[code];
    const idx = room.players.findIndex(p => p.id === socket.id);
    if (idx === -1) return;
    room.players.splice(idx, 1);

    if (room.players.length === 0) {
      if (spinTimers[code]) clearTimeout(spinTimers[code]);
      delete rooms[code];
      return;
    }
    if (room.hostId === socket.id) {
      room.hostId = room.players[0].id;
      room.players[0].isHost = true;
    }
    io.to(code).emit('playerLeft', { room: publicRoom(room), leftId: socket.id });
  });
});

// ══════════════════════════════════════════
// 工廠 / 重置
// ══════════════════════════════════════════
function makePlayer(id, nickname, avatar, isHost) {
  return { id, nickname, avatar, isHost, score: 0 };
}

function freshStats() {
  return { believeReceived: 0, doubtReceived: 0, classicRounds: 0, guessRight: 0, guessTotalAbout: 0 };
}

function freshRoom(code, hostId, mode, hostPlayer) {
  return {
    code, hostId, mode: mode || 'choice',
    players: [hostPlayer], gameState: 'lobby',
    currentPlayerIndex: null, currentQuestion: null, currentOptions: null,
    currentAnswer: null, currentType: null, currentLevel: null,
    roundMode: null, votes: {},
    history: [], roundCount: 0,
    impressions: {}, tagTotals: {}, roundTags: {},
    chemistryPairs: {}, answerArchive: {},
    stats: { [hostId]: freshStats() },
    tagOptions: TAG_OPTIONS,
    _spin: {},
  };
}

function resetRoundState(room) {
  room.currentPlayerIndex = null;
  room.currentQuestion = null;
  room.currentOptions = null;
  room.currentAnswer = null;
  room.currentType = null;
  room.currentLevel = null;
  room.roundMode = null;
  room.votes = {};
  room.roundTags = {};
  room._spin = {};
}

// ══════════════════════════════════════════
// 回合啟動
// ══════════════════════════════════════════
function startRoundMode(room, roundMode, { auto }) {
  room.roundMode = roundMode;
  room._spin = {};
  room.roundTags = {};

  if (roundMode === 'classic') {
    room.gameState = 'choosing';
    io.to(room.code).emit('showTypeChoice', { auto: !!auto });
  } else if (roundMode === 'guess') {
    const g = rand(GUESS_QUESTIONS);
    room.currentQuestion = g.q;
    room.currentOptions = g.options;
    room.gameState = 'guess-picking';
    io.to(room.code).emit('guessStartPicking', {
      player: room.players[room.currentPlayerIndex],
      question: g.q, options: g.options,
    });
  } else if (roundMode === 'chemistry') {
    const cp = room.players[room.currentPlayerIndex];
    const others = room.players.filter(p => p.id !== cp.id);
    const partner = rand(others);
    const c = rand(CHEMISTRY_QUESTIONS);
    room.currentQuestion = c.q;
    room.currentOptions = c.options;
    room._spin.pair = [cp.id, partner.id];
    room.gameState = 'chemistry-answering';
    io.to(room.code).emit('chemistryStart', {
      playerA: cp, playerB: partner,
      question: c.q, options: c.options,
    });
  } else if (roundMode === 'group') {
    const g = rand(GROUP_QUESTIONS);
    room.currentQuestion = g.q;
    room.currentOptions = g.options;
    room._spin.groupVotes = {};
    room.gameState = 'group-voting';
    io.to(room.code).emit('groupStart', { question: g.q, options: g.options, players: room.players });
  } else if (roundMode === 'hotseat') {
    const cp = room.players[room.currentPlayerIndex];
    // 連續抽 5 題（混合各深度，不重複）
    const pool = [...TRUTHS.ice, ...TRUTHS.normal, ...TRUTHS.deep, ...TRUTHS.soul];
    const qs = [];
    while (qs.length < HOTSEAT_COUNT && pool.length) {
      qs.push(pool.splice(Math.floor(Math.random() * pool.length), 1)[0]);
    }
    room._spin.hotseat = { questions: qs, idx: 0, answers: [] };
    room.gameState = 'hotseat';
    io.to(room.code).emit('hotseatStart', {
      player: cp, total: qs.length,
      index: 0, question: qs[0],
    });
  }
}

// ══════════════════════════════════════════
// 回合結算
// ══════════════════════════════════════════
function finishClassicRound(room) {
  const cp = room.players[room.currentPlayerIndex];
  const believeCount = Object.values(room.votes).filter(v => v === 'believe').length;
  const doubtCount = Object.values(room.votes).filter(v => v === 'doubt').length;

  // 計分：被相信每票 +1
  cp.score = (cp.score || 0) + believeCount;
  const st = room.stats[cp.id];
  if (st) {
    st.believeReceived += believeCount;
    st.doubtReceived += doubtCount;
    st.classicRounds += 1;
  }

  // 收進個人答案檔案（真心話才有文字內容）
  if (room.currentType === 'truth') {
    if (!room.answerArchive[cp.id]) room.answerArchive[cp.id] = [];
    room.answerArchive[cp.id].push({ question: room.currentQuestion, answer: room.currentAnswer });
  }

  room.roundCount += 1;
  const entry = {
    round: room.roundCount, roundMode: 'classic',
    player: { ...cp }, type: room.currentType, level: room.currentLevel,
    question: room.currentQuestion, answer: room.currentAnswer,
    votes: { ...room.votes }, believeCount, doubtCount,
  };
  room.history.push(entry);
  room.gameState = 'results';

  io.to(room.code).emit('votingComplete', {
    believeCount, doubtCount, votes: room.votes,
    players: room.players, history: room.history,
    leaderboard: leaderboard(room),
    tagOptions: TAG_OPTIONS,
    targetId: cp.id,
  });
}

function finishGuessRound(room) {
  const cp = room.players[room.currentPlayerIndex];
  const secret = room._spin.secretPick;
  const guesses = room._spin.guesses || {};

  let rightCount = 0;
  const detail = [];
  room.players.forEach(p => {
    if (p.id === cp.id) return;
    const g = guesses[p.id];
    const correct = g === secret;
    if (correct) { rightCount++; p.score = (p.score || 0) + 2; }
    const st = room.stats[cp.id];
    if (st) { st.guessTotalAbout += 1; if (correct) st.guessRight += 1; }
    detail.push({ id: p.id, nickname: p.nickname, avatar: p.avatar, guess: g, correct });
  });
  // 主角因「被猜中」得分：越多人懂你 +1/人
  cp.score = (cp.score || 0) + rightCount;

  room.roundCount += 1;
  const entry = {
    round: room.roundCount, roundMode: 'guess',
    player: { ...cp }, question: room.currentQuestion,
    options: room.currentOptions, secret, detail, rightCount,
    answer: room.currentOptions[secret],
  };
  room.history.push(entry);
  room.gameState = 'results';

  io.to(room.code).emit('guessComplete', {
    player: cp, question: room.currentQuestion, options: room.currentOptions,
    secret, detail, rightCount, totalGuessers: detail.length,
    leaderboard: leaderboard(room), history: room.history,
  });
}

function finishChemistryRound(room) {
  const [idA, idB] = room._spin.pair;
  const a = getPlayer(room, idA), b = getPlayer(room, idB);
  const pickA = room._spin.picks[idA], pickB = room._spin.picks[idB];
  const match = pickA === pickB;

  if (match && a && b) { a.score += 3; b.score += 3; }

  // 累積默契組合統計
  const key = pairKey(idA, idB);
  if (!room.chemistryPairs[key]) {
    room.chemistryPairs[key] = { a: { ...a }, b: { ...b }, matches: 0, total: 0 };
  }
  room.chemistryPairs[key].total += 1;
  if (match) room.chemistryPairs[key].matches += 1;

  room.roundCount += 1;
  const entry = {
    round: room.roundCount, roundMode: 'chemistry',
    playerA: { ...a }, playerB: { ...b },
    question: room.currentQuestion, options: room.currentOptions,
    pickA, pickB, match,
    answer: `${a.nickname}:${room.currentOptions[pickA]} / ${b.nickname}:${room.currentOptions[pickB]}`,
  };
  room.history.push(entry);
  room.gameState = 'results';

  io.to(room.code).emit('chemistryComplete', {
    playerA: a, playerB: b, question: room.currentQuestion,
    options: room.currentOptions, pickA, pickB, match,
    leaderboard: leaderboard(room), history: room.history,
  });
}

function finishGroupRound(room) {
  const votes = room._spin.groupVotes;
  const counts = room.currentOptions.map((_, i) =>
    Object.values(votes).filter(v => v === i).length);
  const maxCount = Math.max(...counts);
  const majorityIdxs = counts.map((c, i) => c === maxCount ? i : -1).filter(i => i >= 0);

  // 站在多數方 +1（與大家有共識）
  const detail = [];
  room.players.forEach(p => {
    const v = votes[p.id];
    const inMajority = majorityIdxs.includes(v);
    if (inMajority) p.score = (p.score || 0) + 1;
    detail.push({ id: p.id, nickname: p.nickname, avatar: p.avatar, pick: v });
  });

  const consensus = maxCount / room.players.length; // 共識度
  room.roundCount += 1;
  const entry = {
    round: room.roundCount, roundMode: 'group',
    question: room.currentQuestion, options: room.currentOptions,
    counts, majorityIdxs, detail, consensus,
    answer: majorityIdxs.map(i => room.currentOptions[i]).join(' / '),
    player: { nickname: '全場', avatar: '🙋', id: 'group' },
  };
  room.history.push(entry);
  room.gameState = 'results';

  io.to(room.code).emit('groupComplete', {
    question: room.currentQuestion, options: room.currentOptions,
    counts, majorityIdxs, detail, consensus,
    leaderboard: leaderboard(room), history: room.history,
  });
}

function finishHotseatRound(room) {
  const cp = room.players[room.currentPlayerIndex];
  const hs = room._spin.hotseat;

  // 勇敢坐熱座答完所有題：每題 +1
  cp.score = (cp.score || 0) + hs.answers.length;

  // 收進個人答案檔案
  if (!room.answerArchive[cp.id]) room.answerArchive[cp.id] = [];
  hs.answers.forEach(a => room.answerArchive[cp.id].push(a));

  room.roundCount += 1;
  const entry = {
    round: room.roundCount, roundMode: 'hotseat',
    player: { ...cp }, answers: hs.answers,
    question: `🪑 熱座連答 ${hs.answers.length} 題`,
    answer: hs.answers.map(a => a.answer).filter(Boolean).join('｜') || '（略過）',
  };
  room.history.push(entry);
  room.gameState = 'results';

  io.to(room.code).emit('hotseatComplete', {
    player: cp, answers: hs.answers,
    leaderboard: leaderboard(room), history: room.history,
  });
}

// ══════════════════════════════════════════
// 最終報告
// ══════════════════════════════════════════
function buildReport(room) {
  const awards = [];

  // 人氣王（最高分）
  const lb = leaderboard(room);
  if (lb.length && lb[0].score > 0) {
    awards.push({ icon: '👑', title: '本局人氣王', name: lb[0].nickname, avatar: lb[0].avatar, desc: `${lb[0].score} 分高居榜首` });
  }

  // 最坦白（相信率最高）& 最神秘（存疑率最高）
  let honest = null, mysterious = null;
  room.players.forEach(p => {
    const st = room.stats[p.id];
    if (!st) return;
    const totalVotes = st.believeReceived + st.doubtReceived;
    if (totalVotes >= 2) {
      const bRatio = st.believeReceived / totalVotes;
      const dRatio = st.doubtReceived / totalVotes;
      if (!honest || bRatio > honest.ratio) honest = { p, ratio: bRatio };
      if (!mysterious || dRatio > mysterious.ratio) mysterious = { p, ratio: dRatio };
    }
  });
  if (honest && honest.ratio >= 0.5) {
    awards.push({ icon: '😇', title: '最坦白獎', name: honest.p.nickname, avatar: honest.p.avatar, desc: `${Math.round(honest.ratio * 100)}% 的回答都被相信` });
  }
  if (mysterious && mysterious.ratio > 0.4) {
    awards.push({ icon: '🌚', title: '最神秘獎', name: mysterious.p.nickname, avatar: mysterious.p.avatar, desc: `${Math.round(mysterious.ratio * 100)}% 的回答讓大家存疑` });
  }

  // 最好猜（被猜中率最高）
  let predictable = null;
  room.players.forEach(p => {
    const st = room.stats[p.id];
    if (st && st.guessTotalAbout >= 2) {
      const r = st.guessRight / st.guessTotalAbout;
      if (!predictable || r > predictable.ratio) predictable = { p, ratio: r };
    }
  });
  if (predictable && predictable.ratio > 0.5) {
    awards.push({ icon: '🔮', title: '最好懂獎', name: predictable.p.nickname, avatar: predictable.p.avatar, desc: `大家有 ${Math.round(predictable.ratio * 100)}% 都猜對 TA` });
  }

  // 最佳默契組合
  let bestPair = null;
  Object.values(room.chemistryPairs).forEach(pr => {
    if (pr.total >= 1) {
      const r = pr.matches / pr.total;
      if (!bestPair || r > bestPair.ratio || (r === bestPair.ratio && pr.total > bestPair.total)) {
        bestPair = { ...pr, ratio: r };
      }
    }
  });
  if (bestPair && bestPair.matches > 0) {
    awards.push({
      icon: '💞', title: '最佳默契組合',
      name: `${bestPair.a.nickname} & ${bestPair.b.nickname}`,
      avatar: `${bestPair.a.avatar}${bestPair.b.avatar}`,
      desc: `${bestPair.total} 題中默契吻合 ${bestPair.matches} 次`,
    });
  }

  // 大家最有共識的問題（眾人投票）
  let topConsensus = null;
  room.history.forEach(h => {
    if (h.roundMode === 'group' && (!topConsensus || h.consensus > topConsensus.consensus)) {
      topConsensus = h;
    }
  });
  if (topConsensus && topConsensus.consensus >= 0.6) {
    awards.push({
      icon: '🤝', title: '大家最有共識',
      name: topConsensus.answer, avatar: '🙋',
      desc: `「${topConsensus.question}」有 ${Math.round(topConsensus.consensus * 100)}% 的人同選`,
    });
  }

  // 熱座勇者（坐過熱座答最多題）
  let bravest = null;
  room.players.forEach(p => {
    const arc = room.answerArchive[p.id] || [];
    if (arc.length >= 3 && (!bravest || arc.length > bravest.count)) bravest = { p, count: arc.length };
  });
  if (bravest) {
    awards.push({
      icon: '🪑', title: '坦白勇者',
      name: bravest.p.nickname, avatar: bravest.p.avatar,
      desc: `總共坦白回答了 ${bravest.count} 題`,
    });
  }

  // 每人檔案：印象標籤 + 一句最有代表性的答案
  const profiles = room.players.map(p => {
    const imp = room.impressions[p.id] || {};
    const topTags = Object.entries(imp).sort((a, b) => b[1] - a[1]).slice(0, 3)
      .map(([emoji, count]) => {
        const t = TAG_OPTIONS.find(o => o.emoji === emoji);
        return { emoji, label: t ? t.label : '', count };
      });
    const arc = (room.answerArchive[p.id] || []).filter(a => a.answer);
    const highlight = arc.length ? rand(arc) : null;
    return { id: p.id, nickname: p.nickname, avatar: p.avatar, score: p.score || 0, topTags, highlight };
  });

  return {
    awards,
    leaderboard: lb,
    profiles,
    totalRounds: room.roundCount,
    history: room.history,
  };
}

const PORT = process.env.PORT || 3000;
server.listen(PORT, () => console.log(`🎲 真心話大冒險 Server running on port ${PORT}`));
