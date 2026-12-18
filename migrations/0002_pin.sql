-- 留言置顶：非空表示已置顶，值为置顶时间（越新越靠前）
ALTER TABLE messages ADD COLUMN pinned_at INTEGER;
CREATE INDEX idx_messages_pinned ON messages (pinned_at) WHERE pinned_at IS NOT NULL;
