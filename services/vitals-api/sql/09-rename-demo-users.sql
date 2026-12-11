-- Run once on an existing database to give the four demo accounts the new name@role login IDs.
-- Sessions keep working: the sign-in token is based on cognito_sub, which this does not touch.
-- Change the names on the right to whatever you like (they must end in @caregiver, @carefamily, @carefocus or @admin).
USE dayacares;

UPDATE users SET username = 'priya@caregiver'  WHERE user_id = 'user-priya'  AND username = 'caregiver';
UPDATE users SET username = 'arjun@carefamily' WHERE user_id = 'user-arjun'  AND username = 'carefamily';
UPDATE users SET username = 'anjali@carefocus' WHERE user_id = 'user-anjali' AND username = 'carefocus';
UPDATE users SET username = 'manager@admin'    WHERE user_id = 'user-admin'  AND username = 'admin';

SELECT user_id, username, role FROM users ORDER BY role;
