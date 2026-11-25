SELECT p.id,p.author_id,p.created_at,p.published
FROM follows f JOIN posts p ON p.author_id=f.author_id
WHERE f.follower_id=? AND p.published=1 AND p.id<?
AND NOT EXISTS(SELECT 1 FROM blocks b WHERE b.blocker_id=? AND b.blocked_id=p.author_id)
AND NOT EXISTS(SELECT 1 FROM blocks b WHERE b.blocker_id=p.author_id AND b.blocked_id=?)
ORDER BY p.id DESC LIMIT 20
