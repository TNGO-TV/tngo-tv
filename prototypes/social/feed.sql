CREATE TABLE members(id INTEGER PRIMARY KEY);
CREATE TABLE posts(id INTEGER PRIMARY KEY, author_id INTEGER NOT NULL REFERENCES members(id), created_at INTEGER NOT NULL, published INTEGER NOT NULL);
CREATE INDEX posts_author_published_id ON posts(author_id,published,id DESC);
CREATE TABLE follows(follower_id INTEGER NOT NULL REFERENCES members(id),author_id INTEGER NOT NULL REFERENCES members(id),PRIMARY KEY(follower_id,author_id));
CREATE TABLE blocks(blocker_id INTEGER NOT NULL REFERENCES members(id),blocked_id INTEGER NOT NULL REFERENCES members(id),PRIMARY KEY(blocker_id,blocked_id));
