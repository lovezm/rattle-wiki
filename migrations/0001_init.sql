-- 最新一次抓取的完整快照（只保留一行）
CREATE TABLE snapshot (
  id INTEGER PRIMARY KEY CHECK (id = 1),
  fetched_at INTEGER NOT NULL,
  data TEXT NOT NULL
);

-- 指标时间序列，用来画趋势
CREATE TABLE metrics (
  ts INTEGER PRIMARY KEY,
  stars INTEGER NOT NULL,
  forks INTEGER NOT NULL,
  open_issues INTEGER NOT NULL,
  open_prs INTEGER NOT NULL
);

-- 留言
CREATE TABLE messages (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  user_id INTEGER NOT NULL,
  login TEXT NOT NULL,
  avatar TEXT NOT NULL,
  body TEXT NOT NULL,
  created_at INTEGER NOT NULL
);
CREATE INDEX idx_messages_user ON messages (user_id, created_at);
