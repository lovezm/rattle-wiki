-- 开始自行记录之前的星标历史（来自公开事件数据集的每小时累计点星数）
CREATE TABLE star_history (
  ts INTEGER PRIMARY KEY,
  stars INTEGER NOT NULL
);
