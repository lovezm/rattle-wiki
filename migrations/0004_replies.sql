-- 嵌套回复：parent_id 为直接回复的留言，root_id 为所在楼层的顶层留言（顶层留言两者均为空）
-- deleted_at 非空表示已删除但仍有回复，保留占位以维持楼层结构
ALTER TABLE messages ADD COLUMN parent_id INTEGER;
ALTER TABLE messages ADD COLUMN root_id INTEGER;
ALTER TABLE messages ADD COLUMN deleted_at INTEGER;
CREATE INDEX idx_messages_root ON messages (root_id) WHERE root_id IS NOT NULL;
CREATE INDEX idx_messages_parent ON messages (parent_id) WHERE parent_id IS NOT NULL;
