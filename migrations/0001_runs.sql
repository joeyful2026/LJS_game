-- 게임 한 판이 한 줄. 시작할 때 만들고, 끝나면 이름과 거리를 채운다.
CREATE TABLE runs (
  id TEXT PRIMARY KEY,
  started_at INTEGER NOT NULL,
  finished_at INTEGER,
  name TEXT,
  distance INTEGER
);
CREATE INDEX runs_name_distance ON runs (name, distance) WHERE distance IS NOT NULL;
