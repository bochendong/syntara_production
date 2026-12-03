-- Backfill historical classroom-code admissions. A later roster admission followed
-- by missing membership is evidence of removal; leave those memberships removed.
INSERT INTO "CourseClassMember" ("classId", "userId", "source", "joinedAt")
SELECT s."classId", p."userId", 'session', MIN(p."joinedAt") FILTER (WHERE p.via = 'code')
FROM "ClassSessionParticipant" p
JOIN "ClassSession" s ON s.id = p."sessionId"
WHERE s.status <> 'deleted'
GROUP BY s."classId", p."userId"
HAVING MAX(p."joinedAt") FILTER (WHERE p.via = 'code') >
       COALESCE(MAX(p."joinedAt") FILTER (WHERE p.via = 'roster'), '-infinity')
ON CONFLICT ("classId", "userId") DO NOTHING;
